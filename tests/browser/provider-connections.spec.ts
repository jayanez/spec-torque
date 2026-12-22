import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, type Page, type Route } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { SourceSnapshotV1 } from '../../src/core/lifecycle.js';
import { test } from './workspace-fixture.js';

test.use({ providerConnections: true });

type Provider = 'github-projects' | 'azure-devops' | 'jira-cloud';
type Body = Record<string, unknown> & { kind?: string; scope?: Record<string, unknown> };
type Call = { path: string; body: Body };
/** Answers one request, or returns undefined to let the default answer below apply. */
type Answer = (call: Call, count: number) => object | undefined | Promise<object | undefined>;

const secret = 'fixture-only-test-secret';
const connectionId = 'c'.repeat(64);
const list = (options: object[]) => ({ options, limited: false });
const failure = (status: number, reason: string, field?: string) =>
  ({ status, json: { error: 'Lifecycle connection request failed.', reason, ...(field ? { field } : {}) } });

const projects: Record<Provider, object[]> = {
  'github-projects': [{ id: '7', name: 'Booking', detail: '#7' }, { id: '8', name: 'Billing', detail: '#8' }],
  'azure-devops': [{ id: 'Lab', name: 'Lab' }, { id: 'Other', name: 'Other' }],
  // A single project, so the assistant selects it without asking.
  'jira-cloud': [{ id: 'LAB', name: 'Laboratory', detail: 'LAB' }],
};
const items: Record<'azure-devops' | 'jira-cloud', object[]> = {
  'azure-devops': [
    { id: '4', name: 'Hold a booking', detail: '#4 · User Story · Active' },
    { id: '5', name: 'Charge a booking', detail: '#5 · Task · New' },
    { id: '6', name: 'Release plan', detail: '#6 · Feature · New', disabled: true },
  ],
  'jira-cloud': [
    { id: 'LAB-1', name: 'Hold a booking', detail: 'LAB-1 · Story · Done' },
    { id: 'LAB-2', name: 'Charge a booking', detail: 'LAB-2 · Task · To Do' },
    { id: 'LAB-3', name: 'Release plan', detail: 'LAB-3 · Epic · To Do', disabled: true },
  ],
};
const fields = [
  { id: 'customfield_10001', name: 'Notes' },
  { id: 'customfield_12345', name: 'Acceptance criteria', suggested: true },
];

async function snapshotOf(provider: Provider, language = 'en'): Promise<SourceSnapshotV1> {
  return JSON.parse(await readFile(`fixtures/lifecycle/${provider}-${language}.json`, 'utf8'));
}

/** Stands in for the local lifecycle API and records every request in order. */
async function lifecycle(page: Page, provider: Provider, answer: Answer = () => undefined, language = 'en') {
  const calls: Call[] = [];
  const snapshot = await snapshotOf(provider, language);
  await page.route('**/api/lifecycle/*', async (route: Route) => {
    const path = new URL(route.request().url()).pathname.split('/').at(-1)!;
    const call = { path, body: route.request().postDataJSON() as Body };
    calls.push(call);
    const custom = await answer(call, calls.filter(entry => entry.path === path).length);
    if (custom) return route.fulfill(custom);
    if (path !== 'connect') expect(call.body.connectionId).toBe(connectionId);
    if (path === 'connect') return route.fulfill({ json: { connectionId, account: 'fixture-viewer',
      expiresAt: new Date(Date.now() + 60_000).toISOString(), projects: list(projects[provider]) } });
    if (path === 'read') return route.fulfill({ json: { connectionId, snapshot, paginationLimited: false } });
    if (path === 'disconnect') return route.fulfill({ json: { disconnected: true } });
    if (call.body.kind === 'areas') return route.fulfill({ json: list([{ id: 'Lab', name: 'Lab' }, { id: 'Lab\\Booking', name: 'Lab\\Booking' }]) });
    if (call.body.kind === 'fields') return route.fulfill({ json: list(fields) });
    return route.fulfill({ json: list(items[provider as 'azure-devops' | 'jira-cloud']) });
  });
  /** `connect`, `read`, `disconnect`, or `discover:<kind>`, in the order requested. */
  const paths = () => calls.map(({ path, body }) => path === 'discover' ? path + ':' + body.kind : path);
  const last = (path: string) => calls.filter(call => call.path === path).at(-1)?.body;
  return { calls, paths, last, snapshot };
}

/** Records and blocks every request that would leave the local Workbench. */
async function refuseExternal(page: Page, url: string) {
  const external: string[] = [];
  await page.route('**/*', route => {
    if (new URL(route.request().url()).origin === url) return route.fallback();
    external.push(route.request().url());
    return route.abort();
  });
  return external;
}

