import { expect, type Locator, type Page } from '@playwright/test';
import { noOverflow, test } from './workspace-fixture.js';
import AxeBuilder from '@axe-core/playwright';
import type { SourceSnapshotV1 } from '../../src/core/lifecycle.js';

// A value that was read carries no label, only the exception is marked, and identifiers wait in a card.
type Field = SourceSnapshotV1['items'][number]['fields'][number];
type Provider = 'azure-devops' | 'jira-cloud' | 'github-projects';
const revision = { kind: 'provider' as const, value: '1' };
const seen = (id: string, original: string): Field => ({ id, coverage: 'observed', evidence: { format: 'text', original, firstLine: 1, revision } });
const gap = (id: string, coverage: 'absent' | 'unknown' | 'unsupported' | 'forbidden' | 'not-applicable'): Field => ({ id, coverage });
const project = (node: string, name: string, value: string) => seen('project-field:' + node, JSON.stringify({ name, value }));
const long = 'PVTSSF_lAHOBbQx9M4BXa1rzgPmQ7c0f3d9a1e5b7c2d4f6a8b0c2e4f6a8b0d1e3f5a7';
const guid = '1f0c6a52-7d3e-4b8a-9c21-5e4f8a9b0c11';

const captures: Record<Provider, { scope: string; projectId: string; origin: string; outside: string; fields: Field[]; named: [string, string, string][] }> = {
  'azure-devops': { scope: 'Lab\\Booking', projectId: guid, origin: 'https://dev.azure.com', outside: '999',
    fields: [seen('body', 'The guest keeps the room.'), gap('Microsoft.VSTS.Common.AcceptanceCriteria', 'unknown'), seen('state', 'Active'),
      gap('System.History', 'unsupported'), gap('Custom.Risk', 'forbidden'), gap('Custom.Note', 'absent'), gap('Custom.Value', 'not-applicable')],
    named: [['Description', 'SpecTorque field', 'body'], ['State', 'SpecTorque field', 'state'], ['Acceptance criteria', 'Azure DevOps field', 'Microsoft.VSTS.Common.AcceptanceCriteria']] },
  'jira-cloud': { scope: '10000', projectId: '10000', origin: 'https://lab.atlassian.net', outside: '10999',
    fields: [seen('body', 'The guest keeps the room.'), gap('customfield_12345', 'unknown'), seen('state', 'Open')],
    named: [['Description', 'SpecTorque field', 'body'], ['State', 'SpecTorque field', 'state'], ['Acceptance criteria', 'Jira field', 'customfield_12345']] },
  'github-projects': { scope: 'lab#1', projectId: 'PVT_kwHOAbc123', origin: 'https://github.com', outside: 'PVTI_lAHOoutside',
    fields: [seen('project-item-type', 'ISSUE'), seen('content-id', 'I_kwDOAbc123'), seen('body', 'The guest keeps the room.'), seen('state', 'OPEN'),
      project(long, 'Priority', 'High')],
    named: [['Description', 'SpecTorque field', 'body'], ['State', 'SpecTorque field', 'state'], ['Priority', 'GitHub Project field', long]] },
};

type Item = SourceSnapshotV1['items'][number];
const keys = { 'azure-devops': '1', 'jira-cloud': 'LAB-1', 'github-projects': 'lab/booking#1' };
const item = (id: string, key: string | undefined, fields: Field[], dependencies: string[] = []): Item => ({
  id, ...(key && { key }), kind: 'requirement', dependencies, fields, type: { name: 'Story' }, parent: { coverage: 'absent' },
  coverage: fields.every(field => ['observed', 'absent', 'not-applicable'].includes(field.coverage)) ? 'observed' : 'partial',
  links: { coverage: 'observed', entries: [] }, stateCategory: 'unknown', milestones: { coverage: 'unknown' } });

