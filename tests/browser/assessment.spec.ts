import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { defaultProfile } from '../../src/core/lifecycle-defaults.js';
import { booking, capture, PLAN, SPEC, TASKS } from '../assessment-captures.js';
import { noOverflow, tabTo, test } from './workspace-fixture.js';

// The assessment of a capture of a provider in the Workbench (#488). Every text here is invented.
const PATH = 'specs/booking/plan.md';
const repository = async (root: string) => {
  await mkdir(join(root, 'specs/booking'), { recursive: true });
  await writeFile(join(root, 'specs/booking/spec.md'), '# Local\n\nFR-900: The system MUST log each visit.\n');
  await writeFile(join(root, PATH), PLAN);
};
const json = (name: string, value: unknown) => ({ name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(value)) });

async function load(page: Page, snapshot: unknown) {
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: /Sources/ }).click();
  await page.locator('[data-source-option="snapshot"]').click();
  await page.locator('.lifecycle-snapshot input[type=file]').setInputFiles(json('capture.json', snapshot));
  await expect(page.getByRole('tab', { name: 'Assessment' })).toBeVisible();
}
async function open(page: Page, url: string, snapshot: unknown) {
  await page.goto(url);
  await load(page, snapshot);
  await page.getByRole('tab', { name: 'Assessment' }).click();
}
const choose = (page: Page, feature: string, plan?: string) => page.getByLabel('Feature', { exact: true }).selectOption(feature)
  .then(async () => { if (plan !== undefined) await page.getByLabel('Plan', { exact: true }).selectOption(plan); });
const assess = async (page: Page) => {
  await page.getByRole('button', { name: /^Assess( again)?$/ }).click();
  await expect(page.locator('.assess-result')).toBeVisible();
  await expect(page.locator('.assess-stale')).toHaveCount(0);
};
const score = (page: Page) => page.locator('.assess-result');
const accessible = async (page: Page) =>
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([]);

for (const provider of ['jira-cloud', 'azure-devops', 'github-projects'] as const) {
  test(`a ${provider} capture is assessed with a plan item, and a finding opens its passage`, async ({ page, workspace }) => {
    const { snapshot, spec, plan } = booking(provider);
    await open(page, workspace.url, snapshot);
    await expect(page.locator('.assess-empty')).toBeVisible();
    await choose(page, spec, 'item:' + plan);
    await assess(page);
    await expect(score(page)).toContainText('/30');
    await expect(page.getByRole('status').filter({ hasText: 'Assessment ready.' })).toHaveCount(1);
    await page.locator('.assess-result .findings-list > button').first().click();
    const passage = page.getByRole('region', { name: 'Original passage' });
    await expect(passage.locator('blockquote')).toContainText('should be fast');
    await expect(passage.getByRole('heading', { name: 'Original passage' })).toBeVisible();
    await accessible(page);
    await noOverflow(page);
    await passage.getByRole('button', { name: 'Close' }).click();
    await expect(passage.locator('blockquote')).toHaveCount(0);
    await page.locator('.id-group summary').click();
    await page.locator('.id-group .evidence-link').first().click();
    await expect(passage.locator('blockquote')).toContainText('should be fast');
    await page.getByRole('button', { name: '40 practices' }).click();
    await expect(page.locator('.assess-result .checklist details')).toHaveCount(40);
    await accessible(page);
    await noOverflow(page);
  });
}

test('the passage of HTML text is the block as read', async ({ page, workspace }) => {
  const snapshot = capture('azure-devops', [{ id: '900', kind: 'specification', title: 'Confirmation', body: '<h2>Requirements</h2>\n<p>The confirmation page should be <b>fast</b>.</p>' }]);
  const body = snapshot.items[0].fields.find(field => field.id === 'body')!;
  if (body.coverage === 'observed') body.evidence.format = 'html';
  await open(page, workspace.url, snapshot);
  await choose(page, '900');
  await assess(page);
  await page.locator('.assess-result .findings-list > button').filter({ hasText: 'E1.2' }).click();
  await expect(page.locator('.assess-passage blockquote')).toHaveText('The confirmation page should be fast.');
});