const source = (page: Page, id: string) => page.locator(`[data-source-option="${id}"]`);
const token = (page: Page) => page.getByLabel('Access token', { exact: true });
const step = (page: Page, name: string) => page.locator('.connect-step').filter({ has: page.getByRole('heading', { name }) });
const captureCard = (page: Page) => page.locator('.capture-workspace .source-card');

async function openProvider(page: Page, url: string, provider: Provider) {
  await page.goto(url);
  // Opening Sources before the startup read ends cancels it: see the known issue at the end of this file.
  await expect(page.locator('.source-card header strong')).toHaveText('Local repository');
  await page.getByRole('button', { name: 'Sources', exact: true }).click();
  await source(page, provider).click();
}

async function authenticate(page: Page, provider: Provider) {
  if (provider === 'azure-devops') await page.getByLabel('Azure DevOps organization').fill('sandbox');
  if (provider === 'jira-cloud') {
    await page.getByLabel('Jira site').fill('sandbox');
    await page.getByLabel('Jira account email').fill('reader@example.invalid');
  }
  await token(page).fill(secret);
  await token(page).press('Enter');
  await expect(page.getByText('Connected as fixture-viewer')).toBeVisible();
}

async function pick(page: Page, label: string, option: string) {
  await page.getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

async function readGitHub(page: Page) {
  await authenticate(page, 'github-projects');
  await pick(page, 'Personal Project', 'Booking · #7');
  await page.getByRole('button', { name: 'Read and open in Analyze' }).click();
  await expect(page.locator('.capture-workspace')).toBeVisible();
}

const noOverflow = (page: Page) => expect.poll(() =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

for (const language of ['en', 'es'] as const) {
  test(`${language} selects a source, connects explicitly, reads and discards late results`, async ({ page, workspace: { url } }) => {
    const es = language === 'es';
    let releaseRead!: () => void;
    const waitForSwitch = new Promise<void>(resolve => { releaseRead = resolve; });
    const revised = 'fixture-refreshed';
    const { paths, last, snapshot } = await lifecycle(page, 'github-projects', async ({ path }, count) => {
      if (path !== 'read') return undefined;
      if (count === 1) return { json: { connectionId, snapshot: { ...snapshot, items: [] }, paginationLimited: false } };
      if (count === 2) await waitForSwitch;
      if (count === 4) return { json: { connectionId, snapshot: { ...snapshot, revision: { ...snapshot.revision, value: revised } }, paginationLimited: false } };
      return undefined;
    }, language);
    try {
      await page.goto(url + '?lang=' + language);
      await page.getByRole('button', { name: es ? 'Fuentes' : 'Sources', exact: true }).click();
      await source(page, 'github-projects').click();
      await expect(page.getByRole('heading', { name: 'GitHub Projects' })).toBeVisible();
      expect(paths()).toEqual([]);

      const read = page.getByRole('button', { name: es ? 'Leer y abrir en Analizar' : 'Read and open in Analyze' });
      const project = page.getByRole('combobox', { name: es ? 'Project personal' : 'Personal Project' });
      let connects = 0;
      const connect = async () => {
        const field = page.getByLabel(es ? 'Token de acceso' : 'Access token', { exact: true });
        await field.fill(secret);
        expect(paths().filter(path => path === 'connect')).toHaveLength(connects);
        await field.press('Enter');
        connects++;
        await expect(page.getByText(es ? 'Conectado como fixture-viewer' : 'Connected as fixture-viewer')).toBeVisible();
        await expect(page.getByRole('heading', { name: es ? 'Elegir el ámbito' : 'Choose the scope' })).toBeFocused();
        await expect(read).toHaveCount(0);
        await project.click();
        await page.getByRole('option', { name: 'Booking · #7' }).click();
        await expect(project).toHaveValue('Booking · #7');
      };
      await connect();
      expect(last('connect')).toEqual({ provider: 'github-projects', language, token: secret });
      await read.click();
      await expect(page.getByRole('alert')).toContainText(es ? 'no contiene elementos visibles' : 'contains no visible items');
      expect(last('read')).toEqual({ connectionId, scope: { project: '7' } });
      await expect(page.locator('.sources-page')).toBeVisible();
      await expect(page.locator('.capture-workspace')).toHaveCount(0);

      // The second read is still in flight when the source changes: its result is dropped, its session ended.
      await read.click();
      await expect.poll(paths).toEqual(['connect', 'read', 'read']);
      await source(page, 'jira-cloud').click();
      releaseRead();
      await expect.poll(paths).toEqual(['connect', 'read', 'read', 'disconnect']);
      await expect(page.getByRole('heading', { name: 'Jira Cloud' })).toBeVisible();
      await expect(page.locator('.capture-workspace')).toHaveCount(0);
      await source(page, 'azure-devops').click();
      await expect(page.getByLabel(es ? 'Organización de Azure DevOps' : 'Azure DevOps organization')).toBeVisible();

      await source(page, 'github-projects').click();
      await connect();
      await read.click();
      const provenance = page.locator('.provenance');
      await expect(provenance).toContainText('GitHub Projects');
      await expect(provenance).toContainText(snapshot.revision.value);
      await expect(provenance).toContainText('fixture-viewer');
      await expect(page.locator('.capture-workspace h1')).toBeFocused();
      const raw = page.locator('.capture-raw');
      await expect(raw.locator('pre')).toBeHidden();
      await raw.locator('summary').click();
      await expect(raw.locator('pre')).toBeVisible();
      await expect(raw.locator('pre')).toContainText('github-projects');
      await expect(raw.locator('pre')).toContainText(snapshot.revision.value);

      await captureCard(page).getByRole('button', { name: es ? 'Cambiar fuente…' : 'Change source…' }).click();
      await expect(page.getByText(es ? 'Conectado como fixture-viewer' : 'Connected as fixture-viewer')).toBeVisible();
      await expect(project).toHaveValue('Booking · #7');
      await noOverflow(page);
      await page.getByRole('button', { name: es ? 'Actualizar y abrir en Analizar' : 'Refresh and open in Analyze' }).click();
      await expect(provenance.locator(`code[title="${revised}"]`)).toBeVisible();
      expect(paths()).toEqual(['connect', 'read', 'read', 'disconnect', 'connect', 'read', 'read']);
      await noOverflow(page);
    } finally {
      releaseRead();
    }
  });
}

test('the token field is emptied as soon as it is submitted, before the provider answers', async ({ page, workspace: { url } }) => {
  let answer!: () => void;
  const held = new Promise<void>(resolve => { answer = resolve; });
  const { paths } = await lifecycle(page, 'github-projects', async ({ path }) => {
    if (path === 'connect') await held;
    return undefined;
  });
  try {
    await openProvider(page, url, 'github-projects');
    await token(page).fill(secret);
    await page.getByRole('button', { name: 'Connect', exact: true }).click();
    await expect.poll(paths).toEqual(['connect']);
    await expect(token(page)).toHaveValue('');
    await expect(page.locator('.connect-status')).toHaveText('Verifying the credential…');
    expect(await page.evaluate(value => document.documentElement.outerHTML.includes(value), secret)).toBe(false);
  } finally {
    answer();
  }
  await expect(page.getByText('Connected as fixture-viewer')).toBeVisible();
});

test('the source selector groups the local reload and public GitHub search without duplicate controls', async ({ page, workspace: { url } }) => {
  const calls: string[] = [];
  await page.route('**/api/github', route => {
    calls.push(route.request().postDataJSON().source);
    return route.fulfill({ json: { name: 'Imported fixture', artifacts: [] } });
  });
  await page.goto(url);
  await expect(page.locator('.source-panel').getByRole('button', { name: 'Reload', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Change source…', exact: true }).click();
  const bar = page.locator('.sources-page');
  await expect(bar.getByRole('heading', { name: 'Sources', exact: true })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Reload local workspace' })).toHaveCount(1);
  await source(page, 'public-github').click();
  const repository = bar.getByRole('textbox', { name: 'Public GitHub repository or folder' });
  await repository.fill('fixture-owner/fixture-repo');
  expect(calls).toEqual([]);
  await repository.press('Enter');
  await expect.poll(() => calls).toEqual(['fixture-owner/fixture-repo']);
  await source(page, 'github-projects').click();
  await expect(repository).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'GitHub Projects' })).toBeVisible();
});

test('online sources keep their order and badges name the source in use and the connected one', async ({ page, workspace: { url } }) => {
  await lifecycle(page, 'github-projects');
  await openProvider(page, url, 'github-projects');
  const online = page.locator('.sources-list section').filter({ has: page.getByRole('heading', { name: 'Online sources' }) });
  expect(await online.locator('[data-source-option]').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-source-option'))))
    .toEqual(['public-github', 'github-projects', 'azure-devops', 'jira-cloud']);
  const badges = page.locator('.source-badge');
  await expect(badges).toHaveText(['In use']);
  await expect(source(page, 'repository').locator('.source-badge')).toHaveText('In use');

  await authenticate(page, 'github-projects');
  await expect(badges).toHaveText(['In use', 'Connected']);
  await expect(source(page, 'github-projects').locator('.source-badge')).toHaveText('Connected');
  await pick(page, 'Personal Project', 'Booking · #7');
  await page.getByRole('button', { name: 'Read and open in Analyze' }).click();
  await captureCard(page).getByRole('button', { name: 'Change source…' }).click();
  await expect(badges).toHaveText(['In use']);
  await expect(source(page, 'github-projects').locator('.source-badge')).toHaveText('In use');

  await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
  await expect(token(page)).toBeVisible();
  await expect(source(page, 'github-projects').locator('.source-badge')).toHaveText('In use');
});

for (const provider of ['azure-devops', 'jira-cloud'] as const) {
  const azure = provider === 'azure-devops';
  test(`${provider} selects a scope, exposes denied and expired states, and imports offline`, async ({ page, workspace: { url } }) => {
    const external = await refuseExternal(page, url);
    const { paths, last } = await lifecycle(page, provider, ({ path }, count) => {
      if (path === 'connect' && count === 1) return failure(403, 'provider-access-denied');
      if (path === 'read') return failure(410, 'session-expired');
      return undefined;
    });
    await openProvider(page, url, provider);
    await page.getByLabel(azure ? 'Azure DevOps organization' : 'Jira site').fill(azure ? 'sandbox' : 'https://Sandbox.atlassian.net/jira');
    if (azure) await expect(page.getByRole('combobox', { name: 'Credential type' })).toHaveValue('pat');
    else await page.getByLabel('Jira account email').fill('reader@example.invalid');
    await token(page).fill(secret);
    expect(paths()).toEqual([]);
    await token(page).press('Enter');
    await expect(page.getByRole('alert')).toContainText('did not accept the credential');
    await expect(page.getByRole('heading', { name: 'Authenticate' })).toBeFocused();
    await expect(token(page)).toHaveValue('');
    const credential = azure ? { provider, language: 'en', tenant: 'sandbox', auth: 'pat', token: secret }
      : { provider, language: 'en', tenant: 'sandbox', email: 'reader@example.invalid', token: secret };
    expect(last('connect')).toEqual(credential);

    // What was typed besides the token is kept for the next attempt.
    await token(page).fill(secret);
    await token(page).press('Enter');
    await expect(page.getByText('Connected as fixture-viewer')).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(last('connect')).toEqual(credential);
    if (azure) {
      await pick(page, 'Project', 'Lab');
      await expect(page.getByRole('combobox', { name: 'Area path' })).toHaveValue('Lab');
      await expect(page.locator('.item-list')).toBeVisible();
      await pick(page, 'Area path', 'Lab\\Booking');
    } else {
      await expect(page.getByRole('combobox', { name: 'Project' })).toHaveValue('Laboratory · LAB');
      await expect(page.getByRole('combobox', { name: 'Acceptance criteria field' })).toHaveValue(/customfield_12345 · suggested$/);
    }
    const discovered = azure ? ['discover:areas', 'discover:items', 'discover:items'] : ['discover:fields', 'discover:items'];
    await expect.poll(paths).toEqual(['connect', 'connect', ...discovered]);
    expect(last('discover')).toEqual(azure ? { connectionId, kind: 'items', project: 'Lab', area: 'Lab\\Booking' }
      : { connectionId, kind: 'items', project: 'LAB' });
    const read = page.getByRole('button', { name: 'Read and open in Analyze' });
    await expect(read).toHaveCount(0);
    await page.getByRole('checkbox', { name: 'Hold a booking' }).check();
    await page.getByRole('checkbox', { name: 'Charge a booking' }).check();
    await noOverflow(page);
    await read.press('Enter');
    await expect(page.getByRole('alert')).toContainText('session expired');
    expect(last('read')).toEqual({ connectionId, scope: azure ? { project: 'Lab', area: 'Lab\\Booking', ids: ['4', '5'] }
      : { project: 'LAB', criteriaField: 'customfield_12345', ids: ['LAB-1', 'LAB-2'] } });
    await expect(page.getByRole('button', { name: 'Connect', exact: true })).toBeEnabled();
    await expect(page.locator('.item-list')).toHaveCount(0);

    await source(page, 'snapshot').click();
    await page.locator('.lifecycle-snapshot input[type=file]').setInputFiles(`fixtures/lifecycle/${provider}-en.json`);
    await expect(page.locator('.capture-raw pre')).toContainText('Imported observation');
    await expect(captureCard(page)).toContainText('Imported snapshot');
    await expect(captureCard(page)).toContainText('Offline');
    expect(external).toEqual([]);
    expect(paths()).toEqual(['connect', 'connect', ...discovered, 'read', 'disconnect']);
  });

  test(`${provider} item checklist filters, selects what is shown, refuses unsupported items and adds manual IDs`, async ({ page, workspace: { url } }) => {
    const { last } = await lifecycle(page, provider);
    await openProvider(page, url, provider);
    await authenticate(page, provider);
    if (azure) await pick(page, 'Project', 'Lab');
    const [first, second, unsupported] = azure ? ['4', '5', '6'] : ['LAB-1', 'LAB-2', 'LAB-3'];
    const picker = page.locator('.item-picker');
    const checkboxes = picker.getByRole('checkbox');
    const count = picker.getByRole('status');
    await expect(checkboxes).toHaveCount(3);
    await expect(count).toHaveText('0 selected');

    const refused = picker.getByRole('checkbox', { name: 'Release plan' });
    await expect(refused).toBeDisabled();
    await expect(picker.locator('label.unavailable')).toContainText('This item type is not read.');
    await refused.click({ force: true });
    await expect(refused).not.toBeChecked();

    const filter = picker.getByRole('searchbox', { name: 'Filter items' });
    await filter.fill('CHARGE');
    await expect(checkboxes).toHaveCount(1);
    await picker.getByRole('button', { name: 'Select all shown' }).click();
    await expect(count).toHaveText('1 selected');
    await filter.fill('');
    await expect(picker.getByRole('checkbox', { name: 'Charge a booking' })).toBeChecked();
    await expect(picker.getByRole('checkbox', { name: 'Hold a booking' })).not.toBeChecked();

    // Everything shown includes the unsupported item, which stays out of the selection.
    await picker.getByRole('button', { name: 'Select all shown' }).click();
    await expect(count).toHaveText('2 selected');
    await expect(refused).not.toBeChecked();

    await picker.getByText('Add IDs manually').click();
    const manual = picker.getByLabel('Item IDs, separated by commas');
    const [added, removed] = azure ? ['90', '91'] : ['LAB-90', 'LAB-91'];
    await manual.fill(`${added}, ${removed}, ${first}`);
    await picker.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(manual).toHaveValue('');
    await expect(count).toHaveText('4 selected');
    await picker.getByRole('checkbox', { name: removed, exact: true }).click();
    await expect(count).toHaveText('3 selected');
    await noOverflow(page);
    await page.getByRole('button', { name: 'Read and open in Analyze' }).click();
    await expect(page.locator('.capture-workspace')).toBeVisible();
    expect(last('read')!.scope!.ids).toEqual([second, first, added]);
    expect(last('read')!.scope!.ids).not.toContain(unsupported);
  });
}

test('each provider links to its own token page in a new tab', async ({ page, workspace: { url } }) => {
  const external = await refuseExternal(page, url);
  const { last } = await lifecycle(page, 'azure-devops');
  const link = page.locator('.token-help a');
  const opensSafely = async (name: string, href: string) => {
    await expect(link).toHaveAccessibleName(new RegExp(`^Create token in ${name}.*opens in a new tab`));
    await expect(link).toHaveAttribute('href', href);
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', /\bnoopener\b/);
  };
  await openProvider(page, url, 'github-projects');
  await opensSafely('GitHub', 'https://github.com/settings/tokens/new?scopes=read:project&description=SpecTorque+read-only');
  await source(page, 'jira-cloud').click();
  await opensSafely('Atlassian', 'https://id.atlassian.com/manage-profile/security/api-tokens');

  await source(page, 'azure-devops').click();
  const organization = page.getByLabel('Azure DevOps organization');
  await expect(link).toHaveCount(0);
  await expect(page.getByText('Enter the organization to open its token page.')).toBeVisible();
  await organization.fill('not a name');
  await expect(link).toHaveCount(0);
  await organization.fill('https://dev.azure.com/sandbox/x');
  await opensSafely('Azure DevOps', 'https://dev.azure.com/sandbox/_usersSettings/tokens');

  // An Entra token comes from the Azure CLI, so the page link gives way to the command.
  await page.getByRole('combobox', { name: 'Credential type' }).selectOption('entra');
  await expect(link).toHaveCount(0);
  await expect(page.locator('.token-help code')).toContainText('az account get-access-token');
  await token(page).fill(secret);
  await token(page).press('Enter');
  await expect(page.getByText('Connected as fixture-viewer')).toBeVisible();
  expect(last('connect')).toEqual({ provider: 'azure-devops', language: 'en', tenant: 'sandbox', auth: 'entra', token: secret });
  expect(external).toEqual([]);
});

test('a refused field is marked and explained, and the next attempt clears it', async ({ page, workspace: { url } }) => {
  await lifecycle(page, 'github-projects', ({ path }, count) =>
    path === 'connect' && count === 1 ? failure(400, 'invalid-request', 'token') : undefined);
  await openProvider(page, url, 'github-projects');
  await expect(token(page)).not.toHaveAttribute('aria-invalid');
  await token(page).fill('too short');
  await token(page).press('Enter');
  // The visible label grows with the message, so the field is found by its name attribute from here on.
  const field = page.locator('.connect-credential input[name=token]');
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('.field-error')).toHaveText('Paste the whole token, without spaces.');
  await expect(page.locator('.field-error')).toBeVisible();
  await expect(field).toHaveAccessibleDescription(/Paste the whole token, without spaces\./);
  await field.fill(secret);
  await field.press('Enter');
  await expect(page.getByText('Connected as fixture-viewer')).toBeVisible();
  await expect(page.locator('.field-error')).toHaveCount(0);
});

test('the source card describes the local repository and reloads it', async ({ page, workspace: { root, url } }) => {
  const folder = join(root, 'specs', 'booking');
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, 'spec.md'), 'FR-001: The system MUST hold a booking.\n');
  await page.goto(url);
  const card = page.locator('.source-card');
  await expect(card).toHaveAccessibleName('Active source');
  await expect(card.locator('header strong')).toHaveText('Local repository');
  await expect(card.locator('.source-status')).toHaveText('On disk');
  await expect(card.getByRole('listitem')).toHaveText(['specs/booking', '1 file · 1 format', /^Read at \d{1,2}:\d{2}/]);
  await writeFile(join(folder, 'plan.md'), '# Plan\n');
  await card.getByRole('button', { name: 'Reload', exact: true }).click();
  await expect(card.getByRole('listitem').nth(1)).toHaveText('2 files · 1 format');
  await noOverflow(page);
});

test('the source card of a capture shows scope, coverage and session, and refreshes without another connection', async ({ page, workspace: { url } }) => {
  await page.clock.install();
  const { paths, snapshot } = await lifecycle(page, 'github-projects', ({ path }, count) => {
    if (path === 'read' && count === 2) return { json: { connectionId, paginationLimited: false,
      snapshot: { ...snapshot, revision: { ...snapshot.revision, value: 'fixture-3' } } } };
    if (path === 'read' && count === 3) return failure(429, 'provider-rate-limited');
    return undefined;
  });
  await openProvider(page, url, 'github-projects');
  await readGitHub(page);
  const card = captureCard(page);
  await expect(card.locator('header strong')).toHaveText('GitHub Projects');
  await expect(card.locator('.source-status')).toHaveText('Read-only');
  await expect(card.getByRole('listitem')).toHaveText(['booking-and-billing', '5 items · partial', /^fixture-viewer · [01]:\d{2}$/]);
  const session = card.getByRole('listitem').nth(2);
  const before = await session.textContent();
  await page.clock.runFor(5_000);
  await expect(session).not.toHaveText(before!);

  await card.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(page.locator('.provenance code')).toHaveText('fixture-3');
  expect(paths()).toEqual(['connect', 'read', 'read']);
  await expect(page.locator('.capture-workspace h1')).toBeFocused();

  // A refresh that fails out of view brings the assistant forward with the reason.
  await card.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(page.locator('.sources-page')).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('reached its request limit');
  await expect(page.getByText('Connected as fixture-viewer')).toBeVisible();
  await page.getByRole('button', { name: 'Back to Analyze' }).click();

  // Once the session ends the evidence stays open, and the card offers to connect again.
  await page.clock.runFor(61_000);
  await expect(session).toHaveText('Session ended');
  await expect(page.locator('.provenance code')).toHaveText('fixture-3');
  await card.getByRole('button', { name: 'Reconnect', exact: true }).click();
  await expect(token(page)).toBeVisible();
  expect(paths().filter(path => path === 'connect')).toHaveLength(1);
});

test('a captured item shows its fields as readable text with their identifiers', async ({ page, workspace: { url } }) => {
  await lifecycle(page, 'azure-devops');
  await openProvider(page, url, 'azure-devops');
  await authenticate(page, 'azure-devops');
  await pick(page, 'Project', 'Lab');
  await page.getByRole('checkbox', { name: 'Hold a booking' }).check();
  await page.getByRole('button', { name: 'Read and open in Analyze' }).click();
  await page.locator('.capture-overview button').first().click();
  const criteria = page.locator('.capture-fields li').filter({ hasText: 'Acceptance criteria' });
  await expect(criteria.locator('code')).toHaveText('Microsoft.VSTS.Common.AcceptanceCriteria');
  await expect(criteria.locator('blockquote')).toHaveText(
    'FR-001: The system MUST hold a booking for 60 minutes.\nThe system MUST NOT charge an expired booking.', { useInnerText: true });
  // The markup captured from the provider stays available, unchanged.
  await expect(page.locator('.capture-raw pre')).toContainText('<li>FR-001');
  await noOverflow(page);
});

/** Moves focus with the keyboard only; fails when the target cannot be reached that way. */
async function tabTo(page: Page, target: Locator, browserName: string) {
  // WebKit on macOS uses Option+Tab for full keyboard access.
  const key = browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab';
  for (let presses = 0; presses < 60; presses++) {
    if (await target.evaluate(node => node === document.activeElement)) return;
    await page.keyboard.press(key);
  }
  await expect(target, 'reachable with the keyboard').toBeFocused();
}

test('the GitHub flow is completed with the keyboard only', async ({ page, browserName, workspace: { url } }) => {
  const { paths, last } = await lifecycle(page, 'github-projects');
  await page.goto(url);
  await expect(page.locator('.source-panel').getByRole('button', { name: 'Reload', exact: true })).toBeEnabled();
  await tabTo(page, page.getByRole('button', { name: 'Sources', exact: true }), browserName);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Sources', exact: true })).toBeFocused();
  await tabTo(page, source(page, 'github-projects'), browserName);
  await page.keyboard.press('Enter');
  await tabTo(page, token(page), browserName);
  await page.keyboard.type(secret);
  await tabTo(page, page.getByRole('button', { name: 'Connect', exact: true }), browserName);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Choose the scope' })).toBeFocused();
  const project = page.getByRole('combobox', { name: 'Personal Project' });
  await tabTo(page, project, browserName);
  await page.keyboard.type('bill');
  await expect(page.getByRole('option')).toHaveText(['Billing · #8']);
  await page.keyboard.press('Enter');
  await expect(project).toHaveValue('Billing · #8');
  await tabTo(page, page.getByRole('button', { name: 'Read and open in Analyze' }), browserName);
  await page.keyboard.press('Enter');
  await expect(page.locator('.capture-workspace h1')).toBeFocused();
  expect(paths()).toEqual(['connect', 'read']);
  expect(last('read')).toEqual({ connectionId, scope: { project: '8' } });
});

/** Every state of the assistant and of the capture view, each reached from a fresh page and scanned on its own. */
const states: Record<string, { provider: Provider; answer?: Answer; reach: (page: Page) => Promise<void> }> = {
  'GitHub credential step': { provider: 'github-projects', reach: page => expect(token(page)).toBeVisible() },
  'Azure credential step without an organization': { provider: 'azure-devops', reach: page => expect(token(page)).toBeVisible() },
  'Azure credential step with the Entra command': { provider: 'azure-devops', reach: async page => {
    await page.getByRole('combobox', { name: 'Credential type' }).selectOption('entra');
    await expect(page.locator('.token-help code')).toBeVisible();
  } },
  'Jira credential step': { provider: 'jira-cloud', reach: page => expect(token(page)).toBeVisible() },
  'credential step with a refused field': { provider: 'github-projects', answer: ({ path }) => path === 'connect' ? failure(400, 'invalid-request', 'token') : undefined,
    reach: async page => {
      await token(page).fill('too short');
      await token(page).press('Enter');
      await expect(page.locator('.field-error')).toBeVisible();
    } },
  'credential step after a denied credential': { provider: 'github-projects', answer: ({ path }) => path === 'connect' ? failure(403, 'provider-access-denied') : undefined,
    reach: async page => {
      await token(page).fill(secret);
      await token(page).press('Enter');
      await expect(page.getByRole('alert')).toBeVisible();
    } },
  'scope step with the project list open': { provider: 'github-projects', reach: async page => {
    await authenticate(page, 'github-projects');
    await page.getByRole('combobox', { name: 'Personal Project' }).click();
    await expect(page.getByRole('listbox')).toBeVisible();
  } },
  'item step': { provider: 'jira-cloud', reach: async page => {
    await authenticate(page, 'jira-cloud');
    await expect(page.locator('.item-list')).toBeVisible();
    await page.getByText('Add IDs manually').click();
    await expect(page.getByLabel('Item IDs, separated by commas')).toBeVisible();
  } },
  'read step': { provider: 'azure-devops', reach: async page => {
    await authenticate(page, 'azure-devops');
    await pick(page, 'Project', 'Lab');
    await page.getByRole('checkbox', { name: 'Hold a booking' }).check();
    await expect(page.getByRole('button', { name: 'Read and open in Analyze' })).toBeVisible();
  } },
  'capture summary': { provider: 'github-projects', reach: async page => {
    await readGitHub(page);
    await page.locator('.capture-raw summary').click();
  } },
  'captured item': { provider: 'github-projects', reach: async page => {
    await readGitHub(page);
    await page.locator('.capture-overview button').first().click();
    await expect(page.locator('.capture-fields')).toBeVisible();
  } },
};

for (const width of [375, 1280]) {
  for (const [name, { provider, answer, reach }] of Object.entries(states)) {
    test(`${name} has no detectable accessibility violations or overflow at ${width} px`, async ({ page, workspace: { url } }, info) => {
      test.skip(!info.project.name.endsWith('-' + width), `runs in the ${width} px projects`);
      await lifecycle(page, provider, answer);
      await openProvider(page, url, provider);
      await reach(page);
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      expect(violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(node => node.target.join(' ') + ': ' + node.failureSummary) }))).toEqual([]);
      await noOverflow(page);
    });
  }
}