async function open(page: Page, url: string, provider: Provider, fields: Field[] = captures[provider].fields, language = 'en', key?: null, items?: Item[], unnamedScope?: string, coverage: 'complete' | 'partial' = 'partial') {
  const { projectId, origin, outside } = captures[provider];
  const scope = unnamedScope ?? captures[provider].scope;
  const snapshot: SourceSnapshotV1 = { schemaVersion: '1.1', milestones: { coverage: 'unknown', entries: [] }, unread: [], origin: 'synthetic', mode: 'external-only', language: 'en', scope,
    source: { provider, origin, projectId }, capturedAt: '2026-12-31T10:00:00Z', revision: { kind: 'sha256', value: 'ab12'.repeat(16) }, coverage,
    items: items ?? [item('1', key === null ? undefined : keys[provider], [seen('title', 'Hold a booking'), ...fields], [outside])] };
  await page.goto(url + '?lang=' + language);
  await page.getByRole('button', { name: language === 'es' ? 'Fuentes' : 'Sources', exact: true }).click();
  await page.locator('[data-source-option="snapshot"]').click();
  await page.locator('.lifecycle-snapshot input[type=file]').setInputFiles({ name: 'capture.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(snapshot)) });
  await expect(page.locator('.capture-workspace')).toBeVisible();
}

async function openItem(page: Page) {
  await page.locator('.capture-list [role=option]').first().click();
  await expect(page.locator('.capture-item h2')).toHaveText('Hold a booking');
}

const captureCard = (page: Page) => page.locator('.capture-workspace .source-card');
const rows = (page: Page) => page.locator('.capture-item .capture-fields li');
const trigger = (page: Page, name: string) => page.locator('.capture-item').getByRole('button', { name, exact: true });
const overlaps = async (first: Locator, second: Locator) => {
  const [a, b] = [(await first.boundingBox())!, (await second.boundingBox())!];
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
};
for (const provider of Object.keys(captures) as Provider[]) {
  test(`${provider} a read field has no state label and keeps its identifier in a card`, async ({ page, workspace: { url } }) => {
    await open(page, url, provider);
    await openItem(page);
    const detail = page.locator('.capture-item');
    await expect(detail.getByText('Read', { exact: true })).toHaveCount(0);
    for (const [label, kind, id] of captures[provider].named) {
      const row = rows(page).filter({ has: page.locator('.field-name', { hasText: new RegExp(`^${label}$`) }) });
      const button = row.locator('button.hint-text');
      await expect(button).toHaveCount(1);
      await expect(row.locator('button')).toHaveCount(1);
      // The line shows no identifier: it is in the card, which exists only while open.
      expect(await row.innerText()).not.toContain(id);
      await button.click();
      const card = row.locator('.hint-card');
      await expect(card).toBeVisible();
      await expect(card).toContainText(kind);
      await expect(card.locator('code')).toHaveText(id);
      expect(await overlaps(card, button)).toBe(false);
      await noOverflow(page);
      await page.keyboard.press('Escape');
      await expect(card).toBeHidden();
      await expect(button).toBeFocused();
    }
  });

  test(`${provider} keeps the project identifier, the revision and an item outside the capture in cards`, async ({ page, workspace: { url } }) => {
    const { projectId, outside, scope } = captures[provider];
    await open(page, url, provider);
    if (page.viewportSize()!.width <= 760) await page.locator('.capture-summary-row').click();
    const provenance = page.locator('.provenance');
    // The Jira capture records the number of the project; its key, which people use, comes from its items.
    expect(await provenance.innerText()).not.toContain(projectId);
    await provenance.getByRole('button', { name: provider === 'jira-cloud' ? 'LAB' : scope, exact: true }).click();
    await expect(provenance.locator('.hint-card:popover-open code')).toHaveText(projectId);
    await page.keyboard.press('Escape');
    expect(await provenance.innerText()).not.toContain('ab12ab12');
    await expect(provenance.locator('dt', { hasText: 'Revision' })).toHaveCount(0);
    const captured = provenance.getByRole('button', { name: /2026.*, opens the revision$/ });
    await expect(captured).toContainText('2026');
    await captured.click();
    await expect(provenance.locator('.hint-card:popover-open')).toContainText('SHA-256');
    await expect(provenance.locator('.hint-card:popover-open code')).toHaveText('ab12'.repeat(16));
    await page.keyboard.press('Escape');
    if (page.viewportSize()!.width <= 760) await page.locator('.capture-steps button').first().click();
    await openItem(page);
    const reference = page.locator('.capture-item > p.fine').filter({ hasText: 'Depends on' });
    if (provider === 'azure-devops') await expect(reference).toHaveText('Depends on #999');
    else {
      await expect(reference).toHaveText('Depends on Item outside this capture');
      await trigger(page, 'Item outside this capture').click();
      await expect(reference.locator('.hint-card code')).toHaveText(outside);
    }
  });
}

test('the first line of each value of the provenance sits at the same height', async ({ page, workspace: { url } }) => {
  await open(page, url, 'azure-devops');
  if (page.viewportSize()!.width <= 760) await page.locator('.capture-summary-row').click();
  // The distance from each heading to the middle of the first line of its value.
  const offsets = await page.locator('.provenance dl > div').evaluateAll(cells => cells.map(cell => {
    const walker = document.createTreeWalker(cell.querySelector('dd')!, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    range.selectNodeContents(walker.nextNode()!);
    const line = range.getClientRects()[0]!;
    return (line.top + line.bottom) / 2 - cell.querySelector('dt')!.getBoundingClientRect().bottom;
  }));
  expect(offsets.length).toBeGreaterThan(2);
  expect(Math.max(...offsets) - Math.min(...offsets)).toBeLessThan(1);
});

test('the capture date opens the revision in Spanish too', async ({ page, workspace: { url } }) => {
  await open(page, url, 'azure-devops', undefined, 'es');
  if (page.viewportSize()!.width <= 760) await page.locator('.capture-summary-row').click();
  await page.locator('.provenance').getByRole('button', { name: /2026.*, abre la revisión$/ }).click();
  await expect(page.locator('.provenance .hint-card:popover-open code')).toHaveText('ab12'.repeat(16));
});

for (const [provider, language, label] of [['jira-cloud', 'en', 'Jira project'], ['jira-cloud', 'es', 'Proyecto de Jira'],
  ['azure-devops', 'en', 'Azure DevOps project'], ['github-projects', 'es', 'Proyecto de GitHub']] as const) {
  test(`${provider} a scope without a readable name shows words, and its identifier waits in a card (${language})`, async ({ page, workspace: { url } }) => {
    const { projectId } = captures[provider];
    await open(page, url, provider, [], language, null, undefined, projectId);
    const narrow = page.viewportSize()!.width <= 760;
    const source = page.locator('.capture-items .source-card');
    expect(await source.innerText()).not.toContain(projectId);
    await source.getByRole('button', { name: label, exact: true }).click();
    await expect(source.locator('.hint-card:popover-open code')).toHaveText(projectId);
    await page.keyboard.press('Escape');
    if (narrow) await page.locator('.capture-summary-row').click();
    const provenance = page.locator('.provenance');
    expect(await provenance.innerText()).not.toContain(projectId);
    await provenance.getByRole('button', { name: label, exact: true }).click();
    await expect(provenance.locator('.hint-card:popover-open code')).toHaveText(projectId);
    await noOverflow(page);
  });
}

const states = [
  ['Acceptance criteria', 'unknown', 'Not received', 'The provider did not send this value.'],
  ['Unnamed field 1', 'unsupported', 'Not supported', 'It is too long or its format cannot be read.'],
  ['Unnamed field 2', 'forbidden', 'No permission', 'The provider did not let this account see it.'],
] as const;

test('only a missing value is marked, with an icon and words, and its card says why', async ({ page, browserName, workspace: { url } }) => {
  await open(page, url, 'azure-devops');
  await openItem(page);
  for (const [label, , word, cause] of states) {
    const button = trigger(page, `${label}, ${word}`);
    await expect(button).toContainText(word);
    await expect(button.locator('svg')).toHaveCount(1);
    await button.focus();
    await page.keyboard.press('Enter');
    const card = button.locator('xpath=..').locator('.hint-card');
    await expect(card).toContainText(cause);
    expect(await overlaps(card, button)).toBe(false);
    await page.keyboard.press('Escape');
    await expect(button).toBeFocused();
  }
  for (const [label, word] of [['Unnamed field 3', 'Empty'], ['Unnamed field 4', 'Not part of this type']] as const) {
    const button = trigger(page, `${label}, ${word}`);
    await expect(button).toContainText(word);
    await expect(button.locator('svg')).toHaveCount(0);
    await expect(button.locator('.field-state')).not.toHaveClass(/problem/);
  }
  await expect(page.locator('.capture-item .coverage')).toHaveCount(0);
  await trigger(page, 'Unnamed field 2, No permission').click();
  if (browserName !== 'firefox') {
    await page.locator('.hint-card:popover-open').evaluate(element => Promise.all(element.getAnimations({ subtree: true }).map(animation => animation.finished)));
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(violations.map(({ id, nodes }) => id + ' ' + nodes.map(node => node.target.join(' ')).join())).toEqual([]);
  }
  await noOverflow(page);
});

test('two fields with one label are told apart by where they come from, without an identifier', async ({ page, workspace: { url } }) => {
  await open(page, url, 'github-projects', [seen('project-item-type', 'ISSUE'), seen('state', 'OPEN'), project(long, 'State', 'Ready'), project('PVTF_other', 'Size', 'M')]);
  await openItem(page);
  await expect(trigger(page, 'State · Issue')).toHaveText('State · Issue');
  await expect(trigger(page, 'State · Project field')).toHaveText('State · Project field');
  await expect(trigger(page, 'Size')).toHaveCount(1);
  await expect(page.locator('.capture-item code:visible')).toHaveCount(0);
  await trigger(page, 'State · Project field').click();
  await expect(page.locator('.hint-card:popover-open code')).toHaveText(long);
});

test('a card of unknown type is called a card, and two fields of one origin are numbered', async ({ page, workspace: { url } }) => {
  await open(page, url, 'github-projects', [seen('state', 'OPEN'), project('PVTF_a', 'State', 'Ready'),
    gap('project-field:PVTF_b', 'unsupported'), gap('project-field:PVTF_c', 'unknown')]);
  await openItem(page);
  await expect(trigger(page, 'State · Card')).toHaveCount(1);
  await expect(trigger(page, 'State · Project field')).toHaveCount(1);
  await expect(trigger(page, 'Unnamed field 1, Not supported')).toHaveCount(1);
  await expect(trigger(page, 'Unnamed field 2, Not received')).toHaveCount(1);
});

test('two criteria fields of Jira are numbered in the order shown', async ({ page, workspace: { url } }) => {
  await open(page, url, 'jira-cloud', [{ id: 'customfield_1', coverage: 'unknown' }, seen('customfield_2', 'Hold it.')]);
  await openItem(page);
  const first = trigger(page, 'Acceptance criteria 1, Not received');
  await expect(first).toHaveText('Acceptance criteria 1 Not received');
  await expect(trigger(page, 'Acceptance criteria 2')).toHaveCount(1);
  await first.click();
  await expect(page.locator('.hint-card:popover-open code')).toHaveText('customfield_1');
});

test('items that the capture cannot name are numbered', async ({ page, workspace: { url } }) => {
  await open(page, url, 'jira-cloud', [], 'en', undefined, [item('1', 'LAB-1', [seen('title', 'Hold a booking')], ['10998', 'LAB-9', '10999'])]);
  await openItem(page);
  const line = page.locator('.capture-item > p.fine').filter({ hasText: 'Depends on' });
  await expect(line).toHaveText('Depends on Item 1 outside this capture, LAB-9, Item 2 outside this capture');
  await trigger(page, 'Item 2 outside this capture').click();
  await expect(line.locator('.hint-card:popover-open code')).toHaveText('10999');
});

test('a card without a key shows its type, and its identifier in the card of the type', async ({ page, workspace: { url } }) => {
  await open(page, url, 'github-projects', [], 'en', undefined,
    [item('PVTI_lAHOdraft', undefined, [seen('project-item-type', 'DRAFT_ISSUE'), seen('title', 'Hold a booking'), seen('body', 'Text.')])]);
  await openItem(page);
  await expect(page.locator('.capture-item > p.fine')).toHaveText('Draft');
  await trigger(page, 'Draft').click();
  await expect(page.locator('.capture-item > p.fine .hint-card code')).toHaveText('PVTI_lAHOdraft');
});

test('a text of unproven format is marked on its field, and no note repeats a field', async ({ page, workspace: { url } }) => {
  await open(page, url, 'azure-devops', [seen('body', 'The guest keeps the room.'), gap('format:body', 'unknown'),
    gap('Microsoft.VSTS.Common.AcceptanceCriteria', 'absent'), gap('state', 'unknown')]);
  await openItem(page);
  const marked = trigger(page, 'Description, Format not proven');
  await expect(marked.locator('svg')).toHaveCount(1);
  await expect(page.locator('.capture-item blockquote')).toHaveText('The guest keeps the room.');
  await expect(page.locator('.capture-item .item-note')).toHaveCount(0);
  await marked.click();
  await expect(page.locator('.hint-card:popover-open')).toContainText('it is kept as HTML and is not updated');
});

test('relations that were not read are said once', async ({ page, workspace: { url } }) => {
  await open(page, url, 'azure-devops', [seen('body', 'Text.'), gap('dependencies', 'unknown')]);
  await openItem(page);
  await expect(page.locator('.capture-item .item-note')).toHaveText(['Relations not read: dependencies']);
});

const notes = (page: Page) => page.locator('.capture-item .item-note');
const one = (changes: Partial<Item>, fields: Field[] = [seen('title', 'Hold a booking'), seen('body', 'Text.')], id = '1'): Item =>
  ({ ...item(id, id, fields), ...changes });

// One line for each item says what of its relations was not read, and how.
const line = (dependencies: string, parent: string, links: string) => {
  const name = (relation: string, coverage: string) => coverage === 'forbidden' ? relation + ' (no permission)' : relation;
  const unread = [dependencies !== 'read' && name('dependencies', dependencies), (parent === 'unknown' || parent === 'forbidden') && name('parent', parent),
    links === 'unknown' && 'other links'].filter(Boolean).join(', ');
  if (links !== 'partial') return unread ? ['Relations not read: ' + unread] : [];
  return [unread ? `Relations not read: ${unread}; read in part: other links` : 'Relations read in part: other links'];
};
const related = (id: string, dependencies: 'read' | 'unknown' | 'forbidden', parent: 'absent' | 'unknown' | 'forbidden', links: 'observed' | 'partial' | 'unknown') => {
  const fields = [seen('title', 'Item ' + id), seen('body', 'Text.'), ...dependencies === 'read' ? [] : [gap('dependencies', dependencies)]];
  return one({ parent: { coverage: parent }, links: { coverage: links, entries: [] }, coverage: dependencies === 'read' && parent === 'absent' ? 'observed' : 'partial' }, fields, id);
};
const combos = (['read', 'unknown', 'forbidden'] as const).flatMap(dependencies => (['absent', 'unknown', 'forbidden'] as const)
  .flatMap(parent => (['observed', 'partial', 'unknown'] as const).map(links => ({ dependencies, parent, links }))));
const missing = (page: Page) => page.locator('.reading-gaps li');
async function expectNoAxeViolations(page: Page) {
  await page.evaluate(() => Promise.all(document.getAnimations().map(animation => animation.finished)));
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(violations.map(({ id, nodes }) => id + ' ' + nodes.map(node => node.target.join(' ')).join())).toEqual([]);
}
const option = (page: Page, name: string) => page.locator('.capture-list [role=option]').filter({ has: page.getByText(name, { exact: true }) });
const summary = (page: Page) => page.locator('.capture-summary-row').click();
const back = async (page: Page) => { const list = page.getByRole('button', { name: /^‹ ?(List|Lista)$|^(List|Lista)$/ }); if (await list.isVisible()) await list.click(); };

test('each combination of unread relations is one line of its item', async ({ page, workspace: { url } }) => {
  await open(page, url, 'github-projects', [], 'en', undefined, combos.map(({ dependencies, parent, links }, index) => related(String(index + 1), dependencies, parent, links)));
  for (const [index, { dependencies, parent, links }] of combos.entries()) {
    await back(page);
    await option(page, 'Item ' + (index + 1)).click();
    await expect(page.locator('.capture-item h2')).toHaveText('Item ' + (index + 1));
    await expect(page.locator('.capture-item .item-note.relations')).toHaveText(line(dependencies, parent, links));
    // The relation line says it all: no other note repeats it.
    await expect(notes(page).filter({ hasNotText: 'Relations' })).toHaveCount(0);
  }
});

const shared = [
  ['en', 'unknown', 'forbidden', 'partial', ['Dependencies not read in any item', 'Parent not read in any item (no permission)', 'Other links read in part in all items'], 'Only some of these links were read'],
  ['en', 'forbidden', 'unknown', 'unknown', ['Dependencies not read in any item (no permission)', 'Parent not read in any item', 'Other links not read in any item'], 'did not receive this relation'],
  ['es', 'unknown', 'forbidden', 'partial', ['Dependencias no leídas en ningún elemento', 'Elemento principal no leído en ningún elemento (sin permiso)', 'Otros enlaces leídos en parte en todos los elementos'], 'solo contiene algunos'],
] as const;
for (const [language, dependencies, parent, links, texts, why] of shared) {
  test(`a gap that all items share is said once in the summary (${language}, ${dependencies}, ${parent}, ${links})`, async ({ page, workspace: { url } }) => {
    await open(page, url, 'github-projects', [], language, undefined, [related('1', dependencies, parent, links), related('2', dependencies, parent, links)]);
    await summary(page);
    for (const text of texts) await expect(missing(page).filter({ hasText: text })).toHaveCount(1);
    await missing(page).filter({ hasText: texts[2] }).getByRole('button').click();
    await expect(page.locator('.hint-card:popover-open')).toContainText(why);
    await page.keyboard.press('Escape');
    await noOverflow(page);
    await expectNoAxeViolations(page);
    await back(page);
    await option(page, 'Item 1').click();
    await expect(page.locator('.capture-item h2')).toHaveText('Item 1');
    await expect(notes(page)).toHaveCount(0);
  });
}

test('a gap that one item lacks stays in the items that have it', async ({ page, workspace: { url } }) => {
  await open(page, url, 'jira-cloud', [], 'en', undefined, [related('1', 'unknown', 'absent', 'partial'), related('2', 'read', 'absent', 'partial')]);
  await summary(page);
  await expect(missing(page).filter({ hasText: 'Other links read in part in all items' })).toHaveCount(1);
  await expect(missing(page).filter({ hasText: 'Dependencies' })).toHaveCount(0);
  await back(page);
  await option(page, 'Item 1').click();
  await expect(notes(page)).toHaveText(['Relations not read: dependencies']);
  await expectNoAxeViolations(page);
  await noOverflow(page);
});

test('a single item keeps its line, and the summary does not repeat it', async ({ page, workspace: { url } }) => {
  await open(page, url, 'github-projects', [], 'en', undefined, [related('1', 'unknown', 'forbidden', 'unknown')]);
  await summary(page);
  await expect(missing(page).filter({ hasText: /all items|any item/ })).toHaveCount(0);
  await back(page);
  await option(page, 'Item 1').click();
  await expect(notes(page)).toHaveText(['Relations not read: dependencies, parent (no permission), other links']);
});

// The general note and its count are for what nothing else names.
const contentHelp = async (page: Page) => {
  await page.locator('.source-panel .with-hint button').click();
  return page.locator('.hint-card:popover-open');
};
test('items that miss only their parent have no note on additional data', async ({ page, workspace: { url } }) => {
  const parent = { coverage: 'partial' as const, parent: { coverage: 'unknown' as const } };
  await open(page, url, 'jira-cloud', [], 'en', undefined, [one(parent, undefined, '1'), one(parent, undefined, '2')]);
  // The help is on the source card, which a narrow window shows with the list.
  await expect(await contentHelp(page)).toContainText('Some relations were not read in full');
  await page.keyboard.press('Escape');
  await summary(page);
  await expect(missing(page)).toHaveText([/^Parent not read in any item/]);
  await back(page);
  await page.locator('.capture-list [role=option]').first().click();
  await expect(notes(page)).toHaveCount(0);
});

// As the Jira reader writes them: a complete capture of observed items, with the links read in part.
for (const count of [1, 2]) {
  test(`usual Jira items are a content read, not a full one (${count})`, async ({ page, workspace: { url } }) => {
    const usual = { links: { coverage: 'partial' as const, entries: [] } };
    await open(page, url, 'jira-cloud', [], 'en', undefined, [one(usual, undefined, '1'), one(usual, undefined, '2')].slice(0, count), undefined, 'complete');
    await expect(page.locator('.source-panel.capture-items')).toContainText('Content read');
    await expect(await contentHelp(page)).toContainText('Some relations were not read in full');
    await page.keyboard.press('Escape');
    await summary(page);
    await expect(page.locator('.reading-summary header .coverage')).toHaveText('Content read');
    await expect(missing(page)).toHaveText(count === 2 ? [/^Other links read in part in all items/] : []);
    await expect(page.locator('.capture-workspace')).not.toContainText('Full read');
    await back(page);
    await page.locator('.capture-list [role=option]').first().click();
    await expect(notes(page)).toHaveText(count === 2 ? [] : ['Relations read in part: other links']);
  });
}

test('a complete capture with nothing missing stays a full read', async ({ page, workspace: { url } }) => {
  await open(page, url, 'jira-cloud', [], 'en', undefined, [one({})], undefined, 'complete');
  await expect(page.locator('.source-panel.capture-items')).toContainText('Full read');
});

test('a partial item with only links to name keeps the note and its count', async ({ page, workspace: { url } }) => {
  const partial = { coverage: 'partial' as const, links: { coverage: 'partial' as const, entries: [] } };
  await open(page, url, 'jira-cloud', [], 'en', undefined, [one(partial, undefined, '1'), one({ links: partial.links }, undefined, '2')]);
  await summary(page);
  await expect(missing(page).filter({ hasText: 'Additional data of 1 item' })).toHaveCount(1);
  await back(page);
  await page.locator('.capture-list [role=option]').first().click();
  await expect(notes(page)).toHaveText([/^Its text was read\. Not all of its additional data is included\./]);
});

test('a partial item with no named cause keeps the note, and only it is counted', async ({ page, workspace: { url } }) => {
  await open(page, url, 'github-projects', [], 'en', undefined, [related('1', 'read', 'unknown', 'observed'),
    one({ coverage: 'partial' }, [seen('title', 'Item 2'), seen('body', 'Text.')], '2')]);
  await summary(page);
  await expect(missing(page).filter({ hasText: 'Additional data of 1 item' })).toHaveCount(1);
  await back(page);
  await option(page, 'Item 1').click();
  await expect(notes(page)).toHaveText(['Relations not read: parent']);
  await back(page);
  await option(page, 'Item 2').click();
  await expect(notes(page)).toHaveText([/^Its text was read\. Not all of its additional data is included\./]);
});

test('a card without access keeps its own text, with one line for its relations', async ({ page, workspace: { url } }) => {
  await open(page, url, 'github-projects', [], 'es', undefined, [{ ...item('PVTI_hidden', undefined,
    [gap('content-id', 'forbidden'), gap('body', 'forbidden')]), coverage: 'unknown', parent: { coverage: 'forbidden' },
    links: { coverage: 'unknown', entries: [] } }]);
  await page.locator('.capture-list [role=option]').first().click();
  await expect(notes(page)).toHaveText([/^El proveedor no entregó el contenido/, 'Relaciones no leídas: elemento principal (sin permiso), otros enlaces']);
});

test('a title that was not received says so, and its field is shown', async ({ page, workspace: { url } }) => {
  await open(page, url, 'jira-cloud', [], 'en', undefined, [item('10001', undefined, [gap('title', 'unknown')], ['10002', '10003']),
    item('10002', undefined, [gap('title', 'forbidden')]), item('10003', undefined, [gap('title', 'absent')])]);
  const options = page.locator('.capture-list [role=option] strong');
  await expect(options).toHaveText(['Title not read 1', 'Title not read 2', 'Item without a title']);
  await page.locator('.capture-list [role=option]').first().click();
  await expect(page.locator('.capture-item h2')).toHaveText('Title not read 1');
  await expect(trigger(page, 'Title, Not received')).toBeVisible();
  await expect(page.locator('.capture-item > p.fine').filter({ hasText: 'Depends on' })).toHaveText('Depends on Title not read 2, Item without a title');
  expect(await page.locator('.capture-workspace').innerText()).not.toMatch(/1000\d/);
});

test('an Azure item without a key is named by its number', async ({ page, workspace: { url } }) => {
  await open(page, url, 'azure-devops', [], 'en', undefined, [item('101', '101', [seen('title', 'Hold a booking')], ['205']),
    item('205', undefined, [gap('title', 'unknown')])]);
  await openItem(page);
  await page.locator('.capture-item').getByRole('button', { name: '#205', exact: true }).click();
  await expect(page.locator('.capture-item h2')).toHaveText('#205');
});

test('an outside parent is named without its identifier', async ({ page, workspace: { url } }) => {
  await open(page, url, 'jira-cloud', [], 'en', undefined, [one({ parent: { coverage: 'observed', id: '10777' } }, undefined, 'LAB-1')]);
  await openItem(page);
  const line = page.locator('.capture-item > p.fine').filter({ hasText: 'Part of' });
  await expect(line).toHaveText('Part of Item outside this capture');
  await trigger(page, 'Item outside this capture').click();
  await expect(line.locator('.hint-card code')).toHaveText('10777');
});

test('a Project field with an empty name is an unnamed field, and a very long name does not overflow', async ({ page, workspace: { url } }) => {
  const name = 'N'.repeat(400);
  await open(page, url, 'github-projects', [project('PVTF_empty', '', 'One'), project('PVTF_long', name, 'Two')]);
  await openItem(page);
  await expect(trigger(page, 'Unnamed field')).toBeVisible();
  await noOverflow(page);
  await trigger(page, name).click();
  const card = page.locator('.hint-card:popover-open');
  expect(await card.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
});

test('a missing technical field marks the closed section', async ({ page, workspace: { url } }) => {
  await open(page, url, 'github-projects', [seen('project-item-type', 'ISSUE'), gap('project-archived', 'unknown'), seen('body', 'Text.')]);
  await openItem(page);
  const summary = page.locator('.capture-technical summary');
  await expect(page.locator('.capture-technical')).not.toHaveAttribute('open');
  await expect(summary).toHaveText(/Technical data\s+Not received/);
  await expect(summary.locator('svg')).toHaveCount(1);
});

// Every identifier that a capture can hold, in each place where the view could print it.
const rich: Record<Provider, { items: Item[]; secrets: string[] }> = {
  'azure-devops': {
    items: [item('1', '1', [seen('title', 'Hold a booking'), seen('body', 'Text.'), gap('format:body', 'unknown'),
      gap('Microsoft.VSTS.Common.AcceptanceCriteria', 'unknown'), gap('System.History', 'unsupported'), gap('Custom.Risk', 'forbidden')], ['999'])],
    secrets: [guid, 'Microsoft.VSTS', 'System.History', 'Custom.Risk', 'format:'],
  },
  'jira-cloud': {
    items: [item('10101', 'LAB-1', [seen('title', 'Hold a booking'), gap('customfield_12345', 'unknown'), seen('customfield_22222', 'Text.')], ['10998', '10999']),
      item('10102', undefined, [seen('body', 'Text.')], ['10101'])],
    secrets: ['10101', '10102', '10998', '10999', '10000', 'customfield_'],
  },
  'github-projects': {
    items: [item('PVTI_lAHOfirst', 'lab/booking#1', [seen('project-item-type', 'ISSUE'), seen('content-id', 'I_kwDOfirst'), gap('project-archived', 'unknown'),
      seen('title', 'Hold a booking'), seen('state', 'OPEN'), project(long, 'State', 'Ready'), gap('project-field:PVTF_unnamed', 'unsupported')],
    ['PVTI_lAHOoutside', 'PVTI_lAHOother']),
      item('PVTI_lAHOdraft', undefined, [seen('project-item-type', 'DRAFT_ISSUE'), seen('body', 'Text.')], ['PVTI_lAHOfirst']),
      { ...item('PVTI_lAHOhidden', undefined, [gap('content-id', 'forbidden'), gap('body', 'forbidden'), gap('title', 'forbidden')]), coverage: 'unknown' }],
    secrets: ['PVT', 'I_kwDO', 'content-id', 'project-item-type', 'project-archived', 'project-field', 'format:'],
  },
};
for (const provider of Object.keys(rich) as Provider[]) for (const language of ['en', 'es']) {
  test(`${provider} shows no identifier outside Evidence as text (${language})`, async ({ page, workspace: { url } }) => {
    const { items, secrets } = rich[provider];
    // The Jira capture is named by a key, so its scope is readable.
    await open(page, url, provider, [], language, undefined, items);
    const narrow = page.viewportSize()!.width <= 760;
    const clean = async (place: string) => {
      const text = await page.locator('.capture-workspace').evaluate(root => {
        const raw = root.querySelector<HTMLElement>('.capture-raw');
        if (raw) raw.style.display = 'none';
        const shown = (root as HTMLElement).innerText;
        if (raw) raw.style.display = '';
        // What a screen reader is told of a control is visible text too.
        return [shown, ...[...root.querySelectorAll('[aria-label]')].map(element => element.getAttribute('aria-label'))].join('\n');
      });
      for (const secret of [...secrets, 'ab12ab12']) expect(text, `${place}: ${secret}`).not.toContain(secret);
    };
    await clean('list');
    if (narrow) await page.locator('.capture-summary-row').click();
    await clean('summary');
    for (let index = 0; index < items.length; index++) {
      if (narrow) await page.locator('.capture-steps button').first().click();
      await page.locator('.capture-list [role=option]').nth(index).click();
      await page.locator('.capture-item details').evaluateAll(all => all.forEach(element => { (element as HTMLDetailsElement).open = true; }));
      await clean('item ' + index);
      await noOverflow(page);
    }
  });
}

test('the card data of GitHub is named for people, and the content identifier is in its card', async ({ page, workspace: { url } }) => {
  await open(page, url, 'github-projects');
  await openItem(page);
  await page.locator('.capture-technical summary').click();
  const technical = page.locator('.capture-technical');
  expect(await technical.innerText()).not.toMatch(/content-id|project-item-type|I_kwDO/);
  await trigger(page, 'Content identifier').click();
  await expect(technical.locator('.hint-card:popover-open')).toContainText('I_kwDOAbc123');
});

test('a resting mouse opens the card of a field and Evidence as text keeps every identifier', async ({ page, workspace: { url } }, info) => {
  test.skip(info.project.name.endsWith('-375'), 'a phone has no mouse');
  await open(page, url, 'azure-devops');
  await openItem(page);
  const button = trigger(page, 'Description');
  await button.focus();
  await page.waitForTimeout(300);
  await expect(page.locator('.hint-card:popover-open')).toHaveCount(0);
  await button.hover();
  await expect(page.locator('.hint-card:popover-open')).toContainText('body');
  await page.mouse.move(2, 2);
  await expect(page.locator('.hint-card:popover-open')).toHaveCount(0);
  await page.locator('.capture-raw summary').click();
  await expect(page.locator('.capture-raw pre')).toContainText('"body"');
  await expect(page.locator('.capture-raw pre')).toContainText('999');
});

test.describe('by touch', () => {
  test.use({ hasTouch: true });
  test('a field label opens and closes its card with a tap', async ({ page, workspace: { url } }) => {
    await open(page, url, 'jira-cloud');
    await openItem(page);
    const button = trigger(page, 'Acceptance criteria, Not received');
    await button.tap();
    await expect(page.locator('.hint-card:popover-open')).toContainText('customfield_12345');
    await button.tap();
    await expect(page.locator('.hint-card:popover-open')).toHaveCount(0);
  });
});

test('the help beside Fields explains the new view', async ({ page, workspace: { url } }) => {
  await open(page, url, 'azure-devops');
  await openItem(page);
  await page.getByRole('button', { name: 'More information: How to read the fields' }).click();
  await expect(page.locator('.hint-card:popover-open')).toContainText('A field with no mark was read.');
});

test('the marks and the cards are written in Spanish too', async ({ page, workspace: { url } }) => {
  await open(page, url, 'azure-devops', undefined, 'es');
  await page.locator('.capture-list [role=option]').first().click();
  await expect(page.locator('.capture-item').getByText('Leído', { exact: true })).toHaveCount(0);
  await trigger(page, 'Criterios de aceptación, No recibido').click();
  const card = page.locator('.hint-card:popover-open');
  await expect(card).toContainText('Campo de Azure DevOps');
  await expect(card).toContainText('El proveedor no envió este valor.');
  await expect(page.locator('.capture-item .item-note')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(trigger(page, 'Campo sin nombre 3, Vacío')).toBeVisible();
  await noOverflow(page);
});

// A narrow view shows the list, the summary and an item one at a time.
async function showSummary(page: Page) {
  if (!await page.locator('.reading-summary').isVisible()) await page.locator('.capture-summary-row').click();
  await expect(page.locator('.reading-summary')).toBeVisible();
}
async function showList(page: Page) {
  if (!await page.locator('.capture-list').isVisible()) await page.locator('.capture-steps button').first().click();
  await expect(page.locator('.capture-list')).toBeVisible();
}

test('an imported capture shows the hierarchy, what was not read under its parent, repro steps and missing Project fields', async ({ page, workspace: { url } }) => {
  const child = (id: string, parent: string, title: string, fields: Field[]): Item =>
    ({ ...item(id, id, [seen('title', title), ...fields]), parent: { coverage: 'observed', id: parent } });
  const bug = child('2', '1', 'Double charge', [gap('body', 'absent'), seen('Microsoft.VSTS.TCM.ReproSteps', 'Pay twice.')]);
  const story = item('1', '1', [seen('title', 'Hold a booking'), seen('body', 'The guest keeps the room.')]);
  await open(page, url, 'azure-devops', [], 'en', undefined, [bug, story]);
  await expect(page.locator('.capture-list [role=option] strong')).toHaveText(['Hold a booking', 'Double charge']);
  await expect(page.locator('.capture-filters')).toHaveCount(0);
  await showSummary(page);
  await expect(page.locator('.reading-summary')).not.toContainText('without a description');
  await showList(page);
  await page.locator('.capture-list [role=option]').nth(1).click();
  await expect(trigger(page, 'Repro steps')).toBeVisible();
  await expect(rows(page).filter({ hasText: 'Repro steps' })).toContainText('Pay twice.');
  await trigger(page, 'Repro steps').click();
  await expect(page.locator('.hint-card:popover-open code')).toHaveText('Microsoft.VSTS.TCM.ReproSteps');
});

test('Project fields that did not arrive are one marked row, said once when no item has them', async ({ page, workspace: { url } }) => {
  const card = (id: string, title: string) => item(id, 'lab/booking#' + id, [seen('title', title), seen('body', 'Text'), gap('project-fields', 'unknown')]);
  await open(page, url, 'github-projects', [], 'en', undefined, [card('1', 'Hold a booking')]);
  await openItem(page);
  await expect(trigger(page, 'Other Project fields, Not received')).toBeVisible();
  await expect(page.locator('.capture-item')).not.toContainText('Unnamed field');
  await showList(page);
  await expect(captureCard(page)).toContainText('Content read');
  await open(page, url, 'github-projects', [], 'en', undefined, [card('1', 'Hold a booking'), card('2', 'Charge a booking')]);
  await showSummary(page);
  await expect(page.locator('.reading-summary')).toContainText('Other Project fields not received in any item');
  await showList(page);
  await expect(captureCard(page)).toContainText('Content read');
  await page.locator('.capture-list [role=option]').first().click();
  await expect(page.locator('.capture-item')).not.toContainText('Other Project fields');
});

test('what was not read is counted under its parent and in the summary', async ({ page, workspace: { url } }) => {
  await page.goto(url + '?lang=en');
  const parent = item('1', '1', [seen('title', 'Hold a booking'), seen('body', 'Text')]);
  const snapshot: SourceSnapshotV1 = { schemaVersion: '1.1', milestones: { coverage: 'unknown', entries: [] }, origin: 'synthetic', mode: 'external-only', language: 'en',
    scope: 'Lab\\Booking', source: { provider: 'azure-devops', origin: 'https://dev.azure.com', projectId: guid }, capturedAt: '2026-12-31T10:00:00Z',
    revision: { kind: 'sha256', value: 'ab12'.repeat(16) }, coverage: 'partial', items: [parent],
    unread: [{ reason: 'type-not-mapped', type: { name: 'Risk' }, count: 2, itemIds: ['7', '8'], parents: [{ coverage: 'observed', id: '1', itemIds: ['7', '8'] }] }] };
  await page.getByRole('button', { name: 'Sources', exact: true }).click();
  await page.locator('[data-source-option="snapshot"]').click();
  await page.locator('.lifecycle-snapshot input[type=file]').setInputFiles({ name: 'capture.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(snapshot)) });
  await expect(page.locator('.capture-list [role=option]')).toContainText('Not read: Risk · 2');
  await showSummary(page);
  await expect(page.locator('.reading-summary')).toContainText('Risk · 2');
  await expect(page.locator('.reading-summary').getByRole('heading', { name: 'Types not read' })).toHaveCount(1);
  await expect(page.locator('.reading-summary .type-list li')).toHaveText(['Risk · 2']);
  await expect(page.locator('.reading-summary').getByRole('combobox')).toHaveCount(0);
  await expect(page.locator('.reading-summary select')).toHaveCount(0);
  await noOverflow(page);
});

test('the list says under the key what was not read, and an unread item is named by its key', async ({ page, workspace: { url } }) => {
  await page.goto(url + '?lang=en');
  const story: Item = { ...item('10001', 'LAB-1', [seen('title', 'Hold a booking'), seen('body', 'Text')], ['10002']), parent: { coverage: 'observed', id: '10002' } };
  const other: Item = { ...item('10003', 'LAB-3', [seen('title', 'Charge a booking'), seen('body', 'Text')]), parent: { coverage: 'observed', id: '10999' } };
  const parent = item('10004', 'LAB-4', [seen('title', 'Refunds'), seen('body', 'Text')]);
  const snapshot: SourceSnapshotV1 = { schemaVersion: '1.1', milestones: { coverage: 'unknown', entries: [] }, origin: 'synthetic', mode: 'external-only', language: 'en',
    scope: '10000', source: { provider: 'jira-cloud', origin: 'https://lab.atlassian.net', projectId: '10000' }, capturedAt: '2026-12-31T10:00:00Z',
    revision: { kind: 'sha256', value: 'ab12'.repeat(16) }, coverage: 'partial', items: [story, other, parent],
    unread: [{ reason: 'type-not-mapped', type: { name: 'Spike' }, count: 2, itemIds: ['10002', '10005'], keys: [{ id: '10002', key: 'LAB-2' }, { id: '10005', key: 'LAB-5' }],
      parents: [{ coverage: 'observed', id: '10004', itemIds: ['10005'] }] }] };
  await page.getByRole('button', { name: 'Sources', exact: true }).click();
  await page.locator('[data-source-option="snapshot"]').click();
  await page.locator('.lifecycle-snapshot input[type=file]').setInputFiles({ name: 'capture.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(snapshot)) });
  await expect(page.locator('.capture-workspace')).toBeVisible();
  await showList(page);
  const row = (name: string) => page.locator('.capture-list [role=option]').filter({ hasText: name });
  const top = async (locator: Locator) => (await locator.boundingBox())!.y;
  expect(await top(row('Refunds').getByText('Not read: Spike · 1'))).toBeGreaterThan(await top(row('Refunds').getByText('LAB-4')));
  expect(await top(row('Charge a booking').getByText('Parent not read'))).toBeGreaterThan(await top(row('Charge a booking').getByText('LAB-3')));
  await row('Hold a booking').click();
  const detail = page.locator('.capture-item');
  await expect(detail).toContainText('Part of LAB-2');
  await expect(detail).toContainText('Depends on LAB-2');
  await expect(page.locator('.capture-workspace')).not.toContainText('10002', { useInnerText: true });
});

const imported = async (page: Page, url: string, items: Item[], unread: SourceSnapshotV1['unread'] = []) => {
  await page.goto(url + '?lang=en');
  const snapshot: SourceSnapshotV1 = { schemaVersion: '1.1', milestones: { coverage: 'unknown', entries: [] }, origin: 'synthetic', mode: 'external-only', language: 'en',
    scope: 'Lab\\Booking', source: { provider: 'azure-devops', origin: 'https://dev.azure.com', projectId: guid }, capturedAt: '2026-12-31T10:00:00Z',
    revision: { kind: 'sha256', value: 'ab12'.repeat(16) }, coverage: 'partial', items, unread };
  await page.getByRole('button', { name: 'Sources', exact: true }).click();
  await page.locator('[data-source-option="snapshot"]').click();
  await page.locator('.lifecycle-snapshot input[type=file]').setInputFiles({ name: 'capture.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(snapshot)) });
  await expect(page.locator('.capture-workspace')).toBeVisible();
  await showList(page);
};
const child = (id: string, title: string, parent: Item['parent']): Item => ({ ...item(id, id, [seen('title', title), seen('body', 'Text')]), parent,
  ...(parent?.coverage === 'unknown' && { coverage: 'partial' }) });

test('a parent not read and another outside the capture are still said', async ({ page, workspace: { url } }) => {
  await imported(page, url, [child('1', 'Hold a booking', { coverage: 'unknown' }), child('2', 'Charge a booking', { coverage: 'observed', id: '99' })]);
  await expect(page.locator('.capture-workspace').getByText('Parent not read in any item')).toHaveCount(1);
});

test('what was not read without a type says that none was sent', async ({ page, workspace: { url } }) => {
  await imported(page, url, [child('1', 'Hold a booking', { coverage: 'absent' })],
    [{ reason: 'type-not-mapped', count: 2, itemIds: ['7', '8'], parents: [{ coverage: 'observed', id: '1', itemIds: ['7', '8'] }] }]);
  await expect(page.locator('.capture-list [role=option] .below')).toHaveText('Not read: type not sent by the provider · 2');
});