test('a missing plan, missing tasks and text that was not read leave no total', async ({ page, workspace }) => {
  const cases = [
    [booking('jira-cloud'), false, /The plan is missing\./],
    [booking('jira-cloud', { tasks: null }), true, /The tasks are missing\./],
    [booking('jira-cloud', { spec: null }), true, /Description of 1 item not read \(not received\).*BOOK-12.*Capture again/],
    [booking('jira-cloud', { more: { unread: [{ reason: 'type-not-mapped', type: { name: 'Risk' }, itemIds: ['20099'], count: 1 }] } }), true, /type Risk\): 20099\. Map the type in the `types` of a source profile and capture again\./],
    [booking('jira-cloud', { more: { unread: [{ reason: 'forbidden', itemIds: ['20099'], count: 1 }] } }), true, /1 item not read.*20099/],
  ] as const;
  await page.goto(workspace.url);
  for (const [index, [{ snapshot, spec, plan }, planned, expected]] of cases.entries()) {
    // An item that was not read is a child of the feature, so it is certainly part of it.
    const head = snapshot.items[0];
    if (snapshot.unread!.length) head.links = { coverage: 'observed', entries: [...head.links!.entries, { kind: 'child', name: 'child', target: '20099' }] };
    await load(page, { ...snapshot, scope: 'Case ' + index });
    await page.getByRole('tab', { name: 'Assessment' }).click();
    await choose(page, spec, planned ? 'item:' + plan : '');
    await assess(page);
    await expect(page.locator('.assess-gaps').first()).toContainText(expected);
    await expect(score(page)).toContainText('Incomplete');
    await expect(score(page)).not.toContainText('/30');
  }
  await accessible(page);
  await noOverflow(page);
});

test('two features keep each its own result, and a plan of the repository is read', async ({ page, workspace }) => {
  await repository(workspace.root);
  const { snapshot, spec } = booking('jira-cloud');
  snapshot.items.push(...capture('jira-cloud', [{ id: '30001', key: 'BOOK-40', kind: 'specification', title: 'Booking cancellation', body: SPEC }]).items);
  await open(page, workspace.url, snapshot);
  await choose(page, spec, 'file:' + PATH);
  await assess(page);
  await expect(page.locator('.assess-result header')).toContainText(PATH);
  await expect(score(page)).toContainText('/30');
  await choose(page, '30001');
  await expect(page.locator('.assess-result')).toHaveCount(0);
  await assess(page);
  await expect(page.locator('.assess-result header')).toContainText('BOOK-40');
  await choose(page, spec);
  await expect(page.locator('.assess-result header')).toContainText('BOOK-12');
  await expect(page.locator('.assess-stale')).toHaveCount(0);
});

test('a result is out of date after a change of the choice or a new capture', async ({ page, workspace }) => {
  const { snapshot, spec, plan } = booking('azure-devops');
  await open(page, workspace.url, snapshot);
  await choose(page, spec);
  await assess(page);
  await choose(page, spec, 'item:' + plan);
  await expect(page.locator('.assess-stale')).toHaveText('Out of date: the choice has changed since this assessment.');
  await assess(page);
  await load(page, { ...snapshot, capturedAt: '2026-12-31T09:15:00Z' });
  const tab = page.getByRole('tab', { name: 'Assessment' });
  if (await tab.getAttribute('aria-selected') !== 'true') await tab.click();
  await expect(page.locator('.assess-stale')).toHaveText('Out of date: this assessment comes from an earlier capture.');
  const renamed = structuredClone(snapshot);
  const title = renamed.items[0].fields.find(field => field.id === 'title')!;
  if (title.coverage === 'observed') title.evidence.original = 'Renamed booking';
  await load(page, { ...renamed, capturedAt: '2027-01-01T09:15:00Z' });
  if (await tab.getAttribute('aria-selected') !== 'true') await tab.click();
  await expect(page.getByLabel('Feature', { exact: true }).locator('option:checked')).toContainText('Renamed booking');
  await expect(page.locator('#assess-result-heading')).toContainText('Online booking confirmation');
  await accessible(page);
  await assess(page);
});