// Known issues, observed in the product and not worked around. Each block fails today; remove `.fixme` with its fix.

// The scope fieldset is disabled while the lists load, so the focused combobox loses focus to the page body.
test('choosing a project keeps keyboard focus on its field', async ({ page, workspace: { url } }) => {
  await lifecycle(page, 'azure-devops');
  await openProvider(page, url, 'azure-devops');
  await authenticate(page, 'azure-devops');
  const project = page.getByRole('combobox', { name: 'Project' });
  await project.focus();
  await page.keyboard.type('lab');
  await page.keyboard.press('Enter');
  await expect(page.locator('.item-list')).toBeVisible();
  await expect(project).toBeFocused();
});

// The credential fieldset is disabled during the request, and nothing returns focus to the refused field.
test('a refused field takes keyboard focus so it can be corrected', async ({ page, workspace: { url } }) => {
  await lifecycle(page, 'github-projects', ({ path }) => path === 'connect' ? failure(400, 'invalid-request', 'token') : undefined);
  await openProvider(page, url, 'github-projects');
  await token(page).fill('too short');
  await token(page).press('Enter');
  await expect(page.locator('.field-error')).toBeVisible();
  await expect(page.locator('.connect-credential input[name=token]')).toBeFocused();
});

// Cancel sits inside the fieldset that is disabled while connecting, so it can never be pressed.
test('a connection attempt can be cancelled while the provider is answering', async ({ page, workspace: { url } }) => {
  let answer!: () => void;
  const held = new Promise<void>(resolve => { answer = resolve; });
  const { paths } = await lifecycle(page, 'github-projects', async ({ path }) => {
    if (path === 'connect') await held;
    return undefined;
  });
  try {
    await openProvider(page, url, 'github-projects');
    await token(page).fill(secret);
    await token(page).press('Enter');
    const cancel = page.getByRole('button', { name: 'Cancel connection' });
    await expect(cancel).toBeVisible();
    await expect(cancel).toBeEnabled();
    await cancel.click();
    await expect(page.getByRole('button', { name: 'Connect', exact: true })).toBeEnabled();
  } finally {
    answer();
  }
  await expect.poll(paths).toEqual(['connect', 'disconnect']);
});

