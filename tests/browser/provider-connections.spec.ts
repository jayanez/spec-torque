import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, type Page, type Route } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { booking } from '../assessment-captures.js';
import type { SourceSnapshotV1 } from '../../src/core/lifecycle.js';
import { belowFooter, noOverflow, tabTo, test } from './workspace-fixture.js';

test.use({ providerConnections: true });

type Provider = 'github-projects' | 'azure-devops' | 'jira-cloud';
type Body = Record<string, unknown> & { kind?: string; scope?: Record<string, unknown> };
type Call = { path: string; body: Body };
/** Answers one request, or returns undefined to let the default answer below apply. */
type Answer = (call: Call, count: number) => object | undefined | Promise<object | undefined>;

const secret = 'fixture-only-test-secret';
const connectionId = 'c'.repeat(64);
const list = (options: object[], limited = false) => ({ options, limited });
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
    { id: '6', name: 'Release plan', detail: '#6 · Feature · New', disabled: true, type: { name: 'Feature' } },
  ],
  'jira-cloud': [
    { id: 'LAB-1', name: 'Hold a booking', detail: 'LAB-1 · Story · Done' },
    { id: 'LAB-2', name: 'Charge a booking', detail: 'LAB-2 · Task · To Do' },
    { id: 'LAB-3', name: 'Release plan', detail: 'LAB-3 · Epic · To Do', disabled: true, type: { name: 'Epic' } },
  ],
};
const fields = [
  { id: 'customfield_10001', name: 'Notes' },
  { id: 'customfield_12345', name: 'Acceptance criteria', suggested: true },
];

async function snapshotOf(provider: Provider, language = 'en'): Promise<SourceSnapshotV1> {
  return JSON.parse(await readFile(`fixtures/lifecycle/${provider}-${language}.json`, 'utf8'));
}

/** The answer to a successful connection. The session lasts as long as a real one unless a test shortens it. */
const connected = (provider: Provider, lasts = 30 * 60_000, listing: object = list(projects[provider]), accountId = 'viewer-1') =>
  ({ json: { connectionId, account: 'fixture-viewer', accountId, expiresAt: new Date(Date.now() + lasts).toISOString(), projects: listing } });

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
    if (path === 'connect') return route.fulfill(connected(provider));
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

/** Interface text written out per language, so a wrong or missing translation fails here. */
const words = {
  en: {
    repository: 'Local repository', sources: 'Sources', token: 'Access token', connect: 'Connect', connected: 'Connected as fixture-viewer',
    organization: 'Azure DevOps organization', site: 'Jira site', email: 'Jira account email', kind: 'Credential type',
    githubProject: 'Personal Project', project: 'Project', area: 'Area path', criteria: 'Acceptance criteria field (optional)',
    manual: 'Add IDs manually', ids: 'Item IDs, separated by commas', read: 'Read and open in Analyze',
  },
  es: {
    repository: 'Repositorio local', sources: 'Fuentes', token: 'Token de acceso', connect: 'Conectar', connected: 'Conectado como fixture-viewer',
    organization: 'Organización de Azure DevOps', site: 'Sitio de Jira', email: 'Correo de la cuenta de Jira', kind: 'Tipo de credencial',
    githubProject: 'Project personal', project: 'Proyecto', area: 'Ruta de área', criteria: 'Campo de criterios de aceptación (opcional)',
    manual: 'Añadir IDs a mano', ids: 'IDs de elementos, separados por comas', read: 'Leer y abrir en Analizar',
  },
} as const;
type Language = keyof typeof words;

const source = (page: Page, id: string) => page.locator(`[data-source-option="${id}"]`);
/**
 * By its name attribute, because a password field has no role. Not getByLabel: in Firefox 1572 the page process crashes
 * (signal 11) when axe then scans the credential form. The states scanned below avoid it; the label of each field has
 * its own test.
 */
const token = (page: Page) => page.locator('input[name=token]');
const input = (page: Page, name: string) => page.locator(`.connect-credential input[name=${name}]`);
const step = (page: Page, name: string) => page.locator('.provider-connection .connect-step').filter({ has: page.getByRole('heading', { name }) });
/** Sources has no button of its own to return: the main navigation does it. */
const backToAnalyze = (page: Page, language: Language = 'en') =>
  page.locator('.main-tabs').getByRole('button', { name: language === 'es' ? 'Analizar' : 'Analyze', exact: true });
const captureCard = (page: Page) => page.locator('.capture-workspace .source-card');
const localCard = (page: Page) => page.locator('.workspace .source-card');

async function openProvider(page: Page, url: string, provider: Provider, language: Language = 'en') {
  await page.goto(url + '?lang=' + language);
  // The startup read lands first, so that it does not interleave with what a test does next.
  await expect(page.locator('.source-card header strong')).toHaveText(words[language].repository);
  await page.getByRole('button', { name: words[language].sources, exact: true }).click();
  await source(page, provider).click();
}

async function authenticate(page: Page, provider: Provider, language: Language = 'en') {
  const w = words[language];
  if (provider === 'azure-devops') await input(page, 'tenant').fill('sandbox');
  if (provider === 'jira-cloud') {
    await input(page, 'tenant').fill('sandbox');
    await input(page, 'email').fill('reader@example.invalid');
  }
  await token(page).fill(secret);
  await token(page).press('Enter');
  await expect(page.getByText(w.connected)).toBeVisible();
}

/** Disconnects; the keyboard focus goes to the heading of the credential step. */
async function disconnect(page: Page) {
  await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
  await expect(page.locator('.provider-connection .connect-step').first().getByRole('heading', { level: 3 })).toBeFocused();
}