test('an opened profile chooses the feature, a certain gap blocks its total, and it can be downloaded', async ({ page, workspace }) => {
  const { snapshot, spec, task, plan } = booking('jira-cloud', { more: { unread: [{ reason: 'not-received', itemIds: ['20099'], count: 1 }] } });
  snapshot.items[0].links = { coverage: 'observed', entries: [task, '20099'].map(target => ({ kind: 'child' as const, name: 'child', target })) };
  await open(page, workspace.url, snapshot);
  await choose(page, spec, 'item:' + plan);
  await page.getByRole('button', { name: 'Change items' }).click();
  await page.getByRole('checkbox', { name: /BOOK-14/ }).uncheck();
  await page.getByRole('checkbox', { name: /BOOK-14/ }).check();
  await expect(page.getByRole('checkbox', { name: /BOOK-12/ })).toBeDisabled();
  await accessible(page);
  await page.getByRole('button', { name: 'Done' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download profile' }).click();
  const profile = JSON.parse(await readFile(await (await download).path(), 'utf8'));
  expect(profile.features.find((entry: { id: string }) => entry.id === spec).plan).toEqual({ from: 'item', itemId: plan });
  await page.getByLabel('Open profile').setInputFiles(json('profile.json', profile));
  await expect(page.getByText('A profile is open.')).toBeVisible();
  await choose(page, spec);
  await expect(page.getByLabel('Plan', { exact: true })).toHaveValue('item:' + plan);
  await assess(page);
  await expect(page.locator('.assess-gaps').first()).toContainText('20099');
  await expect(score(page)).toContainText('Incomplete');
  await page.getByRole('button', { name: 'Close profile' }).click();
  await expect(page.getByText('A profile is open.')).toHaveCount(0);
  await page.getByLabel('Open profile').setInputFiles(json('profile.json', { not: 'a profile' }));
  await expect(page.getByRole('alert')).toBeVisible();
});

test('a feature that does not fit is not scored', async ({ page, workspace }) => {
  await repository(workspace.root);
  const many = capture('azure-devops', [{ id: '500', kind: 'specification', title: 'Booking history', body: 'Keep the history.' },
    ...Array.from({ length: 499 }, (_, i) => ({ id: String(1000 + i), kind: 'requirement' as const, title: 'Entry ' + i, body: 'Keep it.', parent: '500' }))]);
  await open(page, workspace.url, many);
  await choose(page, '500', 'file:' + PATH);
  await page.getByRole('button', { name: 'Assess', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('does not fit in one assessment');
  await expect(page.locator('.assess-result')).toHaveCount(0);
  await accessible(page);
  await noOverflow(page);
  // What was said of one choice is not said of another.
  await page.getByLabel('Plan', { exact: true }).selectOption('');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('the keyboard reaches the tabs, the choice, a finding and back', async ({ page, workspace, browserName }) => {
  const { snapshot, spec } = booking('jira-cloud');
  await page.goto(workspace.url);
  await load(page, snapshot);
  const evidence = page.getByRole('tab', { name: 'Evidence' }), assessment = page.getByRole('tab', { name: 'Assessment' });
  await evidence.focus();
  await page.keyboard.press('ArrowRight');
  await expect(assessment).toBeFocused();
  await expect(assessment).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Home');
  await expect(evidence).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('End');
  const feature = page.getByLabel('Feature', { exact: true });
  await tabTo(page, feature, browserName);
  await feature.selectOption(spec);
  const button = page.getByRole('button', { name: 'Assess', exact: true });
  await tabTo(page, button, browserName);
  await page.keyboard.press('Enter');
  await expect(page.locator('.assess-result')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Assess again', exact: true })).toBeFocused();
  const change = page.getByRole('button', { name: 'Change items' });
  await change.click();
  await page.getByRole('checkbox', { name: /BOOK-14/ }).uncheck();
  const usual = page.getByRole('button', { name: 'Use default items' });
  await usual.focus();
  await page.keyboard.press('Enter');
  await expect(usual).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Done' })).toBeFocused();
  const finding = page.locator('.assess-result .findings-list > button').first();
  await tabTo(page, finding, browserName);
  await page.keyboard.press('Enter');
  const passage = page.getByRole('region', { name: 'Original passage' });
  await expect(passage.locator('blockquote')).toBeVisible();
  const close = passage.getByRole('button', { name: 'Close' });
  await tabTo(page, close, browserName);
  await page.keyboard.press('Enter');
  await expect(finding).toBeFocused();
});

test('the assessment reads in Spanish', async ({ page, workspace }) => {
  const { snapshot, spec } = booking('github-projects');
  await open(page, workspace.url, snapshot);
  await page.getByRole('button', { name: 'Switch to Spanish' }).click();
  await page.getByLabel('Feature', { exact: true }).selectOption(spec);
  await page.getByRole('button', { name: 'Evaluar', exact: true }).click();
  await expect(page.locator('.assess-gaps').first()).toContainText('Falta el plan.');
  await expect(page.getByRole('tab', { name: 'Evaluación' })).toHaveAttribute('aria-selected', 'true');
  await accessible(page);
  await noOverflow(page);
});

test('the text of the provider stays out of requests, files, storage, the address and the work tree', async ({ page, workspace }) => {
  await repository(workspace.root);
  const secret = 'Zanzibar ledger';
  const { snapshot, spec } = booking('jira-cloud', { spec: SPEC + `\n\n- The ${secret} page should be fast.`, tasks: TASKS });
  const sent: string[] = [];
  page.on('request', request => sent.push(request.url() + (request.postData() ?? '')));
  await open(page, workspace.url, snapshot);
  await choose(page, spec, 'file:' + PATH);
  await assess(page);
  await expect(page.locator('.assess-result')).toContainText('/30');
  await page.getByRole('button', { name: 'Export private report' }).click();
  await expect(page.locator('.assess-notice')).toContainText('the text of 2 provider items');
  await accessible(page);
  const report = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download file' }).click();
  expect((await report).suggestedFilename()).toBe('spectorque-private-report.md');
  expect(await readFile(await (await report).path(), 'utf8')).toContain(secret);

  const stored = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));
  expect(stored).not.toContain(secret);
  expect(page.url()).not.toContain('Zanzibar');
  await page.getByRole('tab', { name: 'Evidence' }).click();
  await page.getByRole('button', { name: 'Clear snapshot' }).click();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Analyze' }).click();
  for (const name of ['↓ Report', '↓ JSON', '↓ Documents']) {
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name, exact: true }).click();
    const bytes = await readFile(await (await download).path());
    const text = name === '↓ Documents' ? Object.values(unzipSync(bytes)).map(entry => strFromU8(entry)).join('\n') : bytes.toString('utf8');
    expect(text, name).not.toContain('Zanzibar');
  }
  await expect(page.getByRole('textbox', { name: 'Document text editor' })).not.toHaveValue(/Zanzibar/);
  await page.locator('input[type=file][accept=".md"]').setInputFiles({ name: 'notes.md', mimeType: 'text/markdown', buffer: Buffer.from('# Notes\n') });
  await page.getByRole('button', { name: 'Save as new files' }).click();
  await expect(page.getByRole('button', { name: 'Save as new files' })).toHaveCount(0);
  expect(sent.join('\n')).not.toContain('Zanzibar');
  for (const entry of await readdir(workspace.root, { recursive: true, withFileTypes: true }))
    if (entry.isFile()) expect(await readFile(join(entry.parentPath, entry.name), 'utf8'), entry.name).not.toContain('Zanzibar');
});

/** A profile of a capture that chooses one feature, as a person would write it. */
const profileOf = (snapshot: Parameters<typeof defaultProfile>[0], features: unknown[]) => json('profile.json', { ...defaultProfile(snapshot), features });

test('an item that was not read stays chosen when another one is unticked and ticked again', async ({ page, workspace }) => {
  const { snapshot, spec, task, plan } = booking('jira-cloud', { more: { unread: [{ reason: 'not-received', itemIds: ['20099'], count: 1 }] } });
  await open(page, workspace.url, snapshot);
  await page.getByLabel('Open profile').setInputFiles(profileOf(snapshot, [{ id: spec, items: [spec, task, '20099'], plan: { from: 'item', itemId: plan } }]));
  await page.getByRole('button', { name: 'Change items' }).click();
  await page.getByRole('checkbox', { name: /BOOK-14/ }).uncheck();
  await page.getByRole('checkbox', { name: /BOOK-14/ }).check();
  await assess(page);
  await expect(score(page)).toContainText('Incomplete');
  await expect(score(page)).not.toContainText('/30');
});

test('a profile that leaves the items to the default goes back to them, and the gap still blocks the total', async ({ page, workspace }) => {
  const { snapshot, spec, plan } = booking('jira-cloud', { more: { unread: [{ reason: 'not-received', itemIds: ['20099'], count: 1 }] } });
  // Nothing says where 20099 belongs, so it may be a child of the feature.
  snapshot.items[0].links = { ...snapshot.items[0].links!, coverage: 'partial' };
  await open(page, workspace.url, snapshot);
  await page.getByLabel('Open profile').setInputFiles(profileOf(snapshot, [{ id: spec, plan: { from: 'item', itemId: plan } }]));
  await assess(page);
  await expect(score(page)).toContainText('Incomplete');
  await page.getByRole('button', { name: 'Change items' }).click();
  await page.getByRole('checkbox', { name: /BOOK-14/ }).uncheck();
  await page.getByRole('checkbox', { name: /BOOK-14/ }).check();
  await assess(page);
  await expect(score(page)).toContainText('Incomplete');
  await expect(score(page)).not.toContainText('/30');
});

test('a plan item that was not read is shown as chosen', async ({ page, workspace }) => {
  const { snapshot, spec } = booking('jira-cloud', { more: { unread: [{ reason: 'not-received', itemIds: ['20099'], count: 1 }] } });
  await open(page, workspace.url, snapshot);
  await page.getByLabel('Open profile').setInputFiles(profileOf(snapshot, [{ id: spec, plan: { from: 'item', itemId: '20099' } }]));
  const plan = page.getByLabel('Plan', { exact: true });
  await expect(plan).toHaveValue('item:20099');
  await expect(plan.locator('option:checked')).toContainText(/20099.*Not read/);
});

test('the controls of provider text are written out and never reach the screen', async ({ page, workspace }) => {
  const snapshot = capture('azure-devops', [{ id: '900', kind: 'specification', title: 'Confirmation \u202egnp',
    body: '<h2>Requirements</h2>\n<p>The confirmation page should be <b>fast\u202e</b>.</p>' }]);
  const body = snapshot.items[0].fields.find(field => field.id === 'body')!;
  if (body.coverage === 'observed') body.evidence.format = 'html';
  await open(page, workspace.url, snapshot);
  await choose(page, '900');
  await assess(page);
  await page.locator('.assess-result .findings-list > button').filter({ hasText: 'E1.2' }).click();
  await page.getByRole('button', { name: '40 practices' }).click();
  const panel = page.locator('main.assess');
  expect(await panel.evaluate(node => node.textContent)).not.toContain('\u202e');
  await expect(page.locator('#assess-result-heading')).toContainText('\\u202e');
  await expect(page.locator('.assess-result .evidence-link').filter({ hasText: 'should be' }).first()).toContainText('fast\\u202e');
  await expect(page.locator('.assess-passage blockquote')).toContainText('fast\\u202e');
  await expect(page.locator('.assess-passage pre')).toContainText('<b>fast\\u202e</b>');
});

test('a plan of the repository is read as it is saved, not as it is being edited', async ({ page, workspace }) => {
  await repository(workspace.root);
  const { snapshot, spec } = booking('jira-cloud');
  await page.goto(workspace.url);
  const editor = page.getByRole('textbox', { name: 'Document text editor' });
  // The repository is read first: the click must not land on the document list of the example.
  await expect(editor).toHaveValue(/FR-900/);
  await page.getByTitle(PATH).click();
  await expect(editor).toHaveValue(PLAN);
  await editor.fill('Nothing is decided.');
  await load(page, snapshot);
  await page.getByRole('tab', { name: 'Assessment' }).click();
  await choose(page, spec, 'file:' + PATH);
  await assess(page);
  await page.getByRole('button', { name: '40 practices' }).click();
  await expect(page.locator('.assess-result .checklist')).toContainText('Queue one email job');
  await expect(page.locator('.assess-result .checklist')).not.toContainText('Nothing is decided.');
});