// The Disconnect button is removed with the connection, and focus falls to the page body.
test('disconnecting moves focus to the credential step', async ({ page, workspace: { url } }) => {
  await lifecycle(page, 'github-projects');
  await openProvider(page, url, 'github-projects');
  await authenticate(page, 'github-projects');
  await page.getByRole('button', { name: 'Disconnect', exact: true }).press('Enter');
  await expect(token(page)).toBeVisible();
  await expect(page.locator('.connect-step').first().locator(':focus')).toHaveCount(1);
});

test('a list that failed to load can be requested again without disconnecting', async ({ page, workspace: { url } }) => {
  let failed = false;
  await lifecycle(page, 'azure-devops', ({ body }) => {
    if (body.kind !== 'items' || failed) return undefined;
    failed = true;
    return failure(502, 'provider-unavailable');
  });
  await openProvider(page, url, 'azure-devops');
  await authenticate(page, 'azure-devops');
  await pick(page, 'Project', 'Lab');
  await expect(page.getByRole('alert')).toContainText('Try again');
  await page.getByRole('button', { name: 'Load again' }).click();
  await expect(page.locator('.item-list')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Load again' })).toHaveCount(0);
});

// Opening Sources supersedes the startup request, so the work tree is never loaded and the sample stays in use.
test.fixme('opening Sources during the startup read still loads the local repository', async ({ page, workspace: { url } }) => {
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/workspace', async route => { await held; await route.continue(); });
  try {
    const requested = page.waitForRequest('**/api/workspace');
    await page.goto(url);
    await requested;
    await page.getByRole('button', { name: 'Sources', exact: true }).click();
  } finally {
    release();
  }
  await expect(source(page, 'repository').locator('.source-badge')).toHaveText('In use');
});