async function pick(page: Page, label: string, option: string) {
  await page.getByRole('combobox', { name: label, exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

async function readGitHub(page: Page, language: Language = 'en') {
  await authenticate(page, 'github-projects', language);
  await pick(page, words[language].githubProject, 'Booking · #7');
  await page.getByRole('button', { name: words[language].read }).click();
  await expect(page.locator('.capture-workspace')).toBeVisible();
}

/** A narrow window shows the list first; the summary is one step away. */
async function showSummary(page: Page) {
  if (!await page.locator('.reading-summary').isVisible()) await page.locator('.capture-summary-row').click();
  await expect(page.locator('.reading-summary')).toBeVisible();
}
async function showList(page: Page) {
  if (!await page.locator('.capture-list').isVisible()) await page.locator('.capture-steps button').first().click();
  await expect(page.locator('.capture-list')).toBeVisible();
}
const captured = (page: Page) => page.locator('.capture-list').getByRole('option');

/** A Project as GitHub returns it: every card also holds labels and a repository, so all of them are partial. */
function manyCards(count: number): SourceSnapshotV1 {
  const text = (id: string, original: string) => ({ id, coverage: 'observed' as const, evidence: { format: 'text' as const, original, firstLine: 1, revision: { kind: 'provider' as const, value: '1' } } });
  return {
    schemaVersion: '1.0', origin: 'export', mode: 'external-only', language: 'en', scope: 'fixture#7', capturedAt: '2026-12-17T10:00:00Z', coverage: 'partial',
    source: { provider: 'github-projects', origin: 'https://github.com', projectId: 'PVT_MANY' }, revision: { kind: 'provider', value: 'many-1' },
    // Listed backwards: the view puts them in the order of their numbers.
    items: Array.from({ length: count }, (_, index) => count - index).map(number => number === 4
      ? { id: 'card-4', kind: 'task' as const, coverage: 'partial' as const, dependencies: [], fields: [text('project-item-type', 'REDACTED'), { id: 'content-id', coverage: 'unknown' as const }] }
      : { id: 'card-' + number, key: 'fixture/booking#' + number, kind: 'requirement' as const, coverage: 'partial' as const, dependencies: [],
        fields: [text('project-item-type', 'ISSUE'), text('title', `Requirement ${number}`), text('state', 'OPEN'),
          number === 5 ? { id: 'body', coverage: 'unsupported' as const } : number === 6 ? { id: 'body', coverage: 'absent' as const }
            : text('body', number === 40 ? 'La reserva caducó. '.repeat(400) : `Text of ${number}.`)] }),
  };
}

/** The whole revision is in the card of the capture date. */
async function expectRevision(page: Page, value: string, language = 'en') {
  const provenance = page.locator('.provenance');
  await provenance.getByRole('button', { name: language === 'es' ? /, abre la revisión$/ : /, opens the revision$/ }).click();
  await expect(provenance.locator('.hint-card:popover-open code')).toHaveText(value);
  await page.keyboard.press('Escape');
}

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
      await expect(page.locator('.capture-workspace h1')).toBeFocused();
      await showSummary(page);
      const provenance = page.locator('.provenance');
      await expect(provenance).toContainText('GitHub Projects');
      await expectRevision(page, snapshot.revision.value, language);
      await expect(provenance).toContainText('fixture-viewer');
      const raw = page.locator('.capture-raw');
      await expect(raw.locator('pre')).toBeHidden();
      await raw.locator('summary').click();
      await expect(raw.locator('pre')).toBeVisible();
      await expect(raw.locator('pre')).toContainText('github-projects');
      await expect(raw.locator('pre')).toContainText(snapshot.revision.value);

      await showList(page);
      await captureCard(page).getByRole('button', { name: es ? 'Cambiar fuente…' : 'Change source…' }).click();
      await expect(page.getByText(es ? 'Conectado como fixture-viewer' : 'Connected as fixture-viewer')).toBeVisible();
      await expect(project).toHaveValue('Booking · #7');
      await noOverflow(page);
      await page.getByRole('button', { name: es ? 'Actualizar y abrir en Analizar' : 'Refresh and open in Analyze' }).click();
      await showSummary(page);
      await expectRevision(page, revised, language);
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
  await expect(page.locator('.source-panel').getByRole('button', { name: 'Refresh local workspace', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Change source…', exact: true }).click();
  const bar = page.locator('.sources-page');
  await expect(bar.getByRole('heading', { name: 'Sources', exact: true })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Refresh local workspace' })).toHaveCount(1);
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
    await expect(page.getByRole('alert')).toHaveText('The provider denied access. The token lacks a permission, or your account does not have access. Compare the token with the minimum permissions.');
    await expect(page.getByRole('heading', { name: 'Authenticate' })).toBeFocused();
    await expect(token(page)).toHaveValue('');
    const credential = azure ? { provider, language: 'en', tenant: 'sandbox', auth: 'pat', token: secret }
      : { provider, language: 'en', tenant: 'sandbox', auth: 'scoped', email: 'reader@example.invalid', token: secret };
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
      await expect(page.getByRole('combobox', { name: 'Acceptance criteria field' })).toHaveValue(/suggested$/);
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
    await expect(page.getByRole('alert')).toContainText('The session ended.');
    expect(last('read')).toEqual({ connectionId, scope: azure ? { project: 'Lab', area: 'Lab\\Booking', ids: ['4', '5'] }
      : { project: 'LAB', criteriaField: 'customfield_12345', ids: ['LAB-1', 'LAB-2'] } });
    await expect(page.getByRole('button', { name: 'Connect', exact: true })).toBeEnabled();
    await expect(page.locator('.item-list')).toHaveCount(0);

    await source(page, 'snapshot').click();
    await page.locator('.lifecycle-snapshot input[type=file]').setInputFiles(`fixtures/lifecycle/${provider}-en.json`);
    await showSummary(page);
    await expect(page.locator('.capture-raw pre')).toContainText('Imported observation');
    await showList(page);
    await expect(captureCard(page)).toContainText('Imported snapshot');
    await expect(captureCard(page)).toContainText('Offline');
    expect(external).toEqual([]);
    expect(paths()).toEqual(['connect', 'connect', ...discovered, 'read', 'disconnect']);
  });

  test(`${provider} item checklist filters, selects what is shown, leaves out unread types and adds manual IDs`, async ({ page, workspace: { url } }) => {
    const { last } = await lifecycle(page, provider);
    await openProvider(page, url, provider);
    await authenticate(page, provider);
    if (azure) await pick(page, 'Project', 'Lab');
    const [first, second, unsupported] = azure ? ['4', '5', '6'] : ['LAB-1', 'LAB-2', 'LAB-3'];
    const picker = page.locator('.item-picker');
    const checkboxes = picker.getByRole('checkbox');
    const count = picker.getByRole('status');
    await expect(checkboxes).toHaveCount(2);
    await expect(count).toHaveText('0 selected');
    await expect(picker.locator('.type-list')).toHaveText(new RegExp('^' + (azure ? 'Feature' : 'Epic') + ' · 1'));
    await expect(picker.getByRole('heading', { name: 'Other types' })).toHaveCount(1);

    const filter = picker.getByRole('searchbox', { name: 'Filter items' });
    await filter.fill('CHARGE');
    await expect(checkboxes).toHaveCount(1);
    await picker.getByRole('button', { name: 'Select all shown' }).click();
    await expect(count).toHaveText('1 selected');
    await filter.fill('');
    await expect(picker.getByRole('checkbox', { name: 'Charge a booking' })).toBeChecked();
    await expect(picker.getByRole('checkbox', { name: 'Hold a booking' })).not.toBeChecked();

    await picker.getByRole('button', { name: 'Select all shown' }).click();
    await expect(count).toHaveText('2 selected');

    await page.getByText('Add IDs manually').click();
    const manual = page.getByLabel('Item IDs, separated by commas');
    const [added, removed] = azure ? ['90', '91'] : ['LAB-90', 'LAB-91'];
    await manual.fill(`${added}, ${removed}, ${first}`);
    await page.getByRole('button', { name: 'Add', exact: true }).click();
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

const refusals = [
  ['github-projects', 'token', 'Access token', 'Paste the whole token, without spaces.', failure(400, 'invalid-request', 'token')],
  ['azure-devops', 'tenant', 'Azure DevOps organization', 'No organization or site with this name. Use the name, or paste its URL.', failure(422, 'scope-unverified', 'tenant')],
  ['jira-cloud', 'tenant', 'Jira site', 'No organization or site with this name. Use the name, or paste its URL.', failure(422, 'scope-unverified', 'tenant')],
  ['jira-cloud', 'email', 'Jira account email', 'Enter the email of the Atlassian account.', failure(400, 'invalid-request', 'email')],
] as const;

/** Submits a credential that the first connection attempt refuses with `answer`. */
async function submitRefused(page: Page, url: string, provider: Provider, answer: object) {
  await lifecycle(page, provider, ({ path }, count) => path === 'connect' && count === 1 ? answer : undefined);
  await openProvider(page, url, provider);
  await expect(page.locator('.connect-credential [aria-invalid]')).toHaveCount(0);
  if (provider !== 'github-projects') await input(page, 'tenant').fill('sandbox');
  if (provider === 'jira-cloud') await input(page, 'email').fill('reader@example.invalid');
  await token(page).fill(secret);
  await token(page).press('Enter');
}

for (const [provider, field, label, message, answer] of refusals) {
  test(`${provider} marks a refused ${field} and explains it, and the next attempt clears it`, async ({ page, workspace: { url } }) => {
    await submitRefused(page, url, provider, answer);
    const refused = input(page, field);
    const error = page.locator('.field-error');
    await expect(error).toHaveText(message);
    await expect(error).toBeVisible();
    await expect(refused).toHaveAttribute('aria-invalid', 'true');
    // The message describes the field; its name stays the label a person reads.
    await expect(refused).toHaveAccessibleName(label);
    expect(await refused.evaluate(node => (node.getAttribute('aria-describedby') ?? '').split(' ')
      .map(id => document.getElementById(id)?.textContent))).toContain(message);
    await expect(page.locator('.connect-credential [aria-invalid]')).toHaveCount(1);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await noOverflow(page);
    await token(page).fill(secret);
    await token(page).press('Enter');
    await expect(page.getByText('Connected as fixture-viewer')).toBeVisible();
    await expect(error).toHaveCount(0);
  });
}

for (const [provider, field, , , answer] of refusals) {
  test(`${provider} moves keyboard focus to a refused ${field}`, async ({ page, workspace: { url } }) => {
    await submitRefused(page, url, provider, answer);
    await expect(page.locator('.field-error')).toBeVisible();
    await expect(input(page, field)).toBeFocused();
  });
}

test('each credential field is named by its label alone', async ({ page, workspace: { url } }) => {
  await lifecycle(page, 'github-projects');
  await openProvider(page, url, 'github-projects');
  const controls = page.locator('.connect-credential').locator('input, select');
  const named = async (names: string[]) => {
    await expect(controls).toHaveCount(names.length);
    for (const [index, name] of names.entries()) await expect(controls.nth(index)).toHaveAccessibleName(name);
  };
  await named(['Access token']);
  await expect(token(page)).toHaveAccessibleDescription(/^The token stays in this local server's memory/);
  await source(page, 'azure-devops').click();
  await named(['Azure DevOps organization', 'Credential type', 'Access token']);
  await expect(input(page, 'tenant')).toHaveAccessibleDescription('Name or URL, such as dev.azure.com/contoso.');
  await source(page, 'jira-cloud').click();
  await named(['Jira site', 'Jira account email', 'Credential type', 'Access token']);
  await expect(input(page, 'tenant')).toHaveAccessibleDescription('Name or URL, such as contoso.atlassian.net.');
  await expect(input(page, 'email')).toHaveAttribute('autocomplete', 'email');
  await expect(page.locator('.token-help')).toHaveRole('group');
  await expect(page.locator('.token-help')).toHaveAccessibleName('Need a token?');
});

for (const [provider, typed] of [
  ['azure-devops', 'https://sandbox.visualstudio.com/x'],
  ['azure-devops', 'dev.azure.com/Sandbox'],
  ['jira-cloud', 'https://sandbox.atlassian.net/jira'],
] as const) {
  test(`${provider} takes the name from the pasted address ${typed}`, async ({ page, workspace: { url } }) => {
    const { last } = await lifecycle(page, provider);
    await openProvider(page, url, provider);
    await input(page, 'tenant').fill(typed);
    if (provider === 'jira-cloud') await input(page, 'email').fill('reader@example.invalid');
    await token(page).fill(secret);
    await token(page).press('Enter');
    await expect(page.getByText('Connected as fixture-viewer')).toBeVisible();
    expect(last('connect')!.tenant).toBe('sandbox');
  });
}

test('Jira sends the credential type that was chosen and explains it', async ({ page, workspace: { url } }) => {
  const { last } = await lifecycle(page, 'jira-cloud');
  await openProvider(page, url, 'jira-cloud');
  const kind = page.getByRole('combobox', { name: 'Credential type', exact: true });
  const help = page.locator('.token-help');
  await expect(kind).toHaveValue('scoped');
  await expect(kind.locator('option')).toHaveText(['Token with scopes (recommended)', 'Token without scopes']);
  await expect(help).toContainText('Scopes read:jira-work and read:jira-user.');
  await authenticate(page, 'jira-cloud');
  expect(last('connect')!.auth).toBe('scoped');

  await disconnect(page);
  await kind.selectOption('classic');
  await expect(help).toContainText('A token without scopes carries the full access of your account.');
  await expect(help).not.toContainText('read:jira-work');
  await authenticate(page, 'jira-cloud');
  expect(last('connect')!.auth).toBe('classic');
});

test('the Entra command is copied and the button says so', async ({ page, context, browserName, workspace: { url } }) => {
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await lifecycle(page, 'azure-devops');
  await openProvider(page, url, 'azure-devops');
  const kind = page.getByRole('combobox', { name: 'Credential type', exact: true });
  await kind.selectOption('entra');
  await page.getByRole('button', { name: 'Copy command', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
  // Only Chromium lets a test read the clipboard back.
  if (browserName === 'chromium') expect(await page.evaluate(() => navigator.clipboard.readText()))
    .toBe(await page.locator('.token-help code').textContent());
  await kind.selectOption('pat');
  await kind.selectOption('entra');
  await expect(page.getByRole('button', { name: 'Copy command', exact: true })).toBeVisible();
});

test('a credential that sees no projects is told so', async ({ page, workspace: { url } }) => {
  await lifecycle(page, 'azure-devops', ({ path }) => path === 'connect' ? connected('azure-devops', undefined, list([])) : undefined);
  await openProvider(page, url, 'azure-devops');
  await authenticate(page, 'azure-devops');
  const scope = step(page, 'Choose the scope');
  await expect(scope.getByRole('status')).toHaveText('This credential sees no projects. Check its permissions.');
  await expect(scope.getByRole('combobox')).toHaveCount(0);
  await expect(page.locator('.item-picker')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Read and open in Analyze' })).toHaveCount(0);
});

test('a Jira site without a criteria field reads the description only', async ({ page, workspace: { url } }) => {
  const { last } = await lifecycle(page, 'jira-cloud', ({ body }) => body.kind === 'fields' ? { json: list([]) } : undefined);
  await openProvider(page, url, 'jira-cloud');
  await authenticate(page, 'jira-cloud');
  await expect(page.getByRole('combobox', { name: 'Acceptance criteria field (optional)' })).toHaveValue('None: use the description');
  await page.locator('.item-picker').getByRole('checkbox', { name: 'Hold a booking' }).check();
  await page.getByRole('button', { name: 'Read and open in Analyze' }).click();
  await expect(page.locator('.capture-workspace')).toBeVisible();
  expect(last('read')!.scope).toEqual({ project: 'LAB', ids: ['LAB-1'] });
});

test('a Jira site without a suggested criteria field uses the description until one is chosen', async ({ page, workspace: { url } }) => {
  const { last } = await lifecycle(page, 'jira-cloud', ({ body }) => body.kind === 'fields'
    ? { json: list([{ id: 'customfield_10001', name: 'Notes' }, { id: 'customfield_10002', name: 'Notes' }]) } : undefined);
  await openProvider(page, url, 'jira-cloud');
  await authenticate(page, 'jira-cloud');
  await expect(page.getByRole('combobox', { name: 'Acceptance criteria field (optional)' })).toHaveValue('None: use the description');
  await expect(page.locator('.item-list')).toBeVisible();
  // Two fields of one name are told apart by their identifier.
  await pick(page, 'Acceptance criteria field (optional)', 'Notes · customfield_10002');
  await page.locator('.item-picker').getByRole('checkbox', { name: 'Hold a booking' }).check();
  await page.getByRole('button', { name: 'Read and open in Analyze' }).click();
  expect(last('read')!.scope!.criteriaField).toBe('customfield_10002');
});

test('a scope without stories or tasks says so and still takes IDs by hand', async ({ page, workspace: { url } }) => {
  const { last } = await lifecycle(page, 'azure-devops', ({ body }) => body.kind === 'items' ? { json: list([]) } : undefined);
  await openProvider(page, url, 'azure-devops');
  await authenticate(page, 'azure-devops');
  await pick(page, 'Project', 'Lab');
  const picker = page.locator('.item-picker');
  await expect(picker.getByRole('status')).toHaveText('No items in this scope.');
  // The project's own area is chosen first, and its items may all be in an area below it.
  const areaOnly = picker.getByText('Only items directly in this area are listed. For those in an area below it, choose that area.');
  await expect(areaOnly).toBeVisible();
  await pick(page, 'Area path', 'Lab\\Booking');
  await expect(picker.getByRole('status')).toBeVisible();
  await expect(areaOnly).toHaveCount(0);
  await expect(picker.getByRole('checkbox')).toHaveCount(0);
  await expect(picker.getByRole('searchbox')).toHaveCount(0);
  await page.getByText('Add IDs manually').click();
  await page.getByLabel('Item IDs, separated by commas').fill('90');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(picker.getByRole('checkbox', { name: '90', exact: true })).toBeChecked();
  await page.getByRole('button', { name: 'Read and open in Analyze' }).click();
  await expect(page.locator('.capture-workspace')).toBeVisible();
  expect(last('read')!.scope!.ids).toEqual(['90']);
});

for (const cut of ['projects', 'areas', 'items'] as const) {
  test(`a shortened list of ${cut} says that not everything is listed`, async ({ page, workspace: { url } }) => {
    await lifecycle(page, 'azure-devops', ({ path, body }) => {
      if (path === 'connect') return connected('azure-devops', undefined, list(projects['azure-devops'], cut === 'projects'));
      if (body.kind === 'areas') return { json: list([{ id: 'Lab', name: 'Lab' }], cut === 'areas') };
      if (body.kind === 'items') return { json: list(items['azure-devops'], cut === 'items') };
      return undefined;
    });
    await openProvider(page, url, 'azure-devops');
    await authenticate(page, 'azure-devops');
    const scope = step(page, 'Choose the scope');
    await expect(page.getByText(/^Not everything /)).toHaveCount(cut === 'projects' ? 1 : 0);
    await pick(page, 'Project', 'Lab');
    await expect(page.locator('.item-list')).toBeVisible();
    const notice = page.getByText(/^Not everything /);
    await expect(notice).toHaveCount(1);
    await expect(notice).toBeVisible();
    // Only the items can be added by hand. No number: the limit differs between lists.
    await expect(notice).toHaveText(cut === 'items' ? 'Not everything is listed. Add the missing IDs by hand.'
      : 'Not everything the provider holds is listed here.');
    await expect((cut === 'items' ? page.locator('.item-picker') : scope).getByText(/^Not everything /)).toHaveCount(1);
  });
}

/** Opens the explanation beside a line and returns its text. */
async function explained(page: Page, line: Locator) {
  await line.locator('.hint-trigger').click();
  const card = line.locator('.hint-card');
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute('data-side', /above|below/);
  const box = (await card.boundingBox())!;
  const { width, height } = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(width);
  expect(box.y + box.height).toBeLessThanOrEqual(height);
  const text = (await card.innerText()).replace(/\s+/g, ' ');
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  await expect(line.locator('.hint-trigger')).toBeFocused();
  return text;
}

for (const [name, limits, headline, line, why] of [
  ['the size of a capture', { sizeLimit: { kept: 5, total: 1086 } }, '5 of 1086 cards in this read', '1081 do not fit in 1 MB', 'Limit of 1 MB per read'],
  ['the cards of a Project', { paginationLimited: true, cardLimit: { kept: 5, total: 1086 } }, '5 of 1086 cards in this read', '1081 are over the limit of 500 cards', 'Limit of 500 cards'],
  ['the fields of a card', { paginationLimited: true, fieldLimited: true }, '5 items in this read', 'Fields of the cards with the most data', 'Fields per card'],
] as const) {
  test(`a read that reached a limit on ${name} says it and explains it`, async ({ page, workspace: { url } }) => {
    const { snapshot } = await lifecycle(page, 'github-projects', ({ path }, count) =>
      path === 'read' && count === 1 ? { json: { connectionId, snapshot, paginationLimited: false, ...limits } } : undefined);
    await openProvider(page, url, 'github-projects');
    await readGitHub(page);
    await showSummary(page);
    await expect(page.getByRole('heading', { level: 2, name: headline })).toBeVisible();
    await expect(page.locator('.reading-summary .coverage')).toHaveText('Incomplete read');
    const gap = page.locator('.reading-gaps li').filter({ hasText: line });
    expect(await explained(page, gap)).toContain(why);
    await noOverflow(page);
    await showList(page);
    await captureCard(page).getByRole('button', { name: 'Refresh', exact: true }).click();
    await showSummary(page);
    await expect(gap).toHaveCount(0);
  });
}

for (const language of ['en', 'es'] as const) {
  test(`${language} reads only the open cards of a Project, and says which Project and how many were left out`, async ({ page, workspace: { url } }) => {
    const es = language === 'es';
    const many = { ...manyCards(3), scope: 'fixture#7 is:open' };
    const { last } = await lifecycle(page, 'github-projects', ({ path, body }) => path === 'read' && body.scope?.openOnly
      ? { json: { connectionId, snapshot: many, paginationLimited: false, excluded: 893 } } : undefined, language);
    await openProvider(page, url, 'github-projects', language);
    await authenticate(page, 'github-projects', language);
    await pick(page, words[language].githubProject, 'Booking · #7');
    const open = page.getByRole('checkbox', { name: es ? 'Solo abiertas' : 'Open cards only', exact: true });
    await expect(open).not.toBeChecked();
    await expect(page.locator('.connect-scope')).toContainText(es ? 'Se lee el Project completo' : 'The whole Project is read');
    await open.check();
    await expect(page.locator('.connect-scope')).toContainText(es ? 'Se leen todas las tarjetas abiertas' : 'All the open cards are read');
    await expect(page.locator('.connect-review')).toContainText(es ? 'Booking · Solo abiertas' : 'Booking · Open cards only');
    expect((await new AxeBuilder({ page }).include('.connect-scope').analyze()).violations).toEqual([]);
    await noOverflow(page);
    await page.getByRole('button', { name: words[language].read }).click();
    expect(last('read')).toEqual({ connectionId, scope: { project: '7', openOnly: true } });

    await expect(captureCard(page).getByRole('listitem').first()).toHaveText(es ? 'Booking fixture#7 · Solo abiertas' : 'Booking fixture#7 · Open cards only');
    await showSummary(page);
    await expect(page.locator('.reading-summary')).toContainText(es ? '893 tarjetas que no están abiertas quedan fuera' : '893 cards that are not open were left out');
    await noOverflow(page);

    // Only the scope that is already open is refreshed. Any other one is a new read.
    await showList(page);
    await captureCard(page).getByRole('button', { name: es ? 'Cambiar fuente…' : 'Change source…' }).click();
    const refresh = page.getByRole('button', { name: es ? 'Actualizar y abrir en Analizar' : 'Refresh and open in Analyze' });
    const read = page.getByRole('button', { name: words[language].read });
    await expect(refresh).toBeVisible();
    await open.uncheck();
    await expect(read).toBeVisible();
    await open.check();
    await expect(refresh).toBeVisible();
    await pick(page, words[language].githubProject, 'Billing · #8');
    await expect(read).toBeVisible();

    // A refresh from the card reads what it shows, whatever was chosen in Sources since.
    await backToAnalyze(page, language).click();
    await captureCard(page).getByRole('button', { name: es ? 'Actualizar' : 'Refresh', exact: true }).click();
    await expect.poll(() => last('read')).toEqual({ connectionId, scope: { project: '7', openOnly: true } });
    await expect(captureCard(page).getByRole('listitem').first()).toContainText('Booking');
  });
}

for (const language of ['en', 'es'] as const) {
  test(`${language} a refresh from the source card shows that it is reading until it ends`, async ({ page, workspace: { url } }) => {
    const [idle, busy] = language === 'es' ? ['Actualizar', 'Actualizando…'] : ['Refresh', 'Refreshing…'];
    let release = () => {};
    const { paths, snapshot } = await lifecycle(page, 'github-projects', undefined, language);
    await openProvider(page, url, 'github-projects', language);
    await readGitHub(page, language);
    await page.route('**/api/lifecycle/read', async route => {
      await new Promise<void>(resolve => { release = resolve; });
      await route.fallback();
    });
    const card = captureCard(page);
    const button = card.getByRole('button', { name: idle, exact: true });
    const reading = card.getByRole('button', { name: busy, exact: true });
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(reading).toBeFocused();
    await expect(reading).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByRole('status').filter({ hasText: busy })).toHaveCount(1);
    // The previous read stays on screen, and another press does not start a second one.
    await expect(captured(page)).toHaveCount(snapshot.items.length);
    await page.keyboard.press('Enter');
    expect((await new AxeBuilder({ page }).include('.source-card').analyze()).violations).toEqual([]);
    await noOverflow(page);
    release();
    await expect(button).toBeVisible();
    // The new read takes focus to its heading, as any read does.
    await expect(page.locator('.capture-workspace h1')).toBeFocused();
    await expect(button).not.toHaveAttribute('aria-disabled');
    expect(paths().filter(path => path === 'read')).toHaveLength(2);
  });
}

test('a selection that did not arrive whole says how many are missing', async ({ page, workspace: { url } }) => {
  const { snapshot } = await lifecycle(page, 'azure-devops', ({ path }) =>
    path === 'read' ? { json: { connectionId, snapshot: { ...snapshot, coverage: 'partial', items: snapshot.items.slice(0, 1).map(item => ({ ...item, dependencies: [] })) }, paginationLimited: false } } : undefined, 'es');
  await openProvider(page, url, 'azure-devops', 'es');
  await authenticate(page, 'azure-devops', 'es');
  await pick(page, 'Proyecto', 'Lab');
  await page.getByRole('checkbox', { name: 'Hold a booking' }).check();
  await page.getByRole('checkbox', { name: 'Charge a booking' }).check();
  await page.getByRole('button', { name: words.es.read }).click();
  await showSummary(page);
  await expect(page.getByRole('heading', { level: 2, name: '1 de 2 seleccionados en esta lectura' })).toBeVisible();
  const gap = page.locator('.reading-gaps li').filter({ hasText: '1 seleccionado no llegó' });
  expect(await explained(page, gap)).toContain('Comprueba sus IDs y tus permisos.');
});

for (const [language, text] of [['en', 'Relations not read: dependencies'], ['es', 'Relaciones no leídas: dependencias']] as const) {
  test(`${language} an Issue says that its dependencies were not read, and one without them does not`, async ({ page, workspace: { url } }) => {
    const snapshot = manyCards(5);
    // Requirement 5 also has a body that is too long to be captured.
    for (const item of snapshot.items) if (item.id === 'card-2' || item.id === 'card-5') item.fields.push({ id: 'dependencies', coverage: 'unknown' });
    await lifecycle(page, 'github-projects', ({ path }) => path === 'read' ? { json: { connectionId, snapshot, paginationLimited: false } } : undefined, language);
    await openProvider(page, url, 'github-projects', language);
    await readGitHub(page, language);
    const item = page.locator('.capture-item');
    const line = item.getByText(text, { exact: true });
    for (const [number, shown] of [[1, 0], [2, 1], [5, 1]] as const) {
      await showList(page);
      await captured(page).filter({ hasText: `Requirement ${number}#` }).click();
      await expect(item.getByRole('heading', { level: 2, name: `Requirement ${number}` })).toBeVisible();
      await expect(line).toHaveCount(shown);
      // Said in words, and not listed again as a field with a technical name.
      await expect(item.locator('.capture-fields li').filter({ hasText: 'dependencies' })).toHaveCount(0);
      // Requirement 5 says on its description row what was not read. These 1.0 items record no parent, so the other note stays.
      await expect(item.locator('.item-note')).toHaveCount((number === 5 ? 0 : 1) + shown);
      if (!shown) continue;
      await expect(line).toBeVisible();
      const [first, own] = await Promise.all([item.locator('.item-note').first().boundingBox(), line.boundingBox()]);
      expect(Math.abs(first!.x - own!.x)).toBeLessThan(1);
    }
    await noOverflow(page);
  });
}

test('the mark of an unproven format is not listed as a field of the item', async ({ page, workspace: { url } }) => {
  const snapshot = manyCards(5);
  const card = snapshot.items.find(item => item.id === 'card-2')!;
  card.coverage = 'partial';
  card.fields.push({ id: 'format:body', coverage: 'unknown' });
  await lifecycle(page, 'github-projects', ({ path }) => path === 'read' ? { json: { connectionId, snapshot, paginationLimited: false } } : undefined);
  await openProvider(page, url, 'github-projects', 'en');
  await readGitHub(page, 'en');
  await showList(page);
  await captured(page).filter({ hasText: 'Requirement 2#' }).click();
  const item = page.locator('.capture-item');
  await expect(item.locator('.capture-fields li').filter({ hasText: 'Description' })).toHaveCount(1);
  await expect(item.locator('.capture-fields li').filter({ hasText: 'format:body' })).toHaveCount(0);
});

const formatWords = {
  en: {
    fields: ['Description, Format not proven', 'Acceptance criteria, Format not proven'], cause: 'Its format could not be proven: it is kept as HTML and is not updated.',
    gap: 'Unproven text format in 2 items', status: 'Content read',
    hint: 'The text of every item in the list was read. The format of some of it could not be proven: it is kept as HTML and is not updated.',
    gapHint: 'Its text was read, but its format could not be proven: it is kept as HTML and is not updated.',
  },
  es: {
    fields: ['Descripción, Formato sin probar', 'Criterios de aceptación, Formato sin probar'], cause: 'No se pudo probar su formato: se conserva como HTML y no se actualiza.',
    gap: 'Formato del texto sin probar en 2 elementos', status: 'Contenido leído',
    hint: 'El texto de todos los elementos de la lista está leído. No se pudo probar el formato de parte de él: se conserva como HTML y no se actualiza.',
    gapHint: 'Su texto se ha leído, pero no se pudo probar su formato: se conserva como HTML y no se actualiza.',
  },
} as const;
for (const language of ['en', 'es'] as const) {
  test(`${language} an unproven format is named field by field, and the summary says nothing else is missing`, async ({ page, workspace: { url } }) => {
    const w = formatWords[language];
    const base = await snapshotOf('azure-devops', language);
    const criteria = 'Microsoft.VSTS.Common.AcceptanceCriteria';
    const seen = (id: string, original: string) =>
      ({ id, coverage: 'observed' as const, evidence: { format: 'html' as const, original, firstLine: 1, revision: { kind: 'provider' as const, value: '1' } } });
    const mark = (id: string) => ({ id: 'format:' + id, coverage: 'unknown' as const });
    const item = (number: number, fields: SourceSnapshotV1['items'][number]['fields']): SourceSnapshotV1['items'][number] => ({
      id: String(number), key: String(number), kind: 'requirement', coverage: 'partial', dependencies: [], parent: { coverage: 'absent' },
      fields: [seen('title', 'Item ' + number), ...fields] });
    const snapshot: SourceSnapshotV1 = { ...base, coverage: 'partial', unread: undefined, items: [
      item(1, [seen('body', '<p>One.</p>'), seen(criteria, '<p>Two.</p>'), mark('body'), mark(criteria)]),
      item(2, [seen('body', '<p>One.</p>'), seen(criteria, '<p>Two.</p>'), mark(criteria)]),
    ] };
    await lifecycle(page, 'azure-devops', ({ path }) => path === 'read' ? { json: { connectionId, snapshot, paginationLimited: false } } : undefined, language);
    await openProvider(page, url, 'azure-devops', language);
    await authenticate(page, 'azure-devops', language);
    await pick(page, words[language].project, 'Lab');
    await page.getByRole('checkbox').first().check();
    await page.getByRole('button', { name: words[language].read }).click();
    await showSummary(page);
    const summary = page.locator('.reading-summary');
    await expect(summary.locator('header .coverage')).toHaveText(w.status);
    await expect(summary.locator('.reading-gaps li')).toContainText(w.gap);
    await summary.locator('.reading-gaps .hint-trigger').click();
    await expect(page.getByText(w.gapHint, { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await showList(page);
    await captureCard(page).locator('.hint-trigger').click();
    await expect(page.getByText(w.hint, { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await captured(page).filter({ hasText: 'Item 1' }).click();
    const detail = page.locator('.capture-item');
    await expect(detail.locator('.item-note')).toHaveCount(0);
    for (const name of w.fields) await expect(detail.getByRole('button', { name, exact: true }).locator('svg')).toHaveCount(1);
    await expect(detail.locator('.capture-fields blockquote')).toHaveText(['One.', 'Two.']);
    await detail.getByRole('button', { name: w.fields[0], exact: true }).click();
    await expect(page.locator('.hint-card:popover-open')).toContainText(w.cause);
    await page.keyboard.press('Escape');
    await expect(detail.locator('.capture-fields li').filter({ hasText: 'format:' })).toHaveCount(0);
    await noOverflow(page);
  });
}

test('an unproven format beside another gap is counted, and the summary does not say that it is the only one', async ({ page, workspace: { url } }) => {
  const base = await snapshotOf('azure-devops', 'en');
  const text = { id: 'body', coverage: 'observed' as const, evidence: { format: 'html' as const, original: '<p>One.</p>', firstLine: 1,
    revision: { kind: 'provider' as const, value: '1' } } };
  const item = (number: number, more: SourceSnapshotV1['items'][number]['fields']): SourceSnapshotV1['items'][number] => ({
    id: String(number), key: String(number), kind: 'requirement', coverage: 'partial', dependencies: [], parent: { coverage: 'absent' },
    fields: [text, { id: 'format:body', coverage: 'unknown' }, ...more] });
  const snapshot: SourceSnapshotV1 = { ...base, coverage: 'partial', unread: undefined,
    items: [item(1, []), item(2, [{ id: 'dependencies', coverage: 'unknown' }])] };
  await lifecycle(page, 'azure-devops', ({ path }) => path === 'read' ? { json: { connectionId, snapshot, paginationLimited: false } } : undefined);
  await openProvider(page, url, 'azure-devops');
  await authenticate(page, 'azure-devops', 'en');
  await pick(page, words.en.project, 'Lab');
  await page.getByRole('checkbox').first().check();
  await page.getByRole('button', { name: words.en.read }).click();
  await showSummary(page);
  const gaps = page.locator('.reading-summary .reading-gaps li');
  await expect(gaps.filter({ hasText: 'Unproven text format in 2 items' })).toHaveCount(1);
  // The other gap is a relation, which its item names: it is not counted again as additional data.
  await expect(gaps.filter({ hasText: 'Additional data' })).toHaveCount(0);
  await showList(page);
  await captureCard(page).locator('.hint-trigger').click();
  await expect(page.getByText('Some relations were not read in full')).toBeVisible();
});

const descriptionWords = {
  en: { name: 'Description', empty: '1 without a description', missing: '1 with content not read', itemEmpty: 'Empty', itemMissing: 'Not received', read: 'Read' },
  es: { name: 'Descripción', empty: '1 sin descripción', missing: '1 con contenido no leído', itemEmpty: 'Vacío', itemMissing: 'No recibido', read: 'Leído' },
} as const;
for (const language of ['en', 'es'] as const) for (const provider of ['azure-devops', 'jira-cloud'] as const) {
  test(`${language} ${provider} shows the description of an item, and tells an empty one from one that did not arrive`, async ({ page, workspace: { url } }) => {
    const w = descriptionWords[language];
    const base = await snapshotOf(provider, language);
    const seen = (id: string, format: 'text' | 'html' | 'adf-json', original: string) =>
      ({ id, coverage: 'observed' as const, evidence: { format, original, firstLine: 1, revision: { kind: 'provider' as const, value: '1' } } });
    const written = 'The guest keeps the room.';
    const body = provider === 'azure-devops' ? seen('body', 'html', `<p>${written}</p>`)
      : seen('body', 'adf-json', JSON.stringify({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: written }] }] }));
    const item = (number: number, field: SourceSnapshotV1['items'][number]['fields'][number]): SourceSnapshotV1['items'][number] => ({ id: String(number), key: provider === 'azure-devops' ? String(number) : 'LAB-' + number,
      kind: 'task', coverage: field.coverage === 'unknown' ? 'partial' : 'observed', dependencies: [], fields: [seen('title', 'text', 'Item ' + number), field] });
    const snapshot: SourceSnapshotV1 = { ...base, coverage: 'partial', items: [item(1, body), item(2, { id: 'body', coverage: 'absent' }), item(3, { id: 'body', coverage: 'unknown' })] };
    await lifecycle(page, provider, ({ path }) => path === 'read' ? { json: { connectionId, snapshot, paginationLimited: false } } : undefined, language);
    await openProvider(page, url, provider, language);
    await authenticate(page, provider, language);
    if (provider === 'azure-devops') await pick(page, words[language].project, 'Lab');
    await page.getByRole('checkbox').first().check();
    await page.getByRole('button', { name: words[language].read }).click();
    await showSummary(page);
    await expect(page.getByRole('button', { name: w.empty })).toBeVisible();
    await expect(page.getByRole('button', { name: w.missing })).toBeVisible();
    const detail = page.locator('.capture-item');
    const open = async (number: number) => {
      await showList(page);
      await captured(page).filter({ hasText: 'Item ' + number }).click();
      await expect(detail.getByRole('heading', { level: 2, name: 'Item ' + number })).toBeVisible();
    };
    await open(1);
    const row = detail.locator('.capture-fields li').filter({ hasText: w.name });
    await expect(row.locator('blockquote')).toHaveText(written);
    await expect(row.locator('.field-state')).toHaveCount(0);
    await expect(row.getByText(w.read, { exact: true })).toHaveCount(0);
    await expect(detail.locator('.item-note')).toHaveCount(0);
    await open(2);
    await expect(row.locator('.field-state')).toHaveText(w.itemEmpty);
    await expect(detail.locator('.item-note')).toHaveCount(0);
    await open(3);
    await expect(row.locator('.field-state')).toHaveText(w.itemMissing);
    await expect(detail.locator('.item-note')).toHaveCount(0);
    await noOverflow(page);
  });
}

async function openMany(page: Page, url: string, count: number) {
  const snapshot = manyCards(count);
  const result = await lifecycle(page, 'github-projects', ({ path }, reads) => path === 'read'
    ? { json: { connectionId, snapshot: { ...snapshot, revision: { ...snapshot.revision, value: 'many-' + reads } }, paginationLimited: false } } : undefined);
  await openProvider(page, url, 'github-projects');
  await readGitHub(page);
  return result;
}

test('a person finds one of many captured items by its text and reads it', async ({ page, workspace: { url } }) => {
  await openMany(page, url, 500);
  const search = page.getByRole('searchbox', { name: 'Search all content' });
  await expect(captured(page)).toHaveCount(500);
  await expect(captured(page).nth(7)).toContainText('Requirement 9');
  await expect(captured(page).nth(8)).toContainText('Requirement 10');
  // Labels and hierarchy that are not included do not mark an item whose text was read.
  await expect(captured(page).nth(0)).toHaveText('Requirement 1#1 · Issue');
  await search.fill('CADUCO reserva');
  await expect(captured(page)).toHaveText(['Requirement 40#40 · IssueFound in: Description']);
  await expect(page.locator('.capture-count')).toContainText('1 of 500');
  await expect(page.locator('.capture-workspace > p[role=status]').nth(1)).toHaveText('1 of 500');
  await search.press('Enter');
  await expect(page.getByRole('heading', { level: 2, name: 'Requirement 40' })).toBeFocused();
  await expect(page.locator('.capture-fields blockquote')).toContainText('La reserva caducó.');
  await showList(page);
  await search.fill('nothing holds this');
  await expect(page.locator('.capture-items .capture-none')).toHaveText('No matches');
  await expect(page.locator('.capture-list')).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(search).toBeFocused();
  await expect(captured(page)).toHaveCount(500);
  await noOverflow(page);
});

test('a search finds the text that a formatted value shows', async ({ page, workspace: { url } }) => {
  // A browser takes seconds to build trees this deep. It reads each closing tag here as part of the tag before it.
  const deep = '<a </a><div </div>'.repeat(5_000);
  const criteria = ['<p><b>u</b>ser</p><p>agrees</p>', '<p>Tambi&eacute;n &quot;firme&quot;&nbsp;&amp; pagada</p>', '<p>It doesn&#x27;t expire</p>',
    '<b>angle</b>' + '<'.repeat(99_000),
    '<p>bottom &amp; b</p>' + deep, '<div><br></div>'];
  const snapshot = await snapshotOf('azure-devops');
  const [first] = snapshot.items;
  const items = Array.from({ length: 12 }, (_, index) => ({ ...first, id: String(index + 1), key: String(index + 1), dependencies: [],
    fields: first.fields.map(field => field.id !== 'Microsoft.VSTS.Common.AcceptanceCriteria' || field.coverage !== 'observed' ? field
      : { ...field, evidence: { ...field.evidence, original: criteria[index] ?? '<p>Nothing else</p>' + deep } }) }));
  await page.goto(url);
  await page.getByRole('button', { name: 'Sources', exact: true }).click();
  await page.locator('[data-source-option="snapshot"]').click();
  await page.locator('.lifecycle-snapshot input[type=file]').setInputFiles({ name: 'capture.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ ...snapshot, items })) });
  const search = page.getByRole('searchbox', { name: 'Search all content' });
  const start = Date.now();
  await expect(captured(page)).toHaveCount(12);
  // Wide enough for a loaded machine; the values are prepared in milliseconds.
  expect(Date.now() - start).toBeLessThan(3000);
  for (const [query, key] of [['user', 1], ['también', 2], ['"firme" & pagada', 2], ["doesn't", 3], ['angle', 4], ['bottom & b', 5]] as const) {
    await search.fill(query);
    await expect(captured(page)).toHaveCount(1);
    await expect(captured(page)).toContainText('#' + key);
  }
  for (const query of ['useragrees', 'eacute', '<p>', 'div']) {
    await search.fill(query);
    await expect(page.locator('.capture-items .capture-none')).toBeVisible();
  }
  await search.fill('user');
  await search.press('Enter');
  await expect(page.locator('.capture-fields blockquote')).toHaveText('user\nagrees');
});

test('the heading of the list is on the line of the tabs, and both columns start at one height', async ({ page, workspace: { url } }) => {
  await openMany(page, url, 50);
  if (page.viewportSize()!.width <= 760) return;
  const box = async (selector: string) => (await page.locator(selector).first().boundingBox())!;
  const middle = async (selector: string) => { const { y, height } = await box(selector); return y + height / 2; };
  expect(Math.abs(await middle('.capture-items .panel-title') - await middle('.capture-tabs [role=tab]'))).toBeLessThanOrEqual(1);
  expect(Math.abs((await box('.capture-items .source-card')).y - (await box('.reading-summary')).y)).toBeLessThanOrEqual(1);
  await page.getByRole('tab', { name: 'Assessment' }).click();
  expect(Math.abs((await box('.capture-items .source-card')).y - (await box('.assess-choice, .assess-empty')).y)).toBeLessThanOrEqual(1);
});

test('the summary leads to the items that need attention', async ({ page, workspace: { url } }) => {
  await openMany(page, url, 50);
  await showSummary(page);
  await expect(page.locator('.reading-gaps li').first()).toContainText('1 card without access');
  await page.getByRole('button', { name: '1 with content not read' }).click();
  await expect(page.getByRole('listbox', { name: 'Items' })).toBeFocused();
  await expect(captured(page)).toHaveText(['Requirement 5#5 · IssueIncomplete']);
  await page.keyboard.press('Enter');
  await expect(page.locator('.capture-fields .field-state').first()).toHaveText('Not supported');
  await showList(page);
  // The filter is a control of the list, so it is there while an item is open, and pressing it again clears it.
  await page.locator('.capture-filters').getByRole('button', { name: /^Incomplete/ }).click();
  await expect(captured(page)).toHaveCount(50);
  await page.locator('.capture-filters').getByRole('button', { name: /^No access/ }).click();
  await expect(captured(page)).toHaveText(['Card without accessNo access']);
});

test('the list is one keyboard stop, and refreshing keeps the search, the filter and the item', async ({ page, browserName, workspace: { url } }) => {
  await openMany(page, url, 50);
  const search = page.getByRole('searchbox', { name: 'Search all content' });
  const listbox = page.getByRole('listbox', { name: 'Items' });
  const active = () => listbox.evaluate(box => document.getElementById(box.getAttribute('aria-activedescendant')!)?.querySelector('strong')?.textContent);
  await search.fill('requirement 1');
  await search.press('ArrowDown');
  await expect(listbox).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect.poll(active).toBe('Requirement 10');
  await page.keyboard.press('End');
  await expect.poll(active).toBe('Requirement 41');
  await page.keyboard.press('Home');
  await expect.poll(active).toBe('Requirement 1');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  const heading = page.getByRole('heading', { level: 2, name: 'Requirement 10' });
  await expect(heading).toBeFocused();
  await showList(page);
  const kept = await captured(page).count();
  await captureCard(page).getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(page.locator('.capture-workspace h1').first()).toBeFocused();
  await expect(search).toHaveValue('requirement 1');
  await expect(captured(page)).toHaveCount(kept);
  await expect(page.locator('.capture-list [aria-selected=true]')).toContainText('Requirement 10');
  await search.focus();
  await page.keyboard.press('Escape');
  await expect(search).toHaveValue('');
  await expect(captured(page)).toHaveCount(50);
});

test('the page does not grow with the capture, and a short window never traps the list', async ({ page, workspace: { url } }, info) => {
  test.skip(info.project.name.endsWith('-375'), 'on a phone the list is the page');
  await openMany(page, url, 500);
  await page.setViewportSize({ width: 1280, height: 800 });
  const height = () => page.evaluate(() => document.documentElement.scrollHeight);
  const list = page.locator('.capture-list');
  expect(await height()).toBeLessThan(1100);
  expect(await list.evaluate(box => box.scrollHeight > box.clientHeight)).toBe(true);
  // As in a window at 200% zoom: the list gives up its own scroll and the page takes it.
  await page.setViewportSize({ width: 800, height: 450 });
  expect(await list.evaluate(box => box.scrollHeight - box.clientHeight)).toBeLessThanOrEqual(2);
  await noOverflow(page);
});

test('on a phone the list and the item take turns, and the place in the list is kept', async ({ page, workspace: { url } }, info) => {
  test.skip(!info.project.name.endsWith('-375'), 'wider windows show both');
  await openMany(page, url, 50);
  await captured(page).nth(30).scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => window.scrollY);
  const title = await captured(page).nth(30).locator('strong').textContent();
  await captured(page).nth(30).click();
  await expect(page.locator('.capture-list')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 2, name: title! })).toBeFocused();
  await expect(page.locator('.capture-steps')).toContainText('31 of 50');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.locator('.capture-steps')).toContainText('32 of 50');
  await page.locator('.capture-steps button').first().click();
  await expect(page.locator('.capture-list')).toBeFocused();
  expect(Math.abs(await page.evaluate(() => window.scrollY) - before)).toBeLessThan(120);
  await noOverflow(page);
});

test('an explanation opens with a resting mouse, a click or the keyboard, and never by focus alone', async ({ page, browserName, workspace: { url } }, info) => {
  test.skip(info.project.name.endsWith('-375'), 'a phone has no mouse; the test below taps');
  await openMany(page, url, 50);
  const line = page.locator('.reading-gaps li').first();
  const trigger = line.getByRole('button', { name: 'More information: No access' });
  const card = line.locator('.hint-card');
  await trigger.focus();
  await page.waitForTimeout(300);
  await expect(card).toBeHidden();
  await page.keyboard.press('Enter');
  await expect(card).toBeVisible();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Enter');
  await expect(card).toBeHidden();
  // Resting opens it, its card can be entered, and leaving closes it.
  await trigger.hover();
  await expect(card).toBeVisible();
  await card.hover();
  await page.waitForTimeout(400);
  await expect(card).toBeVisible();
  await page.mouse.move(2, 2);
  await expect(card).toBeHidden();
  // A click keeps open what resting had opened.
  await trigger.hover();
  await expect(card).toBeVisible();
  await trigger.click();
  await page.mouse.move(2, 2);
  await page.waitForTimeout(400);
  await expect(card).toBeVisible();
  // Scanned once its transition ends, or the contrast is that of a half-shown card. Not in Firefox
  // 1572, whose page process dies during the scan of this view; the behaviour above is the same there.
  if (browserName === 'firefox') return;
  await card.evaluate(element => Promise.all(element.getAnimations({ subtree: true }).map(animation => animation.finished)));
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(violations.map(({ id }) => id)).toEqual([]);
});

test('a click elsewhere closes an explanation', async ({ page, workspace: { url } }, info) => {
  test.skip(info.project.name.endsWith('-375'), 'the summary is not on screen first');
  await openMany(page, url, 50);
  const line = page.locator('.reading-gaps li').first();
  await line.locator('.hint-trigger').click();
  await expect(line.locator('.hint-card')).toBeVisible();
  await page.mouse.click(2, 400);
  await expect(line.locator('.hint-card')).toBeHidden();
});

test.describe('by touch', () => {
  test.use({ hasTouch: true });
  test('an explanation opens and closes with a tap', async ({ page, workspace: { url } }) => {
    await openMany(page, url, 50);
    const card = captureCard(page).locator('.hint-card');
    await captureCard(page).locator('.hint-trigger').tap();
    await expect(card).toBeVisible();
    await captureCard(page).locator('.hint-trigger').tap();
    await expect(card).toBeHidden();
  });
});

for (const refused of ['items', 'read'] as const) {
  test(`a refusal of the ${refused} request after connecting keeps the session and the choices`, async ({ page, workspace: { url } }) => {
    let denied = false;
    const { paths, last } = await lifecycle(page, 'azure-devops', ({ path, body }) => {
      if (denied || (refused === 'read' ? path !== 'read' : body.area !== 'Lab\\Booking')) return undefined;
      denied = true;
      return failure(403, 'provider-access-denied');
    });
    await openProvider(page, url, 'azure-devops');
    await authenticate(page, 'azure-devops');
    await pick(page, 'Project', 'Lab');
    await expect(page.locator('.item-list')).toBeVisible();
    await pick(page, 'Area path', 'Lab\\Booking');
    const read = page.getByRole('button', { name: 'Read and open in Analyze' });
    if (refused === 'read') {
      await page.getByRole('checkbox', { name: 'Charge a booking' }).check();
      await read.click();
    }
    await expect(page.getByRole('alert')).toContainText('The token needs Work Items (Read) and Project and Team (Read)');
    await expect(page.getByText('Connected as fixture-viewer')).toBeVisible();
    await expect(source(page, 'azure-devops').locator('.source-badge')).toHaveText('Connected');
    await expect(page.getByRole('combobox', { name: 'Project', exact: true })).toHaveValue('Lab');
    await expect(page.getByRole('combobox', { name: 'Area path' })).toHaveValue('Lab\\Booking');
    if (refused === 'items') {
      await page.getByRole('button', { name: 'Load again' }).click();
      await page.getByRole('checkbox', { name: 'Charge a booking' }).check();
    }
    await expect(page.getByRole('checkbox', { name: 'Charge a booking' })).toBeChecked();
    await read.click();
    await expect(page.locator('.capture-workspace')).toBeVisible();
    expect(last('read')!.scope).toEqual({ project: 'Lab', area: 'Lab\\Booking', ids: ['5'] });
    expect(paths().filter(path => path === 'connect' || path === 'disconnect')).toEqual(['connect']);
  });
}

for (const [reason, status, message] of [
  ['scope-changed', 409, 'The provider project changed. Verify the scope and connect again.'],
  ['unsafe-provider-response', 502, 'The provider connection could not complete. Try again.'],
] as const) {
  test(`${reason} ends the connection and clears the choices`, async ({ page, workspace: { url } }) => {
    await lifecycle(page, 'azure-devops', ({ path }) => path === 'read' ? failure(status, reason) : undefined);
    await openProvider(page, url, 'azure-devops');
    await authenticate(page, 'azure-devops');
    await pick(page, 'Project', 'Lab');
    await page.getByRole('checkbox', { name: 'Hold a booking' }).check();
    await page.getByRole('button', { name: 'Read and open in Analyze' }).click();
    await expect(page.getByRole('alert')).toHaveText(message);
    await expect(token(page)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Authenticate' })).toBeFocused();
    await expect(page.getByText('Connected as fixture-viewer')).toHaveCount(0);
    await expect(source(page, 'azure-devops').locator('.source-badge')).toHaveCount(0);
    await authenticate(page, 'azure-devops');
    await expect(page.getByRole('combobox', { name: 'Project', exact: true })).toHaveValue('');
    await expect(page.locator('.item-picker')).toHaveCount(0);
  });
}

test('reaching the connection limit is explained and leaves the form ready', async ({ page, workspace: { url } }) => {
  await lifecycle(page, 'azure-devops', ({ path }, count) => path === 'connect' && count === 1 ? failure(429, 'connection-limit') : undefined);
  await openProvider(page, url, 'azure-devops');
  await input(page, 'tenant').fill('sandbox');
  await token(page).fill(secret);
  await token(page).press('Enter');
  await expect(page.getByRole('alert')).toHaveText('This Workbench has reached its connection limit. Disconnect another session or wait for it to expire.');
  await expect(input(page, 'tenant')).toHaveValue('sandbox');
  await expect(page.locator('.connect-credential [aria-invalid]')).toHaveCount(0);
  await token(page).fill(secret);
  await token(page).press('Enter');
  await expect(page.getByText('Connected as fixture-viewer')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

/** Connects to Azure for ten minutes and makes choices that differ from every default. */
async function chooseInAzure(page: Page, url: string) {
  await openProvider(page, url, 'azure-devops');
  await authenticate(page, 'azure-devops');
  await pick(page, 'Project', 'Lab');
  await expect(page.locator('.item-list')).toBeVisible();
  await pick(page, 'Area path', 'Lab\\Booking');
  await page.getByRole('checkbox', { name: 'Charge a booking' }).check();
}

test('the end of an Azure session is announced, and reconnecting restores the lists and the selection', async ({ page, workspace: { url } }) => {
  await page.clock.install();
  // The page clock runs ahead of this process, so the second session is given a later end.
  const { paths, last } = await lifecycle(page, 'azure-devops', ({ path }, count) =>
    path === 'connect' ? connected('azure-devops', count * 10 * 60_000) : undefined);
  await chooseInAzure(page, url);
  const status = page.locator('.connect-status');
  await expect(status).toHaveText('');
  await expect(page.locator('.connect-summary p')).toHaveText(/ · Session expires in (9:\d{2}|10:00)$/);
  await page.clock.runFor(7 * 60_000);
  await expect(status).toHaveText('');
  await page.clock.runFor(70_000);
  await expect(status).toHaveText('The session ends in less than two minutes. Your choices are kept.');
  await expect(page.getByText('Connected as fixture-viewer')).toBeVisible();

  await page.clock.runFor(2 * 60_000);
  await expect(page.getByRole('alert')).toHaveText('The session ended. Connect again to continue; your choices are kept.');
  await expect(status).toHaveText('');
  await expect(page.getByRole('heading', { name: 'Authenticate' })).toBeFocused();
  await expect(input(page, 'tenant')).toHaveValue('sandbox');
  await expect(page.locator('.item-picker')).toHaveCount(0);

  await authenticate(page, 'azure-devops');
  await expect(page.getByRole('combobox', { name: 'Project', exact: true })).toHaveValue('Lab');
  await expect(page.getByRole('combobox', { name: 'Area path' })).toHaveValue('Lab\\Booking');
  await expect(page.getByRole('checkbox', { name: 'Charge a booking' })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Hold a booking' })).not.toBeChecked();
  expect(paths()).toEqual(['connect', 'discover:areas', 'discover:items', 'discover:items', 'disconnect', 'connect', 'discover:areas', 'discover:items']);
  expect(last('discover')).toEqual({ connectionId, kind: 'items', project: 'Lab', area: 'Lab\\Booking' });
  await page.getByRole('button', { name: 'Read and open in Analyze' }).click();
  await expect(page.locator('.capture-workspace')).toBeVisible();
  expect(last('read')!.scope).toEqual({ project: 'Lab', area: 'Lab\\Booking', ids: ['5'] });
});

test('a Jira session the server has ended keeps the project, criteria field and items', async ({ page, workspace: { url } }) => {
  const { last } = await lifecycle(page, 'jira-cloud', ({ path }, count) => path === 'read' && count === 1 ? failure(410, 'session-expired') : undefined);
  await openProvider(page, url, 'jira-cloud');
  await authenticate(page, 'jira-cloud');
  // Not the suggested field, so keeping it cannot be mistaken for choosing the default again.
  await pick(page, 'Acceptance criteria field (optional)', 'Notes');
  await page.getByRole('checkbox', { name: 'Charge a booking' }).check();
  const read = page.getByRole('button', { name: 'Read and open in Analyze' });
  await read.click();
  await expect(page.getByRole('alert')).toContainText('your choices are kept');
  await authenticate(page, 'jira-cloud');
  await expect(page.getByRole('combobox', { name: 'Project', exact: true })).toHaveValue('Laboratory · LAB');
  await expect(page.getByRole('combobox', { name: 'Acceptance criteria field' })).toHaveValue('Notes');
  await expect(page.getByRole('checkbox', { name: 'Charge a booking' })).toBeChecked();
  await read.click();
  await expect(page.locator('.capture-workspace')).toBeVisible();
  expect(last('read')!.scope).toEqual({ project: 'LAB', criteriaField: 'customfield_10001', ids: ['LAB-2'] });
});

test('disconnecting clears the choices', async ({ page, workspace: { url } }) => {
  await lifecycle(page, 'azure-devops');
  await chooseInAzure(page, url);
  await disconnect(page);
  await authenticate(page, 'azure-devops');
  await expect(page.getByRole('combobox', { name: 'Project', exact: true })).toHaveValue('');
  await pick(page, 'Project', 'Lab');
  await expect(page.locator('.item-count')).toHaveText('0 selected');
});

test('Refresh reads the scope of the capture, not what the assistant shows since', async ({ page, workspace: { url } }) => {
  const { calls } = await lifecycle(page, 'azure-devops');
  await chooseInAzure(page, url);
  await page.getByRole('button', { name: 'Read and open in Analyze' }).click();
  await captureCard(page).getByRole('button', { name: 'Change source…' }).click();
  await pick(page, 'Area path', 'Lab');
  await page.getByRole('checkbox', { name: 'Hold a booking' }).check();
  await backToAnalyze(page).click();
  await captureCard(page).getByRole('button', { name: 'Refresh', exact: true }).click();
  const scopes = () => calls.filter(({ path }) => path === 'read').map(({ body }) => body.scope);
  const captured = { project: 'Lab', area: 'Lab\\Booking', ids: ['5'] };
  await expect.poll(scopes).toEqual([captured, captured]);
  await expect(page.locator('.capture-workspace h1')).toBeFocused();
});

for (const provider of ['azure-devops', 'jira-cloud'] as const) {
  test(`${provider} is completed in Spanish from the credential to the capture`, async ({ page, workspace: { url } }) => {
    const azure = provider === 'azure-devops';
    const w = words.es;
    const external = await refuseExternal(page, url);
    const { last, snapshot } = await lifecycle(page, provider, ({ path }, count) =>
      path === 'connect' && count === 1 ? failure(422, 'scope-unverified', 'tenant') : undefined, 'es');
    await openProvider(page, url, provider, 'es');
    await expect(input(page, 'tenant')).toHaveAccessibleName(azure ? w.organization : w.site);
    await expect(token(page)).toHaveAccessibleName(w.token);
    const kind = page.getByRole('combobox', { name: w.kind, exact: true });
    await expect(kind.locator('option')).toHaveText(azure ? ['Token de acceso personal de Azure', 'Token de acceso de Microsoft Entra']
      : ['Token con ámbitos (recomendado)', 'Token sin ámbitos']);
    await expect(page.locator('.token-help')).toHaveAccessibleName('¿Necesitas un token?');
    await input(page, 'tenant').fill('sandbox');
    if (!azure) {
      await expect(input(page, 'email')).toHaveAccessibleName(w.email);
      await input(page, 'email').fill('reader@example.invalid');
    }
    await token(page).fill(secret);
    await page.getByRole('button', { name: w.connect, exact: true }).click();
    await expect(page.locator('.field-error')).toHaveText('No hay organización ni sitio con este nombre. Usa el nombre o pega su URL.');

    await authenticate(page, provider, 'es');
    expect(last('connect')).toMatchObject({ provider, language: 'es', tenant: 'sandbox', auth: azure ? 'pat' : 'scoped' });
    await expect(page.locator('.connect-summary p')).toHaveText(/ · La sesión caduca en \d{1,2}:\d{2}$/);
    if (azure) {
      await pick(page, w.project, 'Lab');
      await expect(page.locator('.item-list')).toBeVisible();
      await pick(page, w.area, 'Lab\\Booking');
    } else {
      await expect(page.getByRole('combobox', { name: w.project, exact: true })).toHaveValue('Laboratory · LAB');
      await expect(page.getByRole('combobox', { name: w.criteria })).toHaveValue(/sugerido$/);
    }
    const picker = page.locator('.item-picker');
    await expect(picker.locator('.type-list li')).toContainText((azure ? 'Feature' : 'Epic') + ' · 1');
    await expect(picker.getByRole('heading', { name: 'Otros tipos' })).toHaveCount(1);
    await picker.getByRole('checkbox', { name: 'Hold a booking' }).check();
    await expect(picker.getByRole('status')).toHaveText('1 seleccionado');
    await picker.getByRole('button', { name: 'Seleccionar los mostrados' }).click();
    await expect(picker.getByRole('status')).toHaveText('2 seleccionados');
    await expect(page.locator('.connect-review dt')).toHaveText(['Cuenta', 'Ámbito', 'Elementos']);
    await noOverflow(page);
    await page.getByRole('button', { name: w.read }).click();

    await expect(page.locator('.capture-workspace h1')).toHaveText(/^(Evidencia de la captura|Elementos)$/);
    await expect(page.locator('.capture-workspace h1')).toBeFocused();
    expect(last('read')).toEqual({ connectionId, scope: azure ? { project: 'Lab', area: 'Lab\\Booking', ids: ['4', '5'] }
      : { project: 'LAB', criteriaField: 'customfield_12345', ids: ['LAB-1', 'LAB-2'] } });
    const card = captureCard(page);
    await expect(card).toHaveAccessibleName('Fuente activa');
    await expect(card.locator('.source-status')).toHaveText('Solo lectura');
    await expect(card.getByRole('listitem')).toHaveText([(azure ? 'Lab ' : 'Laboratory example › ') + 'booking-and-billing',
      /^[25] (?:elementos|de 2) · \S+ \S+$/, /^fixture-viewer · quedan \d{1,2}:\d{2}$/]);
    await expect(card.getByRole('button')).toHaveText(['', 'Cambiar', 'Actualizar', 'Retomar la revisión anterior']);
    await captured(page).filter({ hasText: 'Requisito' }).first().click();
    await expect(page.locator('.capture-fields').first()).toContainText('Criterios de aceptación');
    await noOverflow(page);

    await showList(page);
    await card.getByRole('button', { name: 'Cambiar fuente…' }).click();
    await page.getByRole('button', { name: 'Desconectar', exact: true }).click();
    await expect(token(page)).toBeVisible();
    await backToAnalyze(page, 'es').click();
    await expect(card.getByRole('listitem').nth(2)).toHaveText('Sesión terminada');
    await expect(card.getByRole('button', { name: 'Reconectar', exact: true })).toBeVisible();
    expect(external).toEqual([]);
  });
}

test('the source card describes the local repository and reloads it', async ({ page, workspace: { root, url } }) => {
  const folder = join(root, 'specs', 'booking');
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, 'spec.md'), 'FR-001: The system MUST hold a booking.\n');
  await page.goto(url);
  const card = page.locator('.source-card');
  await expect(card).toHaveAccessibleName('Active source');
  await expect(card.locator('header strong')).toHaveText('Local repository');
  await expect(card.locator('.source-status')).toHaveText('On disk');
  await expect(card.getByRole('listitem')).toHaveText([basename(root), '1 document', /^Read at \d{1,2}:\d{2}/]);
  await writeFile(join(folder, 'plan.md'), '# Plan\n');
  await card.getByRole('button', { name: 'Refresh local workspace', exact: true }).click();
  await expect(card.getByRole('listitem').nth(1)).toHaveText('2 documents');
  await noOverflow(page);
});

test('the explanation of a capture stays on the line of its count, whatever the width', async ({ page, workspace: { url } }) => {
  await lifecycle(page, 'github-projects');
  await openProvider(page, url, 'github-projects');
  await readGitHub(page);
  const fact = captureCard(page).getByRole('listitem').nth(1);
  // From a card where the text wraps to one where all of it fits.
  for (const width of ['150px', '190px', '214px', '218px', '222px', '280px']) {
    await captureCard(page).evaluate((card, size) => { (card as HTMLElement).style.inlineSize = size; }, width);
    const [first, control, inside] = await fact.evaluate(item => {
      const line = document.createRange();
      line.selectNodeContents(item.querySelector('.with-hint > span')!);
      const text = line.getClientRects()[0], trigger = item.querySelector('.hint-trigger')!.getBoundingClientRect();
      return [text.top + text.height / 2, trigger.top + trigger.height / 2,
        trigger.right <= item.closest('.source-card')!.getBoundingClientRect().right] as const;
    });
    expect(Math.abs(first - control), width).toBeLessThanOrEqual(2);
    expect(inside, width).toBe(true);
  }
  // On one line, the control does not make the fact taller than its text.
  expect((await fact.boundingBox())!.height).toBeLessThanOrEqual(18);
});

test('in a live session, a type that was not read is completed by choosing how to read it', async ({ page, workspace: { url } }) => {
  const { snapshot, spec } = booking('github-projects', { more: { unread: [{ reason: 'type-not-mapped', type: { name: 'Risk' }, itemIds: ['PVTI_a99'], count: 1 }] } });
  snapshot.items[0].links = { coverage: 'observed', entries: [...snapshot.items[0].links!.entries, { kind: 'child', name: 'child', target: 'PVTI_a99' }] };
  await lifecycle(page, 'github-projects', ({ path }) => path === 'read' ? { json: { connectionId, paginationLimited: false, snapshot } } : undefined);
  await openProvider(page, url, 'github-projects');
  await readGitHub(page);
  await page.getByRole('tab', { name: 'Assessment' }).click();
  await page.getByLabel('Feature', { exact: true }).selectOption(spec);
  await page.getByRole('button', { name: 'Assess', exact: true }).click();
  await expect(page.locator('.assess-gaps').first()).toContainText('Choose how to read this type, and read the items again.');
});

test('the source card of a capture shows scope, coverage and session, and refreshes without another connection', async ({ page, workspace: { url } }) => {
  await page.clock.install();
  const { paths, snapshot } = await lifecycle(page, 'github-projects', ({ path }, count) => {
    if (path === 'connect') return connected('github-projects', 60_000);
    if (path === 'read' && count === 2) return { json: { connectionId, paginationLimited: false,
      snapshot: { ...snapshot, revision: { ...snapshot.revision, value: 'fixture-3' } } } };
    if (path === 'read' && count === 3) return failure(429, 'provider-rate-limited');
    return undefined;
  });
  await openProvider(page, url, 'github-projects');
  await readGitHub(page);
  const card = captureCard(page);
  await expect(card.locator('header strong')).toHaveText('GitHub Projects');
  // The header names the project that was read, and its tooltip says the same.
  await expect(page.locator('.workspace-name strong')).toHaveText('Booking');
  await expect(page.locator('.workspace-name')).toHaveAttribute('title', 'Booking');
  await expect(card.locator('.source-status')).toHaveText('Read-only');
  await expect(card.getByRole('listitem')).toHaveText(['Booking booking-and-billing', /^5 items · (?:Content read|Incomplete read)$/, /^fixture-viewer · [01]:\d{2} left$/]);
  const session = card.getByRole('listitem').nth(2);
  const before = await session.textContent();
  await page.clock.runFor(5_000);
  await expect(session).not.toHaveText(before!);

  await card.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect.poll(paths).toEqual(['connect', 'read', 'read']);
  await expect(page.locator('.capture-workspace h1')).toBeFocused();
  await showSummary(page);
  await expectRevision(page, 'fixture-3');
  await showList(page);

  // A refresh that fails out of view brings the assistant forward with the reason.
  await card.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(page.locator('.sources-page')).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('reached its request limit');
  await expect(page.getByText('Connected as fixture-viewer')).toBeVisible();
  await backToAnalyze(page).click();

  // Once the session ends the evidence stays open, and the card offers to connect again.
  await page.clock.runFor(61_000);
  await expect(session).toHaveText('Session ended');
  await showSummary(page);
  await expectRevision(page, 'fixture-3');
  await showList(page);
  await card.getByRole('button', { name: 'Reconnect', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('The session ended.');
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
  await captured(page).first().click();
  await expect(page.locator('.capture-item > .fine').first()).toHaveText('#42 · Requirement');
  const criteria = page.locator('.capture-fields li').filter({ hasText: 'Acceptance criteria' });
  await expect(criteria.locator('code')).toHaveCount(0);
  await criteria.getByRole('button', { name: 'Acceptance criteria', exact: true }).click();
  await expect(criteria.locator('.hint-card code')).toHaveText('Microsoft.VSTS.Common.AcceptanceCriteria');
  await page.keyboard.press('Escape');
  await expect(criteria.locator('blockquote')).toHaveText(
    'FR-001: The system MUST hold a booking for 60 minutes.\nThe system MUST NOT charge an expired booking.', { useInnerText: true });
  // The markup captured from the provider stays available, unchanged.
  await expect(page.locator('.capture-raw pre')).toContainText('<li>FR-001');
  await noOverflow(page);
});

test('the source card describes an imported folder and imports it again', async ({ page, workspace: { url } }, info) => {
  const folder = info.outputPath('booking-project');
  await mkdir(join(folder, 'specs', 'booking'), { recursive: true });
  await writeFile(join(folder, 'specs', 'booking', 'spec.md'), 'FR-001: The system MUST hold a booking.\n');
  await page.goto(url);
  const card = localCard(page);
  await expect(card.locator('header strong')).toHaveText('Local repository');
  await page.locator('input[webkitdirectory]').setInputFiles(folder);
  await expect(card.locator('header strong')).toHaveText('Import project folder');
  await expect(card.locator('.source-status')).toHaveText('In memory');
  await expect(card.getByRole('listitem')).toHaveText([basename(folder), '1 document', 'Nothing is uploaded']);
  await noOverflow(page);
  await writeFile(join(folder, 'specs', 'booking', 'plan.md'), '# Plan\n');
  const chooser = page.waitForEvent('filechooser');
  await card.getByRole('button', { name: 'Import again', exact: true }).click();
  await (await chooser).setFiles(folder);
  await expect(card.getByRole('listitem').nth(1)).toHaveText(/^2 documents/);
});

test('the source card describes imported files and imports others', async ({ page, workspace: { url } }) => {
  const file = (name: string) => ({ name, mimeType: 'text/markdown', buffer: Buffer.from('FR-001: The system MUST hold a booking.\n') });
  await page.goto(url);
  const card = localCard(page);
  await expect(card.locator('header strong')).toHaveText('Local repository');
  await page.locator('input[type=file][accept=".md"]').setInputFiles(file('spec.md'));
  await expect(card.locator('header strong')).toHaveText('Import files');
  await expect(card.locator('.source-status')).toHaveText('In memory');
  await expect(card.getByRole('listitem')).toHaveText(['1 document', 'Nothing is uploaded']);
  await noOverflow(page);
  const chooser = page.waitForEvent('filechooser');
  await card.getByRole('button', { name: 'Import again', exact: true }).click();
  expect((await chooser).isMultiple()).toBe(true);
  await (await chooser).setFiles([file('spec.md'), file('plan.md')]);
  await expect(card.getByRole('listitem').first()).toHaveText(/^2 documents/);
});

test('the source card describes a pasted draft as not saved', async ({ page, workspace: { url } }) => {
  await openProvider(page, url, 'github-projects');
  await source(page, 'draft').click();
  await page.getByLabel('Paste the text you want to review').fill('FR-001: The system MUST hold a booking.\nFR-002: The system MUST release it.');
  await page.getByRole('button', { name: 'Analyze text', exact: true }).click();
  const card = localCard(page);
  await expect(card.locator('header strong')).toHaveText('Review draft');
  await expect(card.locator('.source-status')).toHaveText('Not saved');
  await expect(card.getByRole('listitem')).toHaveText(['spec.md · 2 lines', 'Not a file yet']);
  await expect(card.getByRole('button')).toHaveText(['Change']);
  await noOverflow(page);
});

test('the source card describes a GitHub repository and refreshes it', async ({ page, workspace: { url } }) => {
  const calls: string[] = [];
  const artifact = (path: string) => ({ path, content: 'FR-001: The system MUST hold a booking.\n', role: 'spec', framework: 'Spec Kit' });
  await page.route('**/api/github', route => {
    calls.push(route.request().postDataJSON().source);
    return route.fulfill({ json: { name: 'fixture', artifacts: ['spec.md', 'plan.md'].slice(0, calls.length).map(name => artifact('specs/booking/' + name)) } });
  });
  await openProvider(page, url, 'github-projects');
  await source(page, 'public-github').click();
  const repository = page.getByRole('textbox', { name: 'Public GitHub repository or folder' });
  await repository.fill('fixture-owner/fixture-repo');
  await repository.press('Enter');
  const card = localCard(page);
  await expect(card).toBeVisible();
  await expect(card.locator('header strong')).toHaveText('GitHub repository');
  await expect(card.locator('.source-status')).toHaveText('No token');
  await expect(card.getByRole('listitem')).toHaveText(['fixture-owner/fixture-repo', '1 document']);
  await noOverflow(page);
  await card.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(card.getByRole('listitem').nth(1)).toHaveText('2 documents');
  expect(calls).toEqual(['fixture-owner/fixture-repo', 'fixture-owner/fixture-repo']);
});

for (const language of ['en', 'es'] as const) {
  test(`${language} Sources has one unseen title, names the GitHub source and returns through the navigation`, async ({ page, workspace: { url } }) => {
    const name = language === 'es' ? 'Repositorio de GitHub' : 'GitHub repository';
    await openProvider(page, url, 'github-projects', language);
    const titles = page.getByRole('heading', { level: 1 });
    await expect(titles).toHaveText([words[language].sources]);
    const box = await titles.boundingBox();
    expect(box!.width * box!.height, 'the title is for assistive technology only').toBeLessThanOrEqual(1);
    await expect(page.locator('.sources-page').getByRole('button', { name: /Back to Analyze|Volver a Analizar/ })).toHaveCount(0);

    await expect(source(page, 'public-github')).toContainText(name);
    await expect(page.locator('.sources-page')).not.toContainText(/Public GitHub repository(?! or folder)|Repositorio público de GitHub(?! o carpeta)/);
    await source(page, 'public-github').click();
    await expect(page.locator('.sources-detail').getByRole('heading', { level: 2 })).toHaveText(name);
    await noOverflow(page);

    await backToAnalyze(page, language).click();
    await expect(page.locator('.sources-page')).toBeHidden();
    await expect(localCard(page)).toBeVisible();
  });
}

test('the source card marks an example as a demo and offers another', async ({ page, workspace: { url } }) => {
  await openProvider(page, url, 'github-projects');
  await source(page, 'examples').click();
  await page.getByRole('button', { name: 'Ambiguous draft', exact: true }).click();
  const card = localCard(page);
  await expect(card.locator('header strong')).toHaveText('Explore samples');
  await expect(card.locator('.source-status')).toHaveText('Demo');
  await expect(card.getByRole('listitem')).toHaveText(['Booking · first draft', 'Not your project']);
  await noOverflow(page);
  await card.getByRole('button', { name: 'Another example', exact: true }).click();
  await expect(page.locator('.sources-page')).toBeVisible();
  await expect(source(page, 'examples')).toHaveAttribute('aria-current', 'true');
  await page.getByRole('button', { name: 'Spec + plan + tasks', exact: true }).click();
  await expect(card.getByRole('listitem').first()).toHaveText('Booking · document set');
});

test('the source card names an example in Spanish', async ({ page, workspace: { url } }) => {
  await openProvider(page, url, 'github-projects', 'es');
  await source(page, 'examples').click();
  await page.getByRole('button', { name: 'Spec + plan + tareas', exact: true }).click();
  await expect(localCard(page).getByRole('listitem')).toHaveText(['Reservas · conjunto de documentos', 'No es tu proyecto']);
});

test('the source card of an imported snapshot is offline, dated and can be cleared', async ({ page, workspace: { url } }) => {
  const { paths } = await lifecycle(page, 'jira-cloud');
  await openProvider(page, url, 'jira-cloud');
  await source(page, 'snapshot').click();
  await page.locator('.lifecycle-snapshot input[type=file]').setInputFiles('fixtures/lifecycle/jira-cloud-en.json');
  const card = captureCard(page);
  await expect(card.locator('header strong')).toHaveText('Imported snapshot');
  await expect(card.locator('.source-status')).toHaveText('Offline');
  // The day depends on the time zone of the machine.
  await expect(card.getByRole('listitem')).toHaveText(['Jira Cloud · example › booking-and-billing', /^Captured Dec 1[678], 2026(,| at) \d{1,2}:\d{2}/, /^5 items · (?:Content read|Incomplete read)$/]);
  await expect(card.getByRole('button')).toHaveText(['', 'Change', 'Clear snapshot']);
  await noOverflow(page);
  await card.getByRole('button', { name: 'Clear snapshot', exact: true }).click();
  await expect(page.locator('.capture-workspace')).toHaveCount(0);
  await expect(localCard(page).locator('header strong')).toHaveText('Local repository');
  expect(paths()).toEqual([]);
});

test('the GitHub flow is completed with the keyboard only', async ({ page, browserName, workspace: { url } }) => {
  const { paths, last } = await lifecycle(page, 'github-projects');
  await page.goto(url);
  await expect(page.locator('.source-panel').getByRole('button', { name: 'Refresh local workspace', exact: true })).toBeEnabled();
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
const states: Record<string, { provider: Provider; answer?: Answer; reach: (page: Page, language: Language) => Promise<unknown> }> = {
  'GitHub credential step': { provider: 'github-projects', reach: (page, language) => expect(token(page)).toBeVisible() },
  'Azure credential step without an organization': { provider: 'azure-devops', reach: (page, language) => expect(token(page)).toBeVisible() },
  'Azure credential step with the Entra command': { provider: 'azure-devops', reach: async (page, language) => {
    await page.getByRole('combobox', { name: words[language].kind }).selectOption('entra');
    await expect(page.locator('.token-help code')).toBeVisible();
  } },
  'Jira credential step': { provider: 'jira-cloud', reach: (page, language) => expect(token(page)).toBeVisible() },
  'credential step with a refused field': { provider: 'azure-devops', answer: ({ path }) => path === 'connect' ? failure(422, 'scope-unverified', 'tenant') : undefined,
    reach: async (page, language) => {
      await input(page, 'tenant').fill('sandbox');
      await token(page).fill(secret);
      await token(page).press('Enter');
      await expect(page.locator('.field-error')).toBeVisible();
    } },
  'credential step after a denied credential': { provider: 'github-projects', answer: ({ path }) => path === 'connect' ? failure(403, 'provider-access-denied') : undefined,
    reach: async (page, language) => {
      await token(page).fill(secret);
      await token(page).press('Enter');
      await expect(page.getByRole('alert')).toBeVisible();
    } },
  'scope step with the project list open': { provider: 'github-projects', reach: async (page, language) => {
    await authenticate(page, 'github-projects', language);
    await page.getByRole('combobox', { name: words[language].githubProject }).click();
    await expect(page.getByRole('listbox')).toBeVisible();
  } },
  'scope step without a criteria field': { provider: 'jira-cloud', answer: ({ body }) => body.kind === 'fields' ? { json: list([]) } : undefined,
    reach: async (page, language) => {
      await authenticate(page, 'jira-cloud', language);
      await expect(page.locator('.item-list')).toBeVisible();
    } },
  'item step': { provider: 'jira-cloud', answer: ({ body }) => body.kind === 'items' ? { json: list(items['jira-cloud'], true) } : undefined,
    reach: async (page, language) => {
      await authenticate(page, 'jira-cloud', language);
      await expect(page.locator('.item-list')).toBeVisible();
      await page.getByText(words[language].manual).click();
      await expect(page.getByRole('textbox', { name: words[language].ids })).toBeVisible();
    } },
  'read step': { provider: 'azure-devops', reach: async (page, language) => {
    await authenticate(page, 'azure-devops', language);
    await pick(page, words[language].project, 'Lab');
    await page.getByRole('checkbox', { name: 'Hold a booking' }).check();
    await expect(page.getByRole('button', { name: words[language].read })).toBeVisible();
  } },
  'capture summary': { provider: 'github-projects', answer: async ({ path }) => path === 'read'
    ? { json: { connectionId, snapshot: await snapshotOf('github-projects'), paginationLimited: true, fieldLimited: true, sizeLimit: { kept: 5, total: 1086 } } } : undefined,
    reach: async (page, language) => {
      await readGitHub(page, language);
      await showSummary(page);
      await page.locator('.capture-raw summary').click();
    } },
  'captured item': { provider: 'github-projects', reach: async (page, language) => {
    await readGitHub(page, language);
    await captured(page).first().click();
    await expect(page.locator('.capture-fields').first()).toBeVisible();
  } },
  'capture list with a filter': { provider: 'github-projects', answer: ({ path }) => path === 'read'
    ? { json: { connectionId, snapshot: manyCards(30), paginationLimited: false } } : undefined,
    reach: async (page, language) => {
      await readGitHub(page, language);
      await page.locator('.capture-search').fill('requirement');
      await page.locator('.capture-filters button').first().click();
      await expect(captured(page)).toHaveCount(1);
    } },
  'imported snapshot': { provider: 'jira-cloud', reach: async page => {
    await source(page, 'snapshot').click();
    await page.locator('.lifecycle-snapshot input[type=file]').setInputFiles('fixtures/lifecycle/jira-cloud-es.json');
    await expect(captureCard(page)).toBeVisible();
  } },
};

for (const language of ['en', 'es'] as const) {
  for (const [name, { provider, answer, reach }] of Object.entries(states)) {
    test(`${language} ${name} has no detectable accessibility violations or overflow`, async ({ page, browserName, workspace: { url } }, info) => {
      test.skip(info.project.name.endsWith('-768'), 'scanned at 375 and 1280 px');
      const scan = async (view: Page) => {
        await lifecycle(view, provider, answer, language);
        await openProvider(view, url, provider, language);
        await reach(view, language);
        const { violations } = await new AxeBuilder({ page: view }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
        await noOverflow(view);
        return violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(node => node.target.join(' ') + ': ' + node.failureSummary) }));
      };
      // With many labelled fields the page process of Firefox 1572 dies (signal 11) in about one scan of forty, and in CI twice
      // in a row once. Only that is tried again, twice at most and on a new page: a violation or any other error fails at once.
      const retry = (crashes: number) => async (error: Error): Promise<Awaited<ReturnType<typeof scan>>> => {
        if (crashes > 2 || browserName !== 'firefox' || !/(Page|Target) crashed/.test(error.message)) throw error;
        info.annotations.push({ type: 'firefox-crash', description: name });
        return scan(await page.context().newPage()).catch(retry(crashes + 1));
      };
      const found = await scan(page).catch(retry(1));
      expect(found).toEqual([]);
    });
  }
}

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

test('disconnecting moves focus to the credential step', async ({ page, workspace: { url } }) => {
  await lifecycle(page, 'github-projects');
  await openProvider(page, url, 'github-projects');
  await authenticate(page, 'github-projects');
  await page.getByRole('button', { name: 'Disconnect', exact: true }).press('Enter');
  await expect(token(page)).toBeVisible();
  await expect(page.locator('.provider-connection .connect-step').first().locator(':focus')).toHaveCount(1);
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

/** Focus is somewhere in the assistant, not dropped on the page body. */
const keepsFocus = (page: Page) => expect.poll(() => page.evaluate(() =>
  document.activeElement?.closest('.provider-connection') ? 'assistant' : document.activeElement?.tagName)).toBe('assistant');

// The pressed button is removed while loading, so focus moves to the step it belonged to.
test('loading a list again keeps keyboard focus in the assistant', async ({ page, workspace: { url } }) => {
  let failed = false;
  await lifecycle(page, 'azure-devops', ({ body }) => {
    if (body.kind !== 'items' || failed) return undefined;
    failed = true;
    return failure(502, 'provider-unavailable');
  });
  await openProvider(page, url, 'azure-devops');
  await authenticate(page, 'azure-devops');
  await pick(page, 'Project', 'Lab');
  await page.getByRole('button', { name: 'Load again' }).press('Enter');
  await expect(page.locator('.item-list')).toBeVisible();
  await keepsFocus(page);
});

// The pressed button is disabled while reading, so focus returns to the assistant when the answer arrives.
test('a refused read keeps keyboard focus in the assistant', async ({ page, workspace: { url } }) => {
  await lifecycle(page, 'github-projects', ({ path }) => path === 'read' ? failure(403, 'provider-access-denied') : undefined);
  await openProvider(page, url, 'github-projects');
  await authenticate(page, 'github-projects');
  await pick(page, 'Personal Project', 'Booking · #7');
  await page.getByRole('button', { name: 'Read and open in Analyze' }).press('Enter');
  await expect(page.getByRole('alert')).toBeVisible();
  await keepsFocus(page);
});

// The form is removed once connected, so focus moves to the scope step even if its first list cannot be loaded.
test('connecting keeps keyboard focus in the assistant when the first list fails', async ({ page, workspace: { url } }) => {
  await lifecycle(page, 'jira-cloud', ({ body }) => body.kind === 'fields' ? failure(502, 'provider-unavailable') : undefined);
  await openProvider(page, url, 'jira-cloud');
  await authenticate(page, 'jira-cloud');
  await expect(page.getByRole('alert')).toBeVisible();
  await keepsFocus(page);
});

for (const [provider, reason, en, es] of [
  ['jira-cloud', 'credential-rejected', 'check the site, the account email', 'comprueba el sitio, el correo'],
  ['azure-devops', 'credential-rejected', 'has the minimum permissions', 'tiene los permisos mínimos'],
  ['github-projects', 'credential-rejected', 'The provider rejected the token.', 'El proveedor rechazó el token.'],
  ['jira-cloud', 'provider-access-denied', 'The provider denied access.', 'El proveedor denegó el acceso.'],
  ['github-projects', 'read-project-missing', 'does not have the read:project permission', 'le falta el permiso read:project'],
  ['jira-cloud', 'account-unverified', 'the provider did not give the expected answer', 'el proveedor no dio la respuesta esperada'],
] as const) {
  test(`${provider} says why it did not connect after ${reason}`, async ({ page, workspace: { url } }) => {
    await lifecycle(page, provider, ({ path }) => path === 'connect' ? failure(403, reason) : undefined);
    for (const [language, message] of [['en', en], ['es', es]] as const) {
      await openProvider(page, url, provider, language);
      if (provider !== 'github-projects') await input(page, 'tenant').fill('sandbox');
      if (provider === 'jira-cloud') await input(page, 'email').fill('reader@example.invalid');
      await token(page).fill(secret);
      await token(page).press('Enter');
      await expect(page.getByRole('alert')).toContainText(message);
    }
  });
}

test('a Jira capture is named by its project key, and only the empty criteria are called empty', async ({ page, workspace: { url } }) => {
  const base = await snapshotOf('jira-cloud');
  const story = (number: number, criteria: object) => ({ id: '1000' + number, key: 'LAB-' + number, kind: 'requirement', coverage: 'observed', dependencies: [],
    fields: [{ id: 'title', coverage: 'observed', evidence: { format: 'text', original: 'Story ' + number, firstLine: 1, revision: { kind: 'provider', value: '1' } } }, criteria] });
  const snapshot = { ...base, scope: '10002', source: { ...base.source, projectId: '10002' }, coverage: 'complete', items: [
    story(1, { id: 'customfield_12345', coverage: 'observed', evidence: { format: 'text', original: 'Hold it.', firstLine: 1, revision: { kind: 'provider', value: '1' } } }),
    story(2, { id: 'customfield_12345', coverage: 'absent' })] };
  await lifecycle(page, 'jira-cloud', ({ path }) => path === 'read' ? { json: { connectionId, snapshot, paginationLimited: false } } : undefined);
  await openProvider(page, url, 'jira-cloud');
  await authenticate(page, 'jira-cloud');
  await page.getByRole('checkbox').first().check();
  await page.getByRole('button', { name: 'Read and open in Analyze' }).click();
  await expect(captureCard(page)).toContainText('› LAB');
  await expect(captureCard(page)).not.toContainText('10002');
  await showSummary(page);
  // The internal number waits in the card of the scope.
  expect(await page.locator('.provenance').innerText()).not.toContain('10002');
  await page.locator('.provenance').getByRole('button', { name: 'LAB', exact: true }).click();
  await expect(page.locator('.provenance .hint-card:popover-open code')).toHaveText('10002');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '1 without criteria' }).click();
  await captured(page).filter({ hasText: 'Story 2' }).click();
  await expect(page.locator('.capture-item').getByRole('button', { name: 'Acceptance criteria, Empty', exact: true })).toBeVisible();
  await expect(page.locator('.item-note')).toHaveCount(0);
});

// The message said that the choices are kept: a refused attempt in between does not clear them.
test('a refused reconnection still keeps the choices of the session that ended', async ({ page, workspace: { url } }) => {
  await lifecycle(page, 'azure-devops', ({ path }, count) => {
    if (path === 'read') return failure(410, 'session-expired');
    return path === 'connect' && count === 2 ? failure(403, 'provider-access-denied') : undefined;
  });
  await chooseInAzure(page, url);
  await page.getByRole('button', { name: 'Read and open in Analyze' }).click();
  await expect(page.getByRole('alert')).toContainText('your choices are kept');
  await token(page).fill(secret);
  await token(page).press('Enter');
  await expect(page.getByRole('alert')).toContainText('The provider denied access.');
  await authenticate(page, 'azure-devops');
  await expect(page.getByRole('combobox', { name: 'Project', exact: true })).toHaveValue('Lab');
  await expect(page.getByRole('checkbox', { name: 'Charge a booking' })).toBeChecked();
});

// The new connection may be of another account or organization, so it does not refresh a capture it did not read.
for (const visited of [false, true]) {
  test(`a capture is not refreshed through a later connection${visited ? ' made after visiting another source' : ''}`, async ({ page, workspace: { url } }) => {
    const { last, paths } = await lifecycle(page, 'azure-devops');
    await chooseInAzure(page, url);
    await page.getByRole('button', { name: 'Read and open in Analyze' }).click();
    const card = captureCard(page);
    const refresh = card.getByRole('button', { name: 'Refresh', exact: true });
    await expect(refresh).toBeVisible();
    await card.getByRole('button', { name: 'Change source…' }).click();
    if (visited) {
      await source(page, 'jira-cloud').click();
      await source(page, 'azure-devops').click();
    } else await disconnect(page);
    await authenticate(page, 'azure-devops');
    await backToAnalyze(page).click();
    await expect(card.getByRole('listitem').nth(2)).toHaveText('Session ended');
    await expect(refresh).toHaveCount(0);
    await card.getByRole('button', { name: 'Reconnect', exact: true }).click();
    await expect(page.getByText('Connected as fixture-viewer')).toBeVisible();
    expect(paths().filter(path => path === 'read')).toHaveLength(1);

    // What the new connection reads is its own, and can be refreshed.
    await pick(page, 'Project', 'Lab');
    await page.getByRole('checkbox', { name: 'Hold a booking' }).check();
    await page.getByRole('button', { name: 'Read and open in Analyze' }).click();
    await expect(card.getByRole('listitem').nth(2)).toHaveText(/^fixture-viewer · /);
    await refresh.click();
    await expect.poll(() => paths().filter(path => path === 'read')).toHaveLength(3);
    expect(last('read')!.scope).toEqual({ project: 'Lab', area: 'Lab', ids: ['4'] });
  });
}

const rejected = {
  en: 'The provider no longer accepts this credential. Connect again; your choices are kept.',
  es: 'El proveedor ya no acepta esta credencial. Vuelve a conectar; tus elecciones se conservan.',
};

for (const operation of ['items', 'read'] as const) {
  test(`a credential rejected by the ${operation} request ends the connection and keeps the choices`, async ({ page, workspace: { url } }) => {
    let answered = false;
    const { last, paths } = await lifecycle(page, 'azure-devops', ({ path, body }) => {
      if (answered || (operation === 'read' ? path !== 'read' : body.area !== 'Lab\\Booking')) return undefined;
      answered = true;
      return failure(403, 'credential-rejected');
    });
    await openProvider(page, url, 'azure-devops');
    await authenticate(page, 'azure-devops');
    await pick(page, 'Project', 'Lab');
    await expect(page.locator('.item-list')).toBeVisible();
    await pick(page, 'Area path', 'Lab\\Booking');
    const read = page.getByRole('button', { name: 'Read and open in Analyze' });
    if (operation === 'read') {
      await page.getByRole('checkbox', { name: 'Charge a booking' }).check();
      await read.click();
    }
    await expect(page.getByRole('alert')).toHaveText(rejected.en);
    await expect(page.getByText('Connected as fixture-viewer')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Authenticate' })).toBeFocused();
    await expect(source(page, 'azure-devops').locator('.source-badge')).toHaveCount(0);
    // Nothing can be read without a connection, whatever was chosen: the first step is the one to do.
    await expect(read).toHaveCount(0);
    await expect(page.locator('.provider-connection .connect-step')).toHaveClass(['connect-step current', ...Array(3).fill('connect-step todo')]);
    await expect.poll(() => paths().at(-1)).toBe('disconnect');

    await expect(input(page, 'tenant')).toHaveValue('sandbox');
    await authenticate(page, 'azure-devops');
    await expect(page.getByRole('combobox', { name: 'Project', exact: true })).toHaveValue('Lab');
    await expect(page.getByRole('combobox', { name: 'Area path' })).toHaveValue('Lab\\Booking');
    if (operation === 'items') await page.getByRole('checkbox', { name: 'Charge a booking' }).check();
    await expect(page.getByRole('checkbox', { name: 'Charge a booking' })).toBeChecked();
    await read.click();
    await expect(page.locator('.capture-workspace')).toBeVisible();
    expect(last('read')!.scope).toEqual({ project: 'Lab', area: 'Lab\\Booking', ids: ['5'] });
  });
}

for (const language of ['en', 'es'] as const) {
  test(`${language} a credential rejected by a refresh out of view is explained in Sources`, async ({ page, workspace: { url } }) => {
    const w = words[language];
    await lifecycle(page, 'github-projects', ({ path }, count) => path === 'read' && count === 2 ? failure(403, 'credential-rejected') : undefined, language);
    await openProvider(page, url, 'github-projects', language);
    await readGitHub(page, language);
    const card = captureCard(page);
    await card.getByRole('button', { name: language === 'es' ? 'Actualizar' : 'Refresh', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText(rejected[language]);
    await expect(token(page)).toBeVisible();
    await backToAnalyze(page, language).click();
    await expect(card.getByRole('listitem').nth(2)).toHaveText(language === 'es' ? 'Sesión terminada' : 'Session ended');
    await card.getByRole('button', { name: language === 'es' ? 'Reconectar' : 'Reconnect', exact: true }).click();
    await authenticate(page, 'github-projects', language);
    await expect(page.getByRole('combobox', { name: w.githubProject })).toHaveValue('Booking · #7');
  });
}

/** Ends the first session at its first read, so the next connection starts with the choices that were kept. */
const endedByRead: Answer = ({ path }, count) => path === 'read' && count === 1 ? failure(410, 'session-expired') : undefined;

test('a project that the new connection does not have is cleared with its area and selection', async ({ page, workspace: { url } }) => {
  const { last } = await lifecycle(page, 'azure-devops', (call, count) => call.path === 'connect' && count === 2
    ? connected('azure-devops', undefined, list([{ id: 'Other', name: 'Other' }, { id: 'Third', name: 'Third' }])) : endedByRead(call, count));
  await chooseInAzure(page, url);
  const read = page.getByRole('button', { name: 'Read and open in Analyze' });
  await read.click();
  await expect(page.getByRole('alert')).toContainText('The session ended.');
  await authenticate(page, 'azure-devops');
  const project = page.getByRole('combobox', { name: 'Project', exact: true });
  await expect(project).toHaveValue('');
  await expect(page.locator('.connect-status')).toHaveText('');
  await expect(page.getByRole('combobox', { name: 'Area path' })).toHaveCount(0);
  await expect(page.locator('.item-picker')).toHaveCount(0);
  await expect(read).toHaveCount(0);
  // The area and the items of the other project do not come back with the next one.
  await pick(page, 'Project', 'Other');
  await expect(page.getByRole('combobox', { name: 'Area path' })).toHaveValue('Lab');
  await expect(page.locator('.item-count')).toHaveText('0 selected');
  await expect(read).toHaveCount(0);
  expect(last('discover')).toEqual({ connectionId, kind: 'items', project: 'Other', area: 'Lab' });
});

test('choices are not carried to another organization, even with a project of the same name', async ({ page, workspace: { url } }) => {
  await lifecycle(page, 'azure-devops', endedByRead);
  await chooseInAzure(page, url);
  const read = page.getByRole('button', { name: 'Read and open in Analyze' });
  await read.click();
  await expect(page.getByRole('alert')).toContainText('The session ended.');
  await page.locator('input[name=tenant]').fill('another-organization');
  await token(page).fill(secret);
  await token(page).press('Enter');
  await expect(page.getByRole('combobox', { name: 'Project', exact: true })).toHaveValue('');
  await expect(read).toHaveCount(0);
  await pick(page, 'Project', 'Lab');
  await expect(page.locator('.item-count')).toHaveText('0 selected');
});

test('a GitHub Project that the new connection does not have cannot be read', async ({ page, workspace: { url } }) => {
  await lifecycle(page, 'github-projects', (call, count) => call.path === 'connect' && count === 2
    ? connected('github-projects', undefined, list([{ id: '8', name: 'Billing', detail: '#8' }, { id: '9', name: 'Support', detail: '#9' }])) : endedByRead(call, count));
  await openProvider(page, url, 'github-projects');
  await authenticate(page, 'github-projects');
  await pick(page, 'Personal Project', 'Booking · #7');
  const read = page.getByRole('button', { name: 'Read and open in Analyze' });
  await read.click();
  await expect(page.getByRole('alert')).toContainText('The session ended.');
  await authenticate(page, 'github-projects');
  await expect(page.getByRole('combobox', { name: 'Personal Project' })).toHaveValue('');
  await expect(read).toHaveCount(0);
});

test('an area that the project no longer has clears the selection', async ({ page, workspace: { url } }) => {
  let renamed = false;
  await lifecycle(page, 'azure-devops', (call, count) => {
    if (call.path === 'connect' && count === 2) renamed = true;
    return renamed && call.body.kind === 'areas' ? { json: list([{ id: 'Lab', name: 'Lab' }, { id: 'Lab\\Renamed', name: 'Lab\\Renamed' }]) }
      : endedByRead(call, count);
  });
  await chooseInAzure(page, url);
  const read = page.getByRole('button', { name: 'Read and open in Analyze' });
  await read.click();
  await expect(page.getByRole('alert')).toContainText('The session ended.');
  await authenticate(page, 'azure-devops');
  await expect(page.getByRole('combobox', { name: 'Project', exact: true })).toHaveValue('Lab');
  await expect(page.getByRole('combobox', { name: 'Area path' })).toHaveValue('Lab');
  await expect(page.locator('.item-count')).toHaveText('0 selected');
  await expect(page.getByRole('checkbox', { name: 'Charge a booking' })).not.toBeChecked();
  await expect(read).toHaveCount(0);
});

test('a project that the new Jira connection does not have cannot be read when the fields fail to load', async ({ page, workspace: { url } }) => {
  let connects = 0;
  await lifecycle(page, 'jira-cloud', (call, count) => {
    if (call.path === 'connect') connects = count;
    if (call.path === 'connect' && count === 2) return connected('jira-cloud', undefined, list([{ id: 'OPS', name: 'Operations' }, { id: 'WEB', name: 'Website' }]));
    if (connects === 2 && call.body.kind === 'fields') return failure(502, 'provider-unavailable');
    return endedByRead(call, count);
  });
  await openProvider(page, url, 'jira-cloud');
  await authenticate(page, 'jira-cloud');
  await page.getByRole('checkbox', { name: 'Charge a booking' }).check();
  const read = page.getByRole('button', { name: 'Read and open in Analyze' });
  await read.click();
  await expect(page.getByRole('alert')).toContainText('The session ended.');
  await authenticate(page, 'jira-cloud');
  await expect(page.getByRole('alert')).toContainText('Try again');
  await expect(read).toHaveCount(0);
});

test('another account with the same display name does not inherit the choices', async ({ page, workspace: { url } }) => {
  await lifecycle(page, 'github-projects', (call, count) => call.path === 'connect' && count === 2
    ? connected('github-projects', undefined, undefined, 'viewer-2') : endedByRead(call, count));
  await openProvider(page, url, 'github-projects');
  await authenticate(page, 'github-projects');
  await pick(page, 'Personal Project', 'Booking · #7');
  const read = page.getByRole('button', { name: 'Read and open in Analyze' });
  await read.click();
  await expect(page.getByRole('alert')).toContainText('The session ended.');
  await authenticate(page, 'github-projects');
  await expect(page.getByRole('combobox', { name: 'Personal Project' })).toHaveValue('');
  await expect(read).toHaveCount(0);
});

test('the criteria field chosen for one Jira site is not carried to another', async ({ page, workspace: { url } }) => {
  await lifecycle(page, 'jira-cloud', endedByRead);
  await openProvider(page, url, 'jira-cloud');
  await authenticate(page, 'jira-cloud');
  await pick(page, 'Acceptance criteria field (optional)', 'Notes');
  await page.getByRole('checkbox', { name: 'Charge a booking' }).check();
  await page.getByRole('button', { name: 'Read and open in Analyze' }).click();
  await expect(page.getByRole('alert')).toContainText('The session ended.');
  await page.locator('input[name=tenant]').fill('another-site');
  await token(page).fill(secret);
  await token(page).press('Enter');
  await expect(page.getByRole('combobox', { name: 'Acceptance criteria field' })).toHaveValue(/^Acceptance criteria · suggested/);
});

test('a capture view opened in the last two minutes announces it once', async ({ page, workspace: { url } }) => {
  await page.clock.install();
  await lifecycle(page, 'github-projects', ({ path }) => path === 'connect' ? connected('github-projects', 90_000) : undefined);
  await openProvider(page, url, 'github-projects');
  await readGitHub(page);
  const status = page.locator('.capture-workspace > p[role=status]').first();
  await page.clock.runFor(1500);
  await expect(status).toContainText('less than two minutes');
  await page.getByRole('button', { name: 'Build a spec', exact: true }).click();
  await page.getByRole('button', { name: 'Analyze', exact: true }).click();
  await page.clock.runFor(1500);
  // The same session is still open: silence comes from having said it already.
  await expect(captureCard(page).getByRole('listitem').nth(2)).toContainText('left');
  await expect(status).toHaveText('Snapshot loaded');
});

for (const tab of ['Build a spec', 'History', 'Connect agents', 'Analyze']) {
  test(`a connection and its choices outlive a visit to ${tab}`, async ({ page, workspace: { url } }) => {
    const { paths } = await lifecycle(page, 'azure-devops');
    await chooseInAzure(page, url);
    await page.getByRole('button', { name: tab, exact: true }).click();
    await expect(page.locator('.sources-page')).toBeHidden();
    // What a person cannot see, the header says: a credential is still in use.
    const badge = page.locator('.open-connection');
    await expect(badge).toHaveText('Azure Boards connected');
    await expect(badge).toBeInViewport({ ratio: 1 });
    // Nothing in the header is squeezed out by it, down to a phone.
    for (const width of [page.viewportSize()!.width, 1000, 600]) {
      await page.setViewportSize({ width, height: 800 });
      const boxes = await page.locator('.brand:visible, .workspace-name strong:visible, .topbar .connection:visible, .topbar .language:visible, .header-right a:visible')
        .evaluateAll(nodes => nodes.map(node => { const { left, right, top, bottom } = node.getBoundingClientRect(); return { left, right, top, bottom }; }));
      expect(boxes.length).toBeGreaterThanOrEqual(5);
      expect(boxes.every(box => box.right - box.left > 30 && box.right <= width)).toBe(true);
      expect(boxes.some((a, i) => boxes.some((b, j) => i < j && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)), JSON.stringify(boxes)).toBe(false);
      await noOverflow(page);
    }
    await expect(page.getByRole('button', { name: 'Sources', exact: true })).toHaveAccessibleDescription('Azure Boards connected');
    await page.getByRole('button', { name: 'Sources', exact: true }).click();
    await expect(page.getByRole('combobox', { name: 'Project', exact: true })).toHaveValue('Lab');
    await expect(page.getByRole('checkbox', { name: 'Charge a booking' })).toBeChecked();
    await expect(badge).toBeVisible();
    await noOverflow(page);
    expect(paths()).not.toContain('disconnect');
    await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
    await expect.poll(paths).toContain('disconnect');
    await page.getByRole('button', { name: tab, exact: true }).click();
    await expect(badge).toHaveCount(0);
    // Nothing is waiting there any more: Sources opens on the source in use.
    await page.getByRole('button', { name: 'Sources', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Local repository' })).toBeVisible();
  });
}

test('a provider that was left for another source is not waiting in Sources', async ({ page, workspace: { url } }) => {
  await lifecycle(page, 'azure-devops');
  await chooseInAzure(page, url);
  await source(page, 'github-projects').click();
  await source(page, 'azure-devops').click();
  await page.getByRole('button', { name: 'Analyze', exact: true }).click();
  await page.getByRole('button', { name: 'Sources', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Local repository' })).toBeVisible();
});

test('a token typed and not sent is not kept when Sources is left', async ({ page, workspace: { url } }) => {
  await lifecycle(page, 'github-projects', endedByRead);
  await openProvider(page, url, 'github-projects');
  await authenticate(page, 'github-projects');
  await pick(page, 'Personal Project', 'Booking · #7');
  await page.getByRole('button', { name: 'Read and open in Analyze' }).click();
  await expect(page.getByRole('alert')).toContainText('The session ended.');
  await token(page).fill(secret);
  await page.getByRole('button', { name: 'Build a spec', exact: true }).click();
  await expect(page.locator('input[name=token]')).toHaveValue('');
});

test('a session that ends while another tab is open keeps the choices and says so', async ({ page, workspace: { url } }) => {
  await page.clock.install();
  await lifecycle(page, 'azure-devops', ({ path }, count) => path === 'connect' && count === 1 ? connected('azure-devops', 5 * 60_000) : undefined);
  await chooseInAzure(page, url);
  await page.getByRole('button', { name: 'Build a spec', exact: true }).click();
  await page.clock.runFor(6 * 60_000);
  await expect(page.locator('.open-connection')).toHaveCount(0);
  await expect(page.locator('.app > p[role=status]')).toContainText('The session ended.');
  await page.getByRole('button', { name: 'Sources', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Azure Boards' })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('your choices are kept');
  // The assistant says it now, so the notice for the other tabs is taken back.
  const status = page.locator('.app > p[role=status]');
  await expect(status).not.toContainText('The session ended.');
  await authenticate(page, 'azure-devops');
  await expect(page.getByRole('combobox', { name: 'Project', exact: true })).toHaveValue('Lab');
  await expect(page.getByRole('checkbox', { name: 'Charge a booking' })).toBeChecked();
  // The next session that runs out is announced too.
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await page.clock.runFor(40 * 60_000);
  await expect(status).toContainText('The session ended.');
});


test('reloading the list brings the new items and keeps the selection, the filter and the focus', async ({ page, workspace: { url } }) => {
  let listed = items['jira-cloud'];
  const { paths } = await lifecycle(page, 'jira-cloud', ({ body }, count) => body.kind !== 'items' ? undefined
    : count === 4 ? failure(403, 'provider-access-denied') : { json: list(listed) });
  await openProvider(page, url, 'jira-cloud');
  await authenticate(page, 'jira-cloud');
  const rows = page.locator('.item-list li');
  const filter = page.getByRole('searchbox', { name: 'Filter items' });
  await filter.fill('booking');
  await expect(rows).toHaveCount(2);
  const before = await rows.count();
  const enabled = page.locator('.item-list input:enabled').first();
  await enabled.check();
  listed = [...listed, { id: 'LAB-99', name: 'Booking added meanwhile', detail: 'LAB-99 · Story · To Do' }];
  const reload = page.getByRole('button', { name: 'Reload list' });
  await reload.focus();
  await page.keyboard.press('Enter');
  await expect(rows).toHaveCount(before + 1);
  await expect(page.locator('.item-count')).toHaveText('1 selected');
  await expect(enabled).toBeChecked();
  await expect(filter).toHaveValue('booking');
  await expect(reload).toBeFocused();
  expect(paths().filter(path => path === 'discover:items')).toHaveLength(2);
  // A refusal says so and leaves the list as it was.
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toContainText('A token with scopes needs read:jira-work');
  await expect(rows).toHaveCount(before + 1);
});

test('a reload that was left behind does not take the focus of a later read', async ({ page, workspace: { url } }) => {
  const held = () => { let release!: () => void; const answer = new Promise<void>(resolve => { release = resolve; }); return { answer, release }; };
  const [listing, reading] = [held(), held()];
  let listings = 0;
  await lifecycle(page, 'jira-cloud', async ({ path, body }) => {
    if (body.kind === 'items' && ++listings === 2) await listing.answer;
    if (path !== 'read') return undefined;
    await reading.answer;
    return failure(403, 'provider-access-denied');
  });
  await openProvider(page, url, 'jira-cloud');
  await authenticate(page, 'jira-cloud');
  await page.getByRole('checkbox', { name: 'Hold a booking' }).check();
  await page.getByRole('button', { name: 'Reload list' }).click();
  await page.getByRole('button', { name: 'Build a spec', exact: true }).click();
  await page.getByRole('button', { name: 'Sources', exact: true }).click();
  await page.getByRole('button', { name: 'Read and open in Analyze' }).click();
  // WebKit takes the focus from a disabled button a moment later. An answer before that leaves it on the button.
  await page.waitForFunction(() => document.activeElement === document.body);
  reading.release();
  await expect(page.getByRole('alert')).toContainText('A token with scopes needs read:jira-work');
  await expect(page.getByRole('heading', { name: 'Choose the scope' })).toBeFocused();
  // The list that was held is answered before the page closes.
  const answered = page.waitForResponse(response => response.url().endsWith('/discover'));
  listing.release();
  await answered;
});

test('an empty list can be reloaded', async ({ page, workspace: { url } }) => {
  let asked = 0;
  await lifecycle(page, 'azure-devops', ({ body }) => body.kind === 'items' && !asked++ ? { json: list([]) } : undefined);
  await openProvider(page, url, 'azure-devops');
  await authenticate(page, 'azure-devops');
  await pick(page, 'Project', 'Lab');
  await expect(page.getByText('No items in this scope.')).toBeVisible();
  await page.getByRole('button', { name: 'Reload list' }).click();
  await expect(page.locator('.item-list')).toBeVisible();
});

test('a card without access lines up with its title and names the missing permission', async ({ page, workspace: { url } }) => {
  await lifecycle(page, 'github-projects', ({ path }) => path === 'read' ? { json: { connectionId, snapshot: manyCards(50), paginationLimited: false, withoutRepo: true } } : undefined);
  await openProvider(page, url, 'github-projects');
  await readGitHub(page);
  await showSummary(page);
  await expect(page.locator('.reading-gaps').first()).toContainText('1 card without access (token without repo)');
  await showList(page);
  const row = page.locator('.capture-list li').filter({ hasText: 'Card without access' });
  const left = (selector: string) => row.locator(selector).evaluate(node => node.getBoundingClientRect().left);
  expect(Math.abs(await left('em') - await left('strong'))).toBeLessThan(1);
});

test('items can be read by ID when their list does not load', async ({ page, workspace: { url } }) => {
  const { last } = await lifecycle(page, 'azure-devops', ({ body }) => body.kind === 'items' ? failure(403, 'provider-access-denied') : undefined);
  await openProvider(page, url, 'azure-devops');
  await authenticate(page, 'azure-devops');
  await pick(page, 'Project', 'Lab');
  await expect(page.getByRole('button', { name: 'Load again' })).toBeVisible();
  await page.getByText('Add IDs manually').click();
  await page.getByLabel('Item IDs, separated by commas').fill('90, 91');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.locator('.connect-step').getByText('2 selected: 90, 91')).toBeVisible();
  await page.getByRole('button', { name: 'Read and open in Analyze' }).click();
  await expect(page.locator('.capture-workspace')).toBeVisible();
  expect(last('read')!.scope).toEqual({ project: 'Lab', area: 'Lab', ids: ['90', '91'] });
});

test('the capture view announces that its session is about to end', async ({ page, workspace: { url } }) => {
  await page.clock.install();
  await lifecycle(page, 'github-projects', ({ path }) => path === 'connect' ? connected('github-projects', 10 * 60_000) : undefined);
  await openProvider(page, url, 'github-projects');
  await readGitHub(page);
  const status = page.locator('.capture-workspace > p[role=status]').first();
  await expect(status).toHaveText('Snapshot loaded');
  await page.clock.runFor(7 * 60_000);
  await expect(status).toHaveText('Snapshot loaded');
  await page.clock.runFor(70_000);
  await expect(status).toHaveText('The session ends in less than two minutes. Your choices are kept.');
  await expect(captureCard(page).getByRole('button', { name: 'Refresh', exact: true })).toBeVisible();
  // Once it has ended, the warning is no longer true.
  await page.clock.runFor(2 * 60_000);
  await expect(captureCard(page).getByRole('listitem').nth(2)).toHaveText('Session ended');
  await expect(status).not.toContainText('two minutes');
});

test('the end of a session does not take the focus from a control outside the assistant', async ({ page, workspace: { url } }) => {
  await page.clock.install();
  await lifecycle(page, 'azure-devops', ({ path }) => path === 'connect' ? connected('azure-devops', 10 * 60_000) : undefined);
  await chooseInAzure(page, url);
  const outside = source(page, 'jira-cloud');
  await outside.focus();
  await page.clock.runFor(10 * 60_000 + 1_000);
  await expect(page.getByRole('alert')).toContainText('The session ended.');
  await expect(token(page)).toBeVisible();
  await expect(outside).toBeFocused();
});

/** The rows of text that an element takes, whatever its padding or icons. Only text counts: the box of a wrapped element spans all its rows. */
const rows = (target: Locator) => target.evaluate(node => {
  const texts = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const boxes: DOMRect[] = [];
  while (texts.nextNode()) {
    range.selectNodeContents(texts.currentNode);
    boxes.push(...[...range.getClientRects()].filter(box => box.width > 0 && box.height > 0));
  }
  boxes.sort((a, b) => a.top - b.top);
  let count = 0;
  let bottom = -Infinity;
  for (const box of boxes) {
    if (box.top >= bottom - 1) count++;
    bottom = Math.max(bottom, box.bottom);
  }
  return count;
});

for (const language of ['en', 'es'] as const) {
  test(`${language} the source card takes one line for its header and for each fact on a desktop`, async ({ page, workspace: { root, url } }, info) => {
    test.skip(!info.project.name.endsWith('-1280'), 'the left panel has this width on a desktop only');
    const folder = join(root, 'specs', 'booking');
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, 'spec.md'), 'FR-001: The system MUST hold a booking.\n');
    // An area path starts with its project, so the card does not repeat the name.
    const snapshot = { ...await snapshotOf('azure-devops', language), scope: 'Lab\\Booking' };
    await lifecycle(page, 'azure-devops', ({ path }) => path === 'read' ? { json: { connectionId, snapshot, paginationLimited: false } } : undefined, language);
    const oneLine = async (card: Locator, facts: number) => {
      // The status is centered beside the name, so each is measured on its own.
      const parts = [card.locator('header strong'), card.locator('.source-status'), ...await card.getByRole('listitem').all()];
      expect(parts).toHaveLength(facts + 2);
      for (const part of parts) {
        expect(await rows(part), (await part.textContent())!).toBe(1);
        expect(await part.evaluate(node => node.scrollWidth - node.clientWidth), 'nothing is cut').toBeLessThanOrEqual(0);
      }
    };
    await openProvider(page, url, 'azure-devops', language);
    await backToAnalyze(page, language).click();
    await expect(localCard(page).getByRole('listitem')).toHaveCount(3);
    await oneLine(localCard(page), 3);

    await page.getByRole('button', { name: words[language].sources, exact: true }).click();
    await source(page, 'azure-devops').click();
    await authenticate(page, 'azure-devops', language);
    await pick(page, words[language].project, 'Lab');
    await page.getByRole('checkbox', { name: 'Hold a booking' }).check();
    await page.getByRole('button', { name: words[language].read }).click();
    await expect(captureCard(page).locator('header strong')).toHaveText('Azure Boards');
    await oneLine(captureCard(page), 3);
  });
}

for (const height of [900, 2400]) {
  test(`the footer sits at the bottom of a capture in a window ${height} px tall`, async ({ page, workspace: { url } }) => {
    await page.setViewportSize({ width: page.viewportSize()!.width, height });
    await lifecycle(page, 'github-projects');
    await openProvider(page, url, 'github-projects');
    await readGitHub(page);
    expect(await belowFooter(page)).toBe(0);
  });
}

/** Opens the Workbench and runs `act` while the startup read of the work tree is still unanswered, then lets it land. */
async function duringStartupRead(page: Page, url: string, act: () => Promise<void>) {
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/workspace', async route => { await held; await route.continue(); });
  try {
    const requested = page.waitForRequest('**/api/workspace');
    await page.goto(url);
    await requested;
    await act();
    const answered = page.waitForResponse('**/api/workspace');
    release();
    await answered;
  } finally {
    release();
  }
}

test('opening Sources during the startup read still loads the local repository', async ({ page, workspace: { url } }) => {
  await duringStartupRead(page, url, () => page.getByRole('button', { name: 'Sources', exact: true }).click());
  await expect(source(page, 'repository').locator('.source-badge')).toHaveText('In use');
});

test('looking at another source during the startup read still loads the local repository', async ({ page, workspace: { url } }) => {
  await duringStartupRead(page, url, async () => {
    await page.getByRole('button', { name: 'Sources', exact: true }).click();
    await source(page, 'github-projects').click();
  });
  await expect(source(page, 'repository').locator('.source-badge')).toHaveText('In use');
  await expect(token(page)).toBeVisible();
});

test('a capture read during the startup read stays open, with the local repository behind it', async ({ page, workspace: { url } }) => {
  await lifecycle(page, 'github-projects');
  await duringStartupRead(page, url, async () => {
    await page.getByRole('button', { name: 'Sources', exact: true }).click();
    await source(page, 'github-projects').click();
    await readGitHub(page);
  });
  await expect(localCard(page).locator('header strong')).toHaveText(words.en.repository);
  await expect(captureCard(page)).toBeVisible();
});

test('the assistant explains its lists and never cuts a selection in silence', async ({ page, workspace: { url } }) => {
  const many = Array.from({ length: 200 }, (_, index) => ({ id: String(index + 1), name: `Item ${index + 1}`, detail: `#${index + 1} · Task · New` }));
  await lifecycle(page, 'azure-devops', ({ path, body }) => path === 'connect' ? connected('azure-devops', undefined, list(projects['azure-devops'], true))
    : body.kind === 'items' ? { json: list(many, true) } : undefined, 'es');
  await openProvider(page, url, 'azure-devops', 'es');
  await authenticate(page, 'azure-devops', 'es');
  await pick(page, words.es.project, 'Lab');
  await expect(page.locator('.item-list li')).toHaveCount(200);
  expect(await explained(page, page.locator('.connect-scope .fine').filter({ hasText: 'Aquí no se muestra todo' }))).toContain('200 entradas como máximo');
  expect(await explained(page, page.locator('.item-picker > .fine'))).toContain('hasta 500 elementos en total');

  await page.getByRole('button', { name: 'Seleccionar los mostrados' }).click();
  await page.getByText(words.es.manual, { exact: true }).click();
  const manual = page.getByRole('textbox', { name: words.es.ids });
  await manual.fill(Array.from({ length: 303 }, (_, index) => 1001 + index).join(', '));
  await page.getByRole('button', { name: 'Añadir', exact: true }).click();
  const cut = page.locator('.with-hint').filter({ has: page.locator('.selection-cut') });
  await expect(cut.getByRole('status')).toHaveText('3 elementos no se han añadido: una lectura admite 500 como máximo.');
  await expect(page.locator('.item-count')).toHaveText('500 seleccionados');
  await expect(manual).toHaveValue('1301, 1302, 1303');
  expect(await explained(page, cut)).toContain('léelos en otra captura');
  await noOverflow(page);

  await page.locator('.item-list').getByRole('checkbox', { name: 'Item 1 ', exact: false }).first().uncheck();
  await expect(cut.getByRole('status')).toHaveText('');
});

test('a GitHub account explains which Projects are listed and how much one read holds', async ({ page, workspace: { url } }) => {
  await lifecycle(page, 'github-projects', ({ path }) => path === 'connect'
    ? connected('github-projects', undefined, list(projects['github-projects'], true)) : undefined);
  await openProvider(page, url, 'github-projects');
  await authenticate(page, 'github-projects');
  expect(await explained(page, page.locator('.connect-scope .fine').filter({ hasText: 'Not everything' }))).toContain('50 Projects updated most recently');
  const whole = page.locator('.connect-scope .fine').filter({ hasText: 'The whole Project is read, up to 500 cards or 1 MB.' });
  expect(await explained(page, whole)).toContain('in the order of the Project');
});

test('a provider limit is explained beside its alert, not inside it', async ({ page, workspace: { url } }) => {
  await lifecycle(page, 'github-projects', ({ path }) => path === 'connect' ? failure(429, 'connection-limit') : undefined);
  await openProvider(page, url, 'github-projects');
  await token(page).fill(secret);
  await token(page).press('Enter');
  const alert = page.locator('.provider-connection').getByRole('alert');
  await expect(alert).toContainText('has reached its connection limit');
  await expect(alert.getByRole('button')).toHaveCount(0);
  expect(await explained(page, page.locator('.provider-connection > .with-hint'))).toContain('holds up to 12');
});

// Types, hierarchy and selector (#471).
const tree = { limited: false, unread: [{ type: 'Risk', count: 3 }], options: [
  { id: '1', name: 'Booking', detail: '#1 · Epic · Active', type: { name: 'Epic' } },
  { id: '4', name: 'Hold a booking', detail: '#4 · User Story · Active', type: { name: 'User Story' }, parent: '1' },
  { id: '5', name: 'Charge a booking', detail: '#5 · Task · New', type: { name: 'Task' }, parent: '4' },
  { id: '6', name: 'Double booking', detail: '#6 · Risk · New', type: { name: 'Risk' }, parent: '1', disabled: true },
  { id: '7', name: 'Refund a booking', detail: '#7 · User Story · New', type: { name: 'User Story' }, parent: '99' },
] };

test('the selector shows the types that are not read, the items under their parents, and adds children', async ({ page, workspace: { url } }) => {
  const { last } = await lifecycle(page, 'azure-devops', ({ body }) => body.kind === 'items' ? { json: tree } : undefined);
  await openProvider(page, url, 'azure-devops');
  await authenticate(page, 'azure-devops');
  await pick(page, 'Project', 'Lab');
  const picker = page.locator('.item-picker');
  const box = (name: string) => picker.getByRole('checkbox', { name });
  await expect(picker.locator('.type-list li')).toContainText(['Risk · 3']);
  await expect(picker.getByRole('heading', { name: 'Other types' })).toHaveCount(1);
  await expect(picker.locator('.type-list')).not.toContainText('Not read:');
  await expect(box('Double booking')).toHaveCount(0);
  await expect(picker.locator('.item-list > li > ul > li > ul').getByRole('checkbox')).toHaveCount(1);
  await expect(picker.locator('.item-list .unread-parent')).toHaveText(['Parent not read']);

  const add = picker.getByRole('button', { name: /^Add their children/ });
  await expect(add).toHaveCount(0);
  await box('Booking').first().focus();
  await page.keyboard.press('Space');
  await expect(add).toHaveText('Add their children (2)');
  await picker.getByRole('button', { name: 'More information: Add their children' }).press('Enter');
  await expect(page.locator('.hint-card:popover-open')).toContainText('All levels under the selected items are added.');
  await page.keyboard.press('Escape');
  await add.press('Enter');
  await expect(box('Hold a booking')).toBeChecked();
  await expect(box('Charge a booking')).toBeChecked();
  await expect(add).toHaveCount(0);
  // The button is gone: focus is on the count, which says the result.
  await expect(picker.locator('.item-count')).toBeFocused();
  await expect(picker.locator('.item-count')).toHaveText('3 selected');

  // A type gets a kind with the keyboard, and its items appear and can be chosen.
  const readAs = picker.getByRole('combobox', { name: 'Read as: Risk' });
  // "Read as" is said once, over the controls, and a control with no kind says so.
  await expect(picker.locator('.types-head')).toHaveText('Other typesRead as');
  await expect(picker.locator('.type-list')).not.toContainText('Read as');
  await expect(readAs.locator('option:checked')).toHaveText('Not read');
  const place = await readAs.boundingBox();
  await readAs.selectOption('requirement');
  expect((await readAs.boundingBox())!.x).toBeCloseTo(place!.x, 0);
  await expect(picker.getByRole('heading', { name: 'Other types' })).toHaveCount(1);
  await expect(box('Double booking')).toBeVisible();
  await expect(picker.locator('.type-list')).toContainText('Risk · 3');
  await expect(add).toHaveText('Add their children (1)');
  await add.click();
  await expect(box('Double booking')).toBeChecked();
  // Taken back, its items leave the selection.
  await readAs.selectOption('');
  await expect(picker.locator('.item-count')).toHaveText('3 selected');
  await readAs.selectOption('requirement');
  await box('Double booking').check();
  await noOverflow(page);
  expect((await new AxeBuilder({ page }).include('.provider-connection').analyze()).violations).toEqual([]);

  await page.getByRole('button', { name: 'Read and open in Analyze' }).click();
  await expect(page.locator('.capture-workspace')).toBeVisible();
  expect(last('read')!.scope).toEqual({ project: 'Lab', area: 'Lab', ids: ['1', '4', '5', '6'],
    types: [{ type: { name: 'Risk' }, kind: 'requirement' }] });
});

test('a type that GitHub did not send is said in words and mapped from the capture summary', async ({ page, workspace: { url } }) => {
  const base = await snapshotOf('github-projects');
  const partial: SourceSnapshotV1 = { ...base, schemaVersion: '1.1', coverage: 'partial', milestones: { coverage: 'unknown', entries: [] },
    unread: [{ reason: 'type-not-mapped', type: { name: 'REDACTED' }, count: 2, itemIds: ['PVTI_a', 'PVTI_b'] }],
    items: base.items.filter(item => item.fields.some(field => field.id === 'title' && field.coverage === 'observed')).map(item => ({ ...item, parent: item.parent ?? { coverage: 'absent' }, links: item.links ?? { coverage: 'observed', entries: [] },
      stateCategory: item.stateCategory ?? 'unknown', milestones: item.milestones ?? { coverage: 'unknown' }, type: item.type ?? { name: 'Task' } })) };
  // As a reader returns it: a type with a kind is read, and is no longer among what was not.
  const mapped: SourceSnapshotV1 = { ...partial, coverage: 'complete', unread: undefined, items: [...partial.items,
    ...['PVTI_a', 'PVTI_b'].map(id => ({ ...partial.items[0], id, key: undefined, type: { name: 'REDACTED' }, kind: 'task' as const, dependencies: [], parent: { coverage: 'absent' as const } }))] };
  const { last, calls } = await lifecycle(page, 'github-projects', ({ path, body }) => path === 'read'
    ? { json: { connectionId, snapshot: (body.scope as { types?: unknown }).types ? mapped : partial, paginationLimited: false } } : undefined);
  await openProvider(page, url, 'github-projects');
  await authenticate(page, 'github-projects');
  await pick(page, 'Personal Project', 'Booking · #7');
  await page.getByRole('button', { name: 'Read and open in Analyze' }).click();
  await showSummary(page);
  const summary = page.locator('.reading-summary');
  await expect(summary).toContainText('Type not sent by GitHub · 2');
  await expect(summary.getByRole('heading', { name: 'Other types' })).toHaveCount(1);
  await expect(summary.getByRole('heading', { name: 'What is missing' })).toHaveCount(0);
  await expect(page.locator('.capture-workspace')).not.toContainText('REDACTED', { useInnerText: true });
  await expect(summary.getByRole('button', { name: 'Read again' })).toHaveCount(0);
  const control = summary.getByRole('combobox', { name: 'Read as: Type not sent by GitHub' });
  await expect(control.locator('option:checked')).toHaveText('Not read');
  await control.selectOption('task');
  // Mapped, and not read yet: the row stays with its count.
  await expect(summary.locator('.type-list li')).toContainText(['Type not sent by GitHub · 2']);
  await expect(control).toHaveValue('task');
  await noOverflow(page);
  expect((await new AxeBuilder({ page }).include('.reading-summary').analyze()).violations).toEqual([]);
  await summary.getByRole('button', { name: 'Read again' }).press('Enter');
  await expect.poll(() => calls.filter(call => call.path === 'read').length).toBe(2);
  expect(last('read')!.scope).toEqual({ project: '7', types: [{ type: { name: 'REDACTED' }, kind: 'task' }] });
  // Mapped and read: the row stays, with the kind in its control, and nothing is said not to be read.
  await showSummary(page);
  await expect(summary.locator('.type-list li')).toContainText(['Type not sent by GitHub · 2']);
  await expect(control).toHaveValue('task');
  await expect(summary.getByRole('heading', { name: 'Other types' })).toHaveCount(1);
  await expect(summary.getByRole('heading', { name: 'What is missing' })).toHaveCount(0);
  await expect(summary).not.toContainText('Types not read');
  await expect(summary.getByRole('button', { name: 'Read again' })).toHaveCount(0);
  await expect(page.locator('.capture-workspace')).not.toContainText('REDACTED', { useInnerText: true });
  // Taken back, the row stays with its control and the focus, so that it can be read again without the mapping.
  await control.focus();
  await control.selectOption('');
  await expect(summary.locator('.type-list li')).toContainText(['Type not sent by GitHub · 2']);
  await expect(control).toBeFocused();
  await expect(summary.getByRole('button', { name: 'Read again' })).toBeVisible();
  await control.selectOption('task');
  await expect(summary.getByRole('button', { name: 'Read again' })).toHaveCount(0);
  // The next refresh keeps the choice.
  await showList(page);
  await expect(captureCard(page).getByRole('button', { name: 'Refresh' })).toBeVisible();
  await captureCard(page).getByRole('button', { name: 'Refresh' }).click();
  await expect.poll(() => calls.filter(call => call.path === 'read').length).toBe(3);
  expect(last('read')!.scope).toEqual({ project: '7', types: [{ type: { name: 'REDACTED' }, kind: 'task' }] });
  // Without a session there are no controls, and a type that was read is not listed as one that was not.
  await page.getByRole('button', { name: 'Sources', exact: true }).click();
  await disconnect(page);
  await page.getByRole('button', { name: 'Analyze', exact: true }).click();
  await showSummary(page);
  await expect(summary.getByRole('combobox')).toHaveCount(0);
  await expect(summary.locator('.type-list')).toHaveCount(0);
  await expect(summary).not.toContainText('Types not read');
});

test('adding all the levels stops at what one read holds and says how many are left out', async ({ page, workspace: { url } }) => {
  const options = [{ id: '1', name: 'Booking', detail: '#1 · Epic', type: { name: 'Epic' } },
    ...Array.from({ length: 600 }, (_, index) => ({ id: String(index + 2), name: 'Story ' + index, detail: 'Story', type: { name: 'User Story' }, parent: index ? '2' : '1' }))];
  await lifecycle(page, 'azure-devops', ({ body }) => body.kind === 'items' ? { json: { options, limited: false } } : undefined);
  await openProvider(page, url, 'azure-devops');
  await authenticate(page, 'azure-devops');
  await pick(page, 'Project', 'Lab');
  const picker = page.locator('.item-picker');
  await picker.getByRole('checkbox', { name: 'Booking' }).check();
  await picker.getByRole('button', { name: 'Add their children (499)', exact: true }).click();
  await expect(picker.locator('.item-count')).toHaveText('500 selected');
  // With no room, there is nothing to add: not a button that adds none.
  await expect(picker.getByRole('button', { name: /^Add their children/ })).toHaveCount(0);
  await expect(page.locator('.selection-cut')).toHaveText('101 items were not added: one read holds up to 500.');
});

test('the introduction of Azure and Jira does not name only stories and tasks', async ({ page, workspace: { url } }) => {
  await openProvider(page, url, 'azure-devops');
  for (const provider of ['azure-devops', 'jira-cloud'] as const) {
    await source(page, provider).click();
    await expect(page.getByText('Read items from one project, with their descriptions and acceptance criteria.', { exact: true })).toBeVisible();
  }
});

const picking = async (page: Page, url: string, provider: 'azure-devops' | 'jira-cloud', listing: object) => {
  const api = await lifecycle(page, provider, ({ body }) => body.kind === 'items' ? { json: listing } : undefined);
  await openProvider(page, url, provider);
  await authenticate(page, provider);
  // Jira has one project here, which is chosen without asking.
  if (provider === 'azure-devops') await pick(page, 'Project', 'Lab');
  return { ...api, picker: page.locator('.item-picker') };
};

test('an item without a type is said, with no control to map it', async ({ page, workspace: { url } }) => {
  const { picker } = await picking(page, url, 'jira-cloud', { limited: false, options: [{ id: 'LAB-9', name: 'Lost', detail: 'LAB-9', disabled: true }] });
  await expect(picker.locator('.type-list li')).toHaveText(['Type not sent by the provider · 1']);
  await expect(picker.locator('.types-head')).toHaveText('Other types');
  await expect(picker.getByRole('combobox')).toHaveCount(0);
  await expect(picker.getByRole('button', { name: 'Reload list' })).toBeVisible();
});

test('two types with one name have a control each that says which', async ({ page, workspace: { url } }) => {
  const risk = (id: string, type: string) => ({ id, name: id, detail: id, type: { name: 'Risk', id: type }, disabled: true });
  const { picker } = await picking(page, url, 'jira-cloud', { limited: false, options: [risk('LAB-1', '10'), risk('LAB-2', '11')] });
  await expect(picker.locator('.type-list li span')).toHaveText(['Risk 1 · 1', 'Risk 2 · 1']);
  await expect(picker.getByRole('combobox', { name: 'Read as: Risk 1' })).toHaveCount(1);
  await expect(picker.getByRole('combobox', { name: 'Read as: Risk 2' })).toHaveCount(1);
});

test('a list without the levels of the process says why no type is read', async ({ page, workspace: { url } }) => {
  await picking(page, url, 'azure-devops', { ...tree, refused: true, unreadLevels: true });
  const connection = page.locator('.provider-connection');
  await expect(connection.getByRole('status').filter({ hasText: 'The provider refused this request.' }))
    .toHaveText('The provider refused this request. Check the permissions of the token for this project.');
  await expect(connection.getByText('The backlog levels of the process were not read.')).toHaveCount(0);
  await noOverflow(page);
  expect((await new AxeBuilder({ page }).include('.provider-connection').analyze()).violations).toEqual([]);
});

for (const [language, heading, project, line] of [['en', 'Other types', 'Project', 'The backlog levels of the process were not read.'],
  ['es', 'Otros tipos', 'Proyecto', 'No se leyeron los niveles del backlog del proceso.']] as const) {
  test(`${language} levels that could not be read for another reason are said over the types`, async ({ page, workspace: { url } }, info) => {
    await lifecycle(page, 'azure-devops', ({ body }) => body.kind === 'items' ? { json: { ...tree, unreadLevels: true } } : undefined, language);
    await openProvider(page, url, 'azure-devops', language);
    await authenticate(page, 'azure-devops', language);
    await pick(page, project, 'Lab');
    const connection = page.locator('.provider-connection');
    const notice = connection.getByRole('status').filter({ hasText: line });
    await expect(notice).toHaveText(line);
    await expect(connection).not.toContainText(language === 'en' ? 'The provider refused' : 'El proveedor rechazó');
    const top = async (locator: Locator) => (await locator.boundingBox())!.y;
    expect(await top(notice)).toBeLessThan(await top(connection.getByRole('heading', { name: heading })));
    await noOverflow(page);
    expect((await new AxeBuilder({ page }).include('.provider-connection').analyze()).violations).toEqual([]);
  });
}

test('mapping a type keeps what was added by hand of another type', async ({ page, workspace: { url } }) => {
  const other = { id: '8', name: 'Open question', detail: '#8 · Issue', type: { name: 'Issue' }, disabled: true };
  const { picker } = await picking(page, url, 'azure-devops', { limited: false, options: [...tree.options, other] });
  await page.getByText('Add IDs manually').click();
  await page.getByLabel('Item IDs, separated by commas').fill('8');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await picker.getByRole('combobox', { name: 'Read as: Risk' }).selectOption('decision');
  await expect(picker.locator('.item-count')).toHaveText('1 selected');
});

test('a refresh of the capture keeps a mapping of the selector that no read has used', async ({ page, workspace: { url } }) => {
  const { picker, calls } = await picking(page, url, 'azure-devops', tree);
  await picker.getByRole('checkbox', { name: 'Booking' }).first().check();
  await page.getByRole('button', { name: 'Read and open in Analyze' }).click();
  await expect(page.locator('.capture-workspace')).toBeVisible();
  await page.getByRole('button', { name: 'Sources', exact: true }).click();
  const readAs = picker.getByRole('combobox', { name: 'Read as: Risk' });
  await readAs.selectOption('requirement');
  await picker.getByRole('checkbox', { name: 'Double booking' }).check();
  await page.getByRole('button', { name: 'Analyze', exact: true }).click();
  await showList(page);
  await captureCard(page).getByRole('button', { name: 'Refresh' }).click();
  await expect.poll(() => calls.filter(call => call.path === 'read').length).toBe(2);
  await page.getByRole('button', { name: 'Sources', exact: true }).click();
  await expect(readAs).toHaveValue('requirement');
  await expect(picker.getByRole('checkbox', { name: 'Double booking' })).toBeChecked();
});

test('a mapping taken back and chosen again is no change, whatever the order', async ({ page, workspace: { url } }) => {
  const types = [{ type: { name: 'Risk' }, kind: 'decision' }, { type: { name: 'Issue' }, kind: 'task' }];
  const base = await snapshotOf('azure-devops');
  const unread = types.map(({ type }, index) => ({ reason: 'type-not-mapped' as const, type, count: 1, itemIds: [String(90 + index)] }));
  const snapshot: SourceSnapshotV1 = { ...base, schemaVersion: '1.1', coverage: 'partial', milestones: { coverage: 'unknown', entries: [] }, unread,
    items: base.items.map(item => ({ ...item, parent: item.parent ?? { coverage: 'absent' }, links: item.links ?? { coverage: 'observed', entries: [] },
      stateCategory: item.stateCategory ?? 'unknown', milestones: item.milestones ?? { coverage: 'unknown' }, type: item.type ?? { name: 'Task' } })) };
  await lifecycle(page, 'azure-devops', ({ path, body }) => path === 'read' ? { json: { connectionId, snapshot, paginationLimited: false } }
    : body.kind === 'items' ? { json: tree } : undefined);
  await openProvider(page, url, 'azure-devops');
  await authenticate(page, 'azure-devops');
  await pick(page, 'Project', 'Lab');
  await page.locator('.item-picker').getByRole('checkbox', { name: 'Booking' }).first().check();
  await page.getByRole('button', { name: 'Read and open in Analyze' }).click();
  await showSummary(page);
  const summary = page.locator('.reading-summary');
  const again = summary.getByRole('button', { name: 'Read again' });
  for (const { type, kind } of types) await summary.getByRole('combobox', { name: 'Read as: ' + type.name }).selectOption(kind);
  await again.click();
  await showSummary(page);
  await expect(again).toHaveCount(0);
  const first = summary.getByRole('combobox', { name: 'Read as: ' + types[0].type.name });
  await first.selectOption('');
  await expect(again).toBeVisible();
  await first.selectOption(types[0].kind);
  await expect(again).toHaveCount(0);
});
