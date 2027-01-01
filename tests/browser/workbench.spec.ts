import { expect, type Locator, type Page, type Route } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { startServer, type Preselection } from '../../src/node/server.js';
import { bindWorkspace } from '../../src/node/scoped-review.js';
import { markdownReport } from '../../src/core/report.js';
import { PRODUCT_VERSION } from '../../src/version.js';
import { presentation } from '../../src/core/presentation.js';
import { t } from '../../src/core/i18n.js';

import { test } from './workspace-fixture.js';

async function chooseWorkbenchSource(page: Page, source: string) {
  const sources = page.locator('.sources-page');
  if (!(await sources.isVisible())) await page.getByRole('navigation').first()
    .getByRole('button', { name: /^(Sources|Fuentes)$/ }).click();
  await sources.locator(`[data-source-option="${source}"]`).click();
}

/** Refresh of the local work tree. The source card shows a shorter text under the same name. */
function reloadButton(page: Page, es = false) {
  return page.getByRole('button', { name: es ? 'Actualizar proyecto local' : 'Refresh local workspace', exact: true });
}
/** A row of the document list, by feature ID or document path. */
function row(page: Page, title: string) {
  return page.getByRole('treeitem').and(page.getByTitle(title, { exact: true }));
}
/** The row for everything, or for what the branch changes. */
function wideRow(page: Page, name: string) {
  return page.locator('.source-panel').getByRole('button', { name: new RegExp('^' + name) });
}

for (const es of [false, true]) {
  test(`${es ? 'ES' : 'EN'} retains guided authoring across views and protects the generated draft`, async ({ page, workspace }) => {
    await page.goto(workspace.url);
    if (es) await page.getByRole('button', { name: 'Switch to Spanish', exact: true }).click();
    const build = page.getByRole('button', { name: es ? 'Crear una spec' : 'Build a spec', exact: true });
    const analyze = page.getByRole('button', { name: es ? 'Analizar' : 'Analyze', exact: true });
    const name = page.getByRole('textbox', { name: es ? 'Nombre del proyecto' : 'Project name' });
    const purpose = page.getByRole('textbox', { name: es ? '¿Qué problema resuelve?' : 'What problem does it solve?' });
    const behavior = page.getByRole('textbox', { name: es ? '¿Qué debe hacer?' : 'What must it do?' });
    const next = page.getByRole('button', { name: es ? 'Siguiente' : 'Continue', exact: true });
    const title = es ? 'Reservas' : 'Bookings';
    const obligation = es ? 'El sistema DEBE registrar la reserva.' : 'The system MUST record the booking.';
    await build.click();
    await name.fill(title);
    await purpose.fill(es ? 'Reservar una sala.' : 'Book a room.');
    await next.click();
    await behavior.fill(obligation);
    await analyze.click();
    await build.click();
    await expect(behavior).toHaveValue(obligation);
    await next.click();
    await next.click();
    await page.getByRole('button', { name: es ? 'Crear y analizar borrador' : 'Create and analyze draft' }).click();
    const editor = page.getByRole('textbox', { name: es ? 'Editor del texto del documento' : 'Document text editor' });
    await expect(editor).toHaveValue(new RegExp(obligation));
    await expect(editor).toHaveValue(/NEEDS CLARIFICATION/);

    await chooseWorkbenchSource(page, 'repository');
    const load = reloadButton(page, es);
    let confirmed = false;
    page.once('dialog', async dialog => { confirmed = dialog.type() === 'confirm'; await dialog.dismiss(); });
    await load.click();
    await expect.poll(() => confirmed).toBe(true);
    await analyze.click();
    await expect(editor).toHaveValue(new RegExp(obligation));

    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: es ? '↓ Documentos' : '↓ Documents', exact: true }).click();
    const archive = unzipSync(await readFile(await (await download).path()));
    expect(Object.keys(archive).sort()).toEqual(['plan.md', 'spec.md', 'tasks.md'].map(file => `specs/${title.toLowerCase()}/${file}`));
    for (const bytes of Object.values(archive)) expect(strFromU8(bytes)).toContain('FR-001');
    const target = join(workspace.root, 'specs', title.toLowerCase());
    await mkdir(target, { recursive: true });
    await writeFile(join(target, 'spec.md'), 'Existing file\n');
    await page.getByRole('button', { name: es ? 'Guardar como archivos nuevos' : 'Save as new files' }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(editor).toHaveValue(new RegExp(obligation));
    expect(await readFile(join(target, 'spec.md'), 'utf8')).toBe('Existing file\n');

    const other = join(workspace.root, 'specs', 'other');
    await mkdir(other, { recursive: true });
    const otherSource = es ? 'FR-009: El sistema DEBE ser rápido.\n' : 'FR-009: The system MUST be fast.\n';
    await writeFile(join(other, 'spec.md'), otherSource);
    await chooseWorkbenchSource(page, 'repository');
    page.once('dialog', dialog => dialog.accept());
    await load.click();
    await expect(wideRow(page, es ? 'Todos los documentos' : 'All documents')).toHaveAttribute('aria-current', 'true');
    await row(page, 'specs/other').click();
    await expect(row(page, 'specs/other')).toHaveAttribute('aria-selected', 'true');
    await expect(editor).toHaveValue(otherSource);
    const finding = page.getByRole('button').filter({ hasText: es ? 'Expresión sin límite:' : 'Unbounded wording:' });
    await expect(finding).toContainText('specs/other/spec.md:1');
    const scopedDownload = page.waitForEvent('download');
    await page.getByRole('button', { name: es ? '↓ Documentos' : '↓ Documents', exact: true }).click();
    const scopedArchive = unzipSync(await readFile(await (await scopedDownload).path()));
    expect(Object.keys(scopedArchive)).toEqual(['specs/other/spec.md']);
    expect(strFromU8(scopedArchive['specs/other/spec.md'])).toBe(otherSource);
  });

  test(`${es ? 'ES' : 'EN'} E1.2 clarification is read-only and follows the selected source revision`, async ({ page, workspace }) => {
    const source = es
      ? '# Avisos\n\nFR-021: El aviso DEBE desaparecer cuando sea necesario.\nFR-022: El importador DEBE usar el perfil «rápido».\n'
      : '# Notices\n\nFR-021: The notice MUST disappear as needed.\nFR-022: The importer MUST use the preset “fast”.\n';
    const writes: string[] = [];
    page.on('request', request => {
      if (request.method() === 'POST') writes.push(request.url());
    });
    await page.goto(workspace.url);
    if (es) await page.getByRole('button', { name: 'Switch to Spanish', exact: true }).click();
    await chooseWorkbenchSource(page, 'files');
    const chooser = page.waitForEvent('filechooser');
    await page.locator('.sources-detail').getByRole('button', { name: t(es ? 'es' : 'en', 'ui.source.import'), exact: true }).click();
    await (await chooser).setFiles({ name: 'spec.md', mimeType: 'text/markdown', buffer: Buffer.from(source) });
    const trigger = page.getByRole('button').filter({ hasText: /(?:Unbounded wording|Expresión sin límite):.*(?:as needed|cuando sea necesario)/ });
    await trigger.focus();
    await page.keyboard.press('Enter');
    const editor = page.getByRole('textbox', { name: es ? 'Editor del texto del documento' : 'Document text editor' });
    const wording = page.getByRole('textbox', { name: es ? 'Texto propuesto' : 'Proposed replacement' });
    const question = page.getByRole('heading', { name: es ? 'Pregunta de aclaración' : 'Clarification question', exact: true });
    await expect(question).toBeVisible();
    await expect(page.getByText(es ? '¿Qué evento o condición debe hacer que desaparezca?'
      : 'What event or condition should make it disappear?', { exact: true })).toBeVisible();
    await expect(editor).toHaveValue(source);
    await expect(wording).toHaveValue(source.split('\n')[2]);

    await page.getByRole('button').filter({ hasText: /(?:Unbounded wording|Expresión sin límite):.*(?:fast|rápido)/ }).click();
    const abstention = page.getByRole('heading', { name: es ? 'Sin pregunta de aclaración' : 'No clarification question', exact: true });
    await expect(abstention).toBeVisible();
    await expect(question).toHaveCount(0);
    await expect(editor).toHaveValue(source);
    await editor.fill(source + '\n' + (es ? 'Comentario.' : 'Comment.'));
    await expect(abstention).toHaveCount(0);
    expect(writes).toEqual([]);
  });

  test(`${es ? 'ES' : 'EN'} import, evidence, reject, accept, reanalyze, export and undo`, async ({ page, workspace, browserName }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    const external: string[] = [];
    await page.route('**/*', route => {
      if (!route.request().url().startsWith(workspace.url)) { external.push(route.request().url()); return route.abort(); }
      return route.continue();
    });
    const source = es ? '# Reservas\n\nFR-001: El sistema DEBE ser rápido.\n' : '# Booking\n\nFR-001: The system MUST be fast.\n';
    const replacement = es ? 'FR-001: El sistema DEBE ser [NEEDS CLARIFICATION: definir rápido].' : 'FR-001: The system MUST be [NEEDS CLARIFICATION: define fast].';
    await page.goto(workspace.url);
    // WebKit on macOS uses Option+Tab for full keyboard access. See
    // https://github.com/microsoft/playwright/issues/5609
    const tabKey = browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab';
    await expect(page.getByRole('link', { name: /^SpecTorque/ })).toBeVisible();
    await page.keyboard.press(tabKey);
    await expect(page.getByRole('link', { name: /^SpecTorque/ })).toBeFocused();
    await page.keyboard.press(tabKey);
    await expect(page.getByRole('button', { name: 'Switch to Spanish', exact: true })).toBeFocused();
    if (es) await page.getByRole('button', { name: 'Switch to Spanish', exact: true }).click();
    await chooseWorkbenchSource(page, 'files');
    const chooser = page.waitForEvent('filechooser');
    await page.locator('.sources-detail').getByRole('button', { name: t(es ? 'es' : 'en', 'ui.source.import'), exact: true }).click();
    await (await chooser).setFiles({ name: 'spec.md', mimeType: 'text/markdown', buffer: Buffer.from(source) });
    const finding = page.getByRole('button').filter({ hasText: es ? 'Expresión sin límite:' : 'Unbounded wording:' });
    await expect(finding).toHaveCount(1);
    // Enter activates the finding and moves focus to the exact source line.
    await finding.focus();
    await page.keyboard.press('Enter');
    const editor = page.getByRole('textbox', { name: es ? 'Editor del texto del documento' : 'Document text editor' });
    await expect(editor).toBeFocused();
    expect(await editor.evaluate((node: HTMLTextAreaElement) => node.value.slice(node.selectionStart, node.selectionEnd))).toBe(source.trim().split('\n').at(-1));
    const wording = page.getByRole('textbox', { name: es ? 'Texto propuesto' : 'Proposed replacement' });
    await wording.fill(replacement);
    const review = page.getByRole('button', { name: es ? 'Revisar diferencia' : 'Review difference', exact: true });
    const difference = page.getByRole('heading', { name: es ? 'Cambio propuesto' : 'Proposed change' });
    await review.click();
    await expect(difference).toBeFocused();
    await page.getByRole('button', { name: es ? 'Evolución' : 'History', exact: true }).click();
    await page.getByRole('button', { name: es ? 'Analizar' : 'Analyze', exact: true }).click();
    await expect(wording).toHaveValue(replacement);
    await expect(difference).toBeFocused();
    await page.getByRole('button', { name: es ? 'Rechazar' : 'Reject', exact: true }).click();
    await expect(review).toBeFocused();
    await expect(editor).toHaveValue(source);
    await review.click();
    await page.getByRole('button', { name: es ? 'Aceptar cambio' : 'Accept change', exact: true }).click();
    await expect(editor).toHaveValue(source.replace(source.trim().split('\n').at(-1)!, replacement));
    await expect(page.getByRole('heading', { name: es ? 'Texto del documento' : 'Document text', exact: true })).toBeFocused();
    await expect(finding).toHaveCount(0);
    // #188: the metric counts recognized markers, singular for one.
    await expect(page.locator('.metrics-strip')).toContainText(es ? '1 marcador de decisión reconocido' : '1 recognized decision marker');
    await page.getByRole('button', { name: es ? 'Decisiones' : 'Decisions', exact: true }).click();
    await expect(page.getByRole('button').filter({ hasText: 'spec.md:3' })).toHaveCount(1);
    const reportDownload = page.waitForEvent('download');
    await page.getByRole('button', { name: '↓ JSON', exact: true }).click();
    const report = JSON.parse(await readFile(await (await reportDownload).path(), 'utf8'));
    expect(report.practices).toHaveLength(40);
    expect(report.summary.score).toBeNull();
    expect(report.decisions[0]).toMatchObject({ path: 'spec.md', line: 3 });
    const markdownDownload = page.waitForEvent('download');
    await page.getByRole('button', { name: es ? '↓ Informe' : '↓ Report', exact: true }).click();
    expect(await readFile(await (await markdownDownload).path(), 'utf8')).toBe(markdownReport(report));
    await expect(page.getByRole('button', { name: es ? '↓ Insignia' : '↓ Badge', exact: true })).toHaveCount(0);
    const archiveDownload = page.waitForEvent('download');
    await page.getByRole('button', { name: es ? '↓ Documentos' : '↓ Documents', exact: true }).click();
    const archive = unzipSync(await readFile(await (await archiveDownload).path()));
    expect(strFromU8(archive['spec.md'])).toContain(replacement);
    const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(accessibility.violations).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.getByRole('button', { name: es ? 'Deshacer' : 'Undo', exact: true }).click();
    await expect(editor).toHaveValue(source);
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
  });
}

// #166: VS Code opens the workbench with ?lang=<editor language>; the toggle still switches it.
test('the workbench opens in the language a host asks for with ?lang=es, and its toggle switches back', async ({ page, workspace }) => {
  await mkdir(join(workspace.root, 'specs', 'booking'), { recursive: true });
  await writeFile(join(workspace.root, 'specs', 'booking', 'spec.md'), 'FR-001: The system MUST be fast.\n');
  // The served page already names the requested language, before any script runs, so a host that reads it
  // as soon as the frame loads never sees English (O1, 0.5.0 requalification).
  expect(await (await page.request.get(workspace.url + '/?lang=es')).text()).toContain('<html lang="es">');
  expect(await (await page.request.get(workspace.url + '/index.html?lang=es')).text()).toContain('<html lang="es">');
  expect(await (await page.request.get(workspace.url + '/?lang=fr')).text()).toContain('<html lang="en">');
  expect(await (await page.request.get(workspace.url + '/')).text()).toContain('<html lang="en">');
  await page.goto(workspace.url + '/?lang=es');
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await expect(page.getByRole('button').filter({ hasText: 'Expresión sin límite: «fast».' })).toBeVisible();
  await page.getByRole('button', { name: 'Cambiar a inglés', exact: true }).click();
  await expect(page.getByRole('button').filter({ hasText: 'Unbounded wording: “fast”.' })).toBeVisible();
  await page.goto(workspace.url);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('reviewed disk writes reject stale sources and undo preserves external changes', async ({ page, workspace }) => {
  const dir = join(workspace.root, 'specs', 'booking');
  await mkdir(dir, { recursive: true });
  const path = join(dir, 'spec.md');
  const source = 'FR-001: The system MUST be fast.\n';
  await writeFile(path, source);
  await page.goto(workspace.url);
  // The workbench loads the served work tree on connect.
  await expect(page.getByRole('textbox', { name: 'Document text editor' })).toHaveValue(source);
  await page.getByRole('button').filter({ hasText: 'Unbounded wording:' }).click();
  const replacement = 'FR-001: The system MUST be [NEEDS CLARIFICATION: define fast].';
  await page.getByRole('textbox', { name: 'Proposed replacement' }).fill(replacement);
  await page.getByRole('button', { name: 'Review difference', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Write this change to the local workspace' }).check();
  await writeFile(path, source + 'External edit.\n');
  await page.getByRole('button', { name: 'Accept change', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Source changed');
  expect(await readFile(path, 'utf8')).toBe(source + 'External edit.\n');
  await expect(page.getByRole('textbox', { name: 'Proposed replacement' })).toHaveValue(replacement);
  page.once('dialog', dialog => dialog.accept());
  await reloadButton(page).click();
  await expect(page.getByRole('textbox', { name: 'Document text editor' })).toHaveValue(source + 'External edit.\n');
  await page.getByRole('button').filter({ hasText: 'Unbounded wording:' }).click();
  await page.getByRole('textbox', { name: 'Proposed replacement' }).fill(replacement);
  await page.getByRole('button', { name: 'Review difference', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Write this change to the local workspace' }).check();
  await page.getByRole('button', { name: 'Accept change', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Document text editor' })).toHaveValue(replacement + '\nExternal edit.\n');
  await writeFile(path, replacement + '\nLater external edit.\n');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('stale');
  expect(await readFile(path, 'utf8')).toBe(replacement + '\nLater external edit.\n');
});

test('a rejected proposal explains why next to Review difference', async ({ page, workspace }) => {
  const source = 'The system MUST be fast.\n';
  await writeFile(join(workspace.root, 'spec.md'), source);
  await page.goto(workspace.url);
  await expect(page.getByRole('textbox', { name: 'Document text editor' })).toHaveValue(source);
  await page.getByRole('button').filter({ hasText: 'Unbounded wording:' }).click();
  const review = page.locator('.review-panel');
  // Citing an undefined identifier is refused by the preservation guard; the reason must be visible where the reviewer acted.
  await review.getByRole('textbox', { name: 'Proposed replacement' }).fill('REQ-001: The system MUST be fast (see REQ-002).');
  await review.getByRole('button', { name: 'Review difference', exact: true }).click();
  const reason = review.getByRole('alert');
  await expect(reason).toContainText('Preserve existing identifiers: REQ-002 was added.');
  await expect(reason).toBeInViewport();
  await expect(page.getByRole('alert')).toHaveCount(1);
  await expect(review.getByRole('heading', { name: 'Proposed change' })).toHaveCount(0);
  // Editing the wording clears the stale reason; an accepted preview leaves none.
  await review.getByRole('textbox', { name: 'Proposed replacement' }).fill('The system MUST be [NEEDS CLARIFICATION: define fast].');
  await expect(reason).toHaveCount(0);
  await review.getByRole('button', { name: 'Review difference', exact: true }).click();
  await expect(review.getByRole('heading', { name: 'Proposed change' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(await readFile(join(workspace.root, 'spec.md'), 'utf8')).toBe(source);
});

for (const [language, source, expected] of [
  ['EN', 'FR-001: The system MUST be fast without storing card numbers.',
    'FR-001: The system MUST be fast without storing card numbers. [NEEDS CLARIFICATION: define fast]'],
  ['ES', 'FR-001: El sistema DEBE ser rápido sin guardar tarjetas.',
    'FR-001: El sistema DEBE ser rápido sin guardar tarjetas. [NEEDS CLARIFICATION: definir rápido]'],
]) {
  test(`${language} marking a clarification in a sentence with an exclusion reaches the proposed change (#445)`, async ({ page, workspace }) => {
    const es = language === 'ES';
    await writeFile(join(workspace.root, 'spec.md'), source + '\n');
    await page.goto(workspace.url);
    if (es) await page.getByRole('button', { name: 'Switch to Spanish', exact: true }).click();
    await page.getByRole('button').filter({ hasText: es ? 'Expresión sin límite:' : 'Unbounded wording:' }).click();
    const review = page.locator('.review-panel');
    await review.getByRole('button', { name: t(es ? 'es' : 'en', 'ui.review.markClarification'), exact: true }).click();
    await expect(review.getByRole('textbox', { name: t(es ? 'es' : 'en', 'ui.review.proposedReplacement') })).toHaveValue(expected);
    await review.getByRole('button', { name: t(es ? 'es' : 'en', 'ui.review.reviewDifference'), exact: true }).click();
    await expect(review.getByRole('heading', { name: t(es ? 'es' : 'en', 'ui.review.proposedChange') })).toBeVisible();
    await expect(review.getByRole('alert')).toHaveCount(0);
    await expect(review.locator('.diff ins')).toHaveText(expected);
  });
}

test('a model request replaces an earlier refusal instead of stacking alerts', async ({ page, workspace }) => {
  await writeFile(join(workspace.root, 'spec.md'), 'The system MUST be fast.\n');
  await page.goto(workspace.url);
  await page.getByRole('button').filter({ hasText: 'Unbounded wording:' }).click();
  const review = page.locator('.review-panel');
  await review.getByRole('textbox', { name: 'Proposed replacement' }).fill('REQ-001: The system MUST be fast (see REQ-002).');
  await review.getByRole('button', { name: 'Review difference', exact: true }).click();
  await expect(review.getByRole('alert')).toContainText('Preserve existing identifiers: REQ-002 was added.');
  await page.getByText('Model assistance', { exact: true }).click();
  await page.getByRole('combobox', { name: /^Model route/ }).selectOption('ollama');
  await page.getByRole('textbox', { name: 'Model', exact: true }).fill('test');
  await page.route('**/api/rewrite', route => route.fulfill({ status: 502, json: { error: 'Model unavailable.' } }));
  await page.getByRole('button', { name: 'Request proposal', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveCount(1);
  await expect(page.getByRole('alert')).toContainText('Model unavailable.');
  await expect(review.getByRole('alert')).toHaveCount(0);
});

test('connection failure preserves drafts and empty workspace remains unknown', async ({ page, workspace }) => {
  const reads: string[] = [];
  page.on('request', request => { if (request.url().includes('/api/workspace')) reads.push(request.url()); });
  const indexed = page.waitForResponse('**/api/features');
  await page.goto(workspace.url);
  await indexed;
  await expect(page.getByRole('heading', { name: 'This repository has no specifications yet' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open an example' })).toBeVisible();
  await expect(page.getByTitle('specs/booking/spec.md')).toHaveCount(0);
  expect(reads).toHaveLength(1);
  await chooseWorkbenchSource(page, 'draft');
  const source = 'FR-001: The system MUST be fast.';
  await page.getByRole('textbox', { name: 'Paste the text you want to review', exact: true }).fill(source);
  await page.getByRole('button', { name: 'Analyze text', exact: true }).click();
  await page.route('**/api/workspace', route => route.abort('failed'));
  await chooseWorkbenchSource(page, 'repository');
  await reloadButton(page).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.locator('.main-tabs').getByRole('button', { name: 'Analyze', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Document text editor' })).toHaveValue(source);
});

test('pending application excludes repeated writes and workspace mutations', async ({ page, workspace }) => {
  await writeFile(join(workspace.root, 'spec.md'), 'FR-001: The system MUST be fast.');
  await page.goto(workspace.url);
  await expect(page.getByRole('textbox', { name: 'Document text editor' })).toHaveValue('FR-001: The system MUST be fast.');
  await page.getByRole('button').filter({ hasText: 'Unbounded wording:' }).click();
  await page.getByRole('textbox', { name: 'Proposed replacement' }).fill('FR-001: The system MUST be [NEEDS CLARIFICATION: define fast].');
  await page.getByRole('button', { name: 'Review difference', exact: true }).click();
  await page.getByRole('checkbox').check();
  let releaseLoad!: () => void;
  const loadHold = new Promise<void>(done => { releaseLoad = done; });
  let loadStarted!: () => void;
  const loadEntered = new Promise<void>(done => { loadStarted = done; });
  await page.route('**/api/workspace', async route => { loadStarted(); await loadHold; await route.continue(); });
  await reloadButton(page).click();
  await loadEntered;
  let release!: () => void;
  const hold = new Promise<void>(done => { release = done; });
  let calls = 0;
  await page.route('**/api/apply', async route => { calls++; await hold; await route.continue(); });
  try {
    await page.getByRole('button', { name: 'Accept change', exact: true }).evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
    await expect(reloadButton(page)).toBeDisabled();
    await expect(page.getByRole('textbox', { name: 'Document text editor' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Accept change', exact: true })).toBeDisabled();
    expect(calls).toBe(1);
    const loaded = page.waitForResponse('**/api/workspace');
    releaseLoad(); await loaded;
    await expect(page.getByRole('button', { name: 'Accept change', exact: true })).toBeDisabled();
  } finally { releaseLoad(); release(); }
  await expect(page.getByRole('textbox', { name: 'Document text editor' })).toHaveValue('FR-001: The system MUST be [NEEDS CLARIFICATION: define fast].');
  await expect(reloadButton(page)).toBeEnabled();
  let releaseUndo!: () => void;
  const undoHold = new Promise<void>(done => { releaseUndo = done; });
  await page.route('**/api/undo', async route => { await undoHold; await route.fulfill({ status: 400, json: { error: 'Source changed: this edit is stale.' } }); });
  try {
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Document text editor' })).toBeDisabled();
    await expect(reloadButton(page)).toBeDisabled();
  } finally { releaseUndo(); }
  await expect(page.getByRole('alert')).toContainText('stale');
  await expect(page.getByRole('textbox', { name: 'Document text editor' })).toHaveValue('FR-001: The system MUST be [NEEDS CLARIFICATION: define fast].');
  await expect(reloadButton(page)).toBeEnabled();
});

test('late provider response cannot replace the newly selected document', async ({ page, workspace }) => {
  await page.goto(workspace.url);
  await chooseWorkbenchSource(page, 'draft');
  await page.getByRole('textbox', { name: 'Paste the text you want to review', exact: true }).fill('FR-001: The system MUST be fast.');
  await page.getByRole('button', { name: 'Analyze text', exact: true }).click();
  await page.getByRole('button').filter({ hasText: 'Unbounded wording:' }).click();
  await page.getByText('Model assistance', { exact: true }).click();
  await page.getByRole('combobox', { name: /^Model route/ }).selectOption('ollama');
  await page.getByRole('textbox', { name: 'Model', exact: true }).fill('test');
  let release!: () => void;
  const hold = new Promise<void>(done => { release = done; });
  await page.route('**/api/rewrite', async route => {
    await hold;
    await route.fulfill({ json: { id: 'late', path: 'spec.md', line: 1, original: 'FR-001: The system MUST be fast.', replacement: 'LATE RESPONSE', baseHash: '0'.repeat(64), reason: 'test', source: 'provider' } });
  });
  await page.getByRole('button', { name: 'Request proposal', exact: true }).click();
  await chooseWorkbenchSource(page, 'draft');
  const next = 'FR-009: The service MUST be scalable.';
  await page.getByRole('textbox', { name: 'Paste the text you want to review', exact: true }).fill(next);
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Analyze text', exact: true }).click();
  await page.getByRole('button').filter({ hasText: 'Unbounded wording:' }).click();
  const response = page.waitForResponse('**/api/rewrite');
  release(); await response;
  await expect(page.getByRole('textbox', { name: 'Proposed replacement' })).toHaveValue(next);
  await expect(page.getByRole('heading', { name: 'Proposed change', exact: true })).toHaveCount(0);
});

for (const es of [false, true]) {
  test(`${es ? 'ES' : 'EN'} Codex handoff verifies, rejects, saves and exports a scoped change`, async ({ page, workspace }) => {
    const dir = join(workspace.root, 'specs', 'booking');
    const other = join(workspace.root, 'specs', 'other');
    await mkdir(dir, { recursive: true });
    await mkdir(other, { recursive: true });
    const original = es ? 'FR-001: El sistema DEBE ser rápido.' : 'FR-001: The system MUST be fast.';
    const word = es ? 'rápido' : 'fast';
    const replacement = original.replace(word, `[NEEDS CLARIFICATION: ${es ? 'definir rápido' : 'define fast'}]`);
    const file = join(dir, 'spec.md');
    const sibling = join(other, 'spec.md');
    const content = '# Booking\r\n\n' + original + '\n';
    await writeFile(file, content);
    const siblingContent = '# Other\nFR-001: The system MUST list bookings.\n';
    await writeFile(sibling, siblingContent);
    const binding = await bindWorkspace(workspace.root);
    const view = await binding.assess('specs/booking');
    const finding = view.assessment.findings.find(item => item.evidence[0]?.text === original);
    expect(finding).toBeDefined();
    const context = { feature: view.feature, revision: view.assessment.id, findingId: finding!.id };
    const proposal = await binding.propose({ ...context, replacement });
    const review = { ...context, root: view.root, proposal };

    await page.goto(workspace.url + '/?review=1');
    if (es) await page.getByRole('button', { name: 'Switch to Spanish', exact: true }).click();
    const approve = page.getByRole('button', { name: es ? 'Aprobar y escribir en disco' : 'Approve and write to disk' });
    async function verify() {
      await page.getByRole('textbox').fill(JSON.stringify(review));
      await page.getByRole('button', { name: es ? 'Verificar revisión' : 'Verify review' }).click();
      await expect(page.getByText(replacement, { exact: true })).toBeVisible();
    }
    await verify();
    await page.getByRole('button', { name: es ? 'Rechazar cambio' : 'Reject change' }).click();
    await expect(approve).toHaveCount(0);
    await expect(page.getByRole('status')).toHaveText(es ? 'Cambio rechazado. No se escribió ningún archivo.' : 'Change rejected. No file was written.');
    await expect(page.getByRole('textbox')).toBeFocused();
    expect(await readFile(file)).toEqual(Buffer.from(content));
    await verify();
    await page.route('**/api/scoped-apply', route => route.abort('connectionrefused'));
    await approve.click();
    await expect(page.getByRole('status')).toContainText(es ? 'No se puede conectar con el workbench local. Reinícialo' : 'The local workbench is not reachable. Restart it');
    await expect(page.getByRole('status')).toContainText('?review=1');
    await page.unroute('**/api/scoped-apply');
    expect(await readFile(file)).toEqual(Buffer.from(content));
    await page.route('**/api/**', route => route.abort('connectionrefused'));
    await page.getByRole('textbox').fill(JSON.stringify(review));
    await page.getByRole('button', { name: es ? 'Verificar revisión' : 'Verify review' }).click();
    await expect(page.getByRole('status')).toContainText(es ? 'No se puede conectar con el workbench local' : 'The local workbench is not reachable');
    await page.unroute('**/api/**');
    await verify();
    const external = content + '\nExternal revision\n';
    await writeFile(file, external);
    await approve.click();
    await expect(page.getByRole('status')).toContainText('stale');
    expect(await readFile(file)).toEqual(Buffer.from(external));
    await writeFile(file, content);
    await verify();
    await approve.click();
    await expect(page.getByRole('status')).toContainText(es ? 'Cambio guardado' : 'Change saved');
    expect(await readFile(file)).toEqual(Buffer.from(content.replace(original, () => replacement)));
    expect(await readFile(sibling)).toEqual(Buffer.from(siblingContent));

    const updated = await binding.assess(view.feature!);
    expect(updated.assessment.id).not.toBe(view.assessment.id);
    expect(updated.assessment.decisions.some(item => item.path === 'specs/booking/spec.md' && item.line === 3)).toBe(true);
    await page.goto(workspace.url + '/?export=1');
    if (es) await page.getByRole('button', { name: 'Switch to Spanish', exact: true }).click();
    const selection = JSON.stringify({ root: view.root, feature: view.feature,
      revision: updated.assessment.id, createdAt: updated.assessment.createdAt });
    for (const pattern of ['**/api/scoped-export', '**/api/**']) {
      await page.getByRole('textbox').fill(selection + ' ');
      await page.getByRole('textbox').fill(selection);
      await expect(page.getByRole('status')).toHaveText('');
      await page.route(pattern, route => route.abort('connectionrefused'));
      await page.getByRole('button', { name: es ? 'Descargar JSON' : 'Download JSON' }).click();
      await expect(page.getByRole('status')).toContainText(es ? 'No se puede conectar con el workbench local' : 'The local workbench is not reachable');
      await expect(page.getByRole('status')).toContainText('?export=1');
      await page.unroute(pattern);
    }
    const reportDownload = page.waitForEvent('download');
    await page.getByRole('button', { name: es ? 'Descargar JSON' : 'Download JSON' }).click();
    expect(JSON.parse(await readFile(await (await reportDownload).path(), 'utf8'))).toEqual(updated.assessment);
    const zipDownload = page.waitForEvent('download');
    await page.getByRole('button', { name: es ? 'Descargar ZIP' : 'Download ZIP' }).click();
    const zip = unzipSync(await readFile(await (await zipDownload).path()));
    expect(Object.keys(zip)).toEqual(['specs/booking/spec.md']);
    expect(Buffer.from(zip['specs/booking/spec.md'])).toEqual(await readFile(file));
  });
}

test('large local workspaces read nothing on connect and load one feature at a time', async ({ page, workspace }) => {
  await largeTree(workspace.root);
  const reads: string[] = [];
  page.on('request', request => { if (request.url().includes('/api/workspace')) reads.push(request.url()); });
  const indexed = page.waitForResponse('**/api/features');
  await page.goto(workspace.url);
  await indexed;
  // The list holds every feature; without their text, the search looks in the names and says so.
  await expect(page.getByRole('treeitem')).toHaveCount(102);
  await expect(page.getByText('This work tree has 510 documents, more than 500 read at once. Choose a feature.')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(wideRow(page, 'All documents')).toHaveCount(0);
  expect(reads).toEqual([]);
  // A long list scrolls by itself: it never makes the page longer.
  expect(await page.locator('.document-list').evaluate(list => [list.scrollHeight > list.clientHeight, list.clientHeight < innerHeight])).toEqual([true, true]);
  await page.getByRole('searchbox', { name: 'Search by name' }).fill('042');
  await expect(page.getByRole('treeitem')).toHaveCount(1);
  await row(page, 'specs/042-feature').click();
  await expect(page.getByTitle('specs/042-feature/spec.md')).toBeVisible();
  await expect(page.getByTitle('specs/042-feature/spec.md')).toHaveAttribute('aria-current', 'true');
});

test('a large workspace with one feature reads it, since there is nothing to choose', async ({ page, workspace }) => {
  await writeFeature(workspace.root, 'specs/001-only', 'FR-001: The only system MUST be fast.\n');
  await mkdir(join(workspace.root, 'notes'));
  await Promise.all(Array.from({ length: 501 }, (_, i) => writeFile(join(workspace.root, 'notes', `plan-${i}.md`), `# Plan ${i}\n`)));
  await page.goto(workspace.url);
  await assessed(page, 'specs/001-only');
  await expect(page.getByRole('textbox', { name: 'Document text editor' })).toHaveValue(/only system/);
});

test('the planning tab stays chosen when the next source asks for a feature first', async ({ page, workspace }) => {
  await largeTree(workspace.root);
  await page.goto(workspace.url);
  await expect(page.getByRole('treeitem')).toHaveCount(102);
  await chooseWorkbenchSource(page, 'examples');
  await page.locator('.sources-detail').getByRole('button').first().click();
  await openPlanning(page);
  await chooseWorkbenchSource(page, 'repository');
  await reloadButton(page).click();
  await expect(page.getByRole('treeitem')).toHaveCount(102);
  await row(page, 'specs/042-feature').click();
  await assessed(page, 'specs/042-feature');
  await expect(page.locator('.planning')).toBeVisible();
});

async function served(root: string, preselected: string | null | Preselection, run: (url: string) => Promise<void>) {
  const { server, url } = await startServer(root, 0, preselected === null ? {} : typeof preselected === 'string' ? { feature: preselected } : preselected);
  try { await run(url); }
  finally { await new Promise<void>((done, reject) => { server.close(e => e ? reject(e) : done()); server.closeAllConnections(); }); }
}
// 102 features, 510 documents: more than one read admits.
async function largeTree(root: string) {
  await Promise.all(Array.from({ length: 102 }, async (_, i) => {
    const folder = join(root, 'specs', `${String(i + 1).padStart(3, '0')}-feature`);
    await mkdir(folder, { recursive: true });
    await Promise.all(['spec.md', 'plan.md', 'tasks.md', 'research-plan.md', 'design.md'].map(name => writeFile(join(folder, name), `# ${name}\n\n- FR-001: The system MUST confirm a booking within 2 seconds.\n`)));
  }));
}
const chooseFeature = {
  en: 'No documents loaded yet. This work tree has too many documents to read at once: choose a feature under Documents to assess it.',
  es: 'Aún no hay documentos cargados. Este proyecto tiene demasiados documentos para leerlos a la vez: elige una funcionalidad en Documentos para evaluarla.',
};
const emptyState = (page: Page, language: 'en' | 'es' = 'en') => page.locator('main.analysis').getByText(chooseFeature[language]);
const overviewRegion = (page: Page, language: 'en' | 'es' = 'en') => page.getByRole('region', { name: language === 'es' ? 'Resumen de la evaluación' : 'Assessment overview' });
async function writeFeature(root: string, id: string, text: string) {
  await mkdir(join(root, id), { recursive: true });
  await writeFile(join(root, id, 'spec.md'), text);
}

test('serve --feature opens that feature on connect without a separate artifact set', async ({ page, workspace }) => {
  await writeFile(join(workspace.root, 'AGENTS.md'), '# Agents\n\nFollow the specs.\n');
  await writeFeature(workspace.root, 'specs/001-first', 'FR-001: The first system MUST be fast.\n');
  await writeFeature(workspace.root, 'specs/066-shadow', 'FR-066: The shadow system MUST be fast.\n');
  await served(workspace.root, 'specs/066-shadow', async url => {
    await page.goto(url);
    const editor = page.getByRole('textbox', { name: 'Document text editor' });
    await expect(editor).toHaveValue('FR-066: The shadow system MUST be fast.\n');
    await expect(page.getByTitle('specs/066-shadow/spec.md')).toHaveAttribute('aria-current', 'true');
    await expect(row(page, 'specs/066-shadow')).toHaveAttribute('aria-selected', 'true');
    await expect(row(page, 'specs/001-first')).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('button', { name: 'Save as new files' })).toHaveCount(0);
    await expect(page.getByText(/^Engine \d+\.\d+\.\d+ · Rubric /)).toBeAttached();
  });
});

test('serve --changed opens every changed feature together and Reload reads the same set', async ({ page, workspace }) => {
  await writeFeature(workspace.root, 'specs/001-first', 'FR-001: The first system MUST be fast.\n');
  await writeFeature(workspace.root, 'specs/002-second', 'FR-002: The second system MUST be fast.\n');
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'init.defaultBranch=main', ...args], { cwd: workspace.root });
  git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'base');
  await writeFeature(workspace.root, 'specs/002-second', 'FR-002: The second system MUST respond within 2 seconds.\n');
  await writeFeature(workspace.root, 'specs/003-third', 'FR-003: The third system MUST be fast.\n');
  await served(workspace.root, { changed: true, base: 'HEAD' }, async url => {
    await page.goto(url);
    const files = page.locator('.document-list .nested');
    await expect(wideRow(page, 'Changed on this branch')).toHaveAttribute('aria-current', 'true');
    const listed = ['specs/002-second/spec.md', 'specs/003-third/spec.md'];
    await expect(files).toHaveCount(2);
    expect(await files.evaluateAll(buttons => buttons.map(b => b.getAttribute('title')))).toEqual(listed);
    await reloadButton(page).click();
    await expect(page.getByRole('status').filter({ hasText: 'Documents loaded.' })).toBeAttached();
    expect(await files.evaluateAll(buttons => buttons.map(b => b.getAttribute('title')))).toEqual(listed);
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
});

test('the documents are listed directly until the loaded set has several features', async ({ page, workspace }) => {
  await writeFile(join(workspace.root, 'AGENTS.md'), '# Agents\n\nFollow the specs.\n');
  await writeFeature(workspace.root, 'specs/001-first', 'FR-001: The first system MUST be fast.\n');
  await page.goto(workspace.url);
  const editor = page.getByRole('textbox', { name: 'Document text editor' });
  await expect(editor).toHaveValue('FR-001: The first system MUST be fast.\n');
  await expect(page.getByRole('treeitem')).toHaveCount(2);
  await expect(row(page, 'AGENTS.md')).toBeVisible();
  await expect(wideRow(page, 'All documents')).toHaveCount(0);
  await writeFeature(workspace.root, 'specs/002-second', 'FR-002: The second system MUST be fast.\n');
  // H92 (#92): a Spec Kit template is never listed; the set opens on the first feature's spec.
  await mkdir(join(workspace.root, '.specify', 'templates'), { recursive: true });
  await writeFile(join(workspace.root, '.specify', 'templates', 'spec-template.md'), '# Feature Specification: [FEATURE NAME]\n');
  await reloadButton(page).click();
  await expect(wideRow(page, 'All documents')).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('.document-list [aria-level="1"] strong')).toHaveText(['001-first', '002-second', 'Outside a feature']);
  await expect(page.getByTitle('specs/001-first/spec.md')).toHaveAttribute('aria-current', 'true');
  await page.getByRole('treeitem', { name: /^Outside a feature/ }).click();
  await row(page, 'AGENTS.md').click();
  await expect(editor).toHaveValue('# Agents\n\nFollow the specs.\n');
  await row(page, 'specs/002-second').click();
  await expect(editor).toHaveValue('FR-002: The second system MUST be fast.\n');
});

test('a draft written before the workbench connects is not replaced', async ({ page, workspace }) => {
  await writeFeature(workspace.root, 'specs/001-first', 'FR-001: The first system MUST be fast.\n');
  let release!: () => void;
  const held = new Promise<void>(done => { release = done; });
  await page.route('**/api/session', async route => { await held; await route.continue(); });
  const reads: string[] = [];
  page.on('request', request => { if (request.url().includes('/api/workspace')) reads.push(request.url()); });
  await page.goto(workspace.url);
  const editor = page.getByRole('textbox', { name: 'Document text editor' });
  await editor.fill('FR-900: My draft MUST stay.');
  const indexed = page.waitForResponse('**/api/features');
  release();
  await indexed;
  await expect(page.getByText('Local workspace connected')).toBeAttached();
  await expect(editor).toHaveValue('FR-900: My draft MUST stay.');
  expect(reads).toEqual([]);
});

test('pasted text written before the workbench connects is not replaced', async ({ page, workspace }) => {
  await writeFeature(workspace.root, 'specs/001-first', 'FR-001: The first system MUST be fast.\n');
  let release!: () => void;
  const held = new Promise<void>(done => { release = done; });
  await page.route('**/api/session', async route => { await held; await route.continue(); });
  const reads: string[] = [];
  page.on('request', request => { if (request.url().includes('/api/workspace')) reads.push(request.url()); });
  await page.goto(workspace.url);
  await chooseWorkbenchSource(page, 'draft');
  const draft = page.getByRole('textbox', { name: 'Paste the text you want to review', exact: true });
  await draft.fill('FR-901: My pasted draft MUST stay.');
  const indexed = page.waitForResponse('**/api/features');
  release();
  await indexed;
  await expect(page.getByText('Local workspace connected')).toBeAttached();
  await expect(draft).toHaveValue('FR-901: My pasted draft MUST stay.');
  await expect(page.getByTitle('specs/booking/spec.md')).toBeAttached();
  expect(reads).toEqual([]);
});

test('side panels collapse, resize from the keyboard and remember their state', async ({ page, workspace }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await writeFeature(workspace.root, 'specs/001-first', 'FR-001: The first system MUST be fast.\n');
  await page.goto(workspace.url);
  const editor = page.getByRole('textbox', { name: 'Document text editor' });
  await expect(editor).toHaveValue('FR-001: The first system MUST be fast.\n');
  const collapse = page.getByRole('button', { name: 'Collapse Documents', exact: true });
  await expect(collapse).toHaveAttribute('aria-expanded', 'true');
  await collapse.click();
  const expand = page.getByRole('button', { name: 'Expand Documents', exact: true });
  await expect(expand).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('button', { name: 'Import', exact: true })).toBeHidden();
  const left = await page.locator('.source-panel').boundingBox();
  expect(left!.width).toBeLessThan(80);
  const resizer = page.getByRole('separator', { name: 'Resize Document text' });
  const before = Number(await resizer.getAttribute('aria-valuenow'));
  await resizer.focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(resizer).toHaveAttribute('aria-valuenow', String(before + 32));
  await page.keyboard.press('End');
  // The widest Document text panel is a share of the window (28vw), so the analysis column keeps its room.
  const widest = String(Math.floor(1400 * 0.28));
  await expect(resizer).toHaveAttribute('aria-valuemax', widest);
  await expect(resizer).toHaveAttribute('aria-valuenow', widest);
  expect(Math.round((await page.locator('.detail-panel').boundingBox())!.width)).toBe(Number(widest));
  await page.reload();
  await expect(page.getByRole('button', { name: 'Expand Documents', exact: true })).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('separator', { name: 'Resize Document text' })).toHaveAttribute('aria-valuenow', widest);
  // Dragging the separator toward the analysis column widens Documents.
  await page.getByRole('button', { name: 'Expand Documents', exact: true }).click();
  const leftResizer = page.getByRole('separator', { name: 'Resize Documents' });
  const box = (await leftResizer.boundingBox())!;
  const start = Math.round((await page.locator('.source-panel').boundingBox())!.width);
  await expect(leftResizer).toHaveAttribute('aria-valuenow', String(start));
  await page.mouse.move(box.x + box.width / 2, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 20, box.y + 200, { steps: 4 });
  await expect(leftResizer).toHaveAttribute('aria-valuenow', String(start + 20));
  // It stops at its own share of the window (24vw).
  await page.mouse.move(box.x + box.width / 2 + 200, box.y + 200, { steps: 6 });
  await page.mouse.up();
  await expect(leftResizer).toHaveAttribute('aria-valuenow', String(Math.floor(1400 * 0.24)));
  // A narrower window never scrolls sideways, whatever width was saved.
  await page.setViewportSize({ width: 1280, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Collapse Documents', exact: true }).click();
  await page.getByRole('button', { name: 'Expand Documents', exact: true }).click();
  await expect(page.locator('#artifacts-panel-body')).toBeVisible();
  await page.getByRole('button', { name: 'Collapse Document text', exact: true }).click();
  await expect(editor).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Document text', exact: true })).toBeVisible();
});

test('the column titles share one style and baseline, and the header names the workspace', async ({ page, workspace }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await writeFeature(workspace.root, 'specs/001-first', 'FR-001: The first system MUST be fast.\n');
  await page.goto(workspace.url);
  await expect(page.getByRole('textbox', { name: 'Document text editor' })).toHaveValue('FR-001: The first system MUST be fast.\n');
  const titles = [page.getByRole('heading', { name: 'Documents', exact: true }), page.getByRole('heading', { name: 'Find where your agent would have to guess', exact: true }), page.getByRole('heading', { name: 'Document text', exact: true })];
  const boxes = await Promise.all(titles.map(title => title.evaluate(node => { const box = node.getBoundingClientRect(); const style = getComputedStyle(node); return { bottom: Math.round(box.bottom), size: style.fontSize, weight: style.fontWeight }; })));
  for (const box of boxes) expect({ size: box.size, weight: box.weight }).toEqual({ size: boxes[0].size, weight: boxes[0].weight });
  for (const box of boxes) expect(Math.abs(box.bottom - boxes[0].bottom)).toBeLessThanOrEqual(2);
  await expect(page.locator('.workspace-name strong')).toHaveText(basename(workspace.root));
});

test('the language toggle names the other language in the current one', async ({ page, workspace }) => {
  await page.goto(workspace.url);
  const toSpanish = page.getByRole('button', { name: 'Switch to Spanish', exact: true });
  await expect(toSpanish).toHaveText('Spanish');
  await expect(toSpanish).toHaveAttribute('lang', 'en');
  await toSpanish.click();
  const toEnglish = page.getByRole('button', { name: 'Cambiar a inglés', exact: true });
  await expect(toEnglish).toHaveText('Inglés');
  await expect(toEnglish).toHaveAttribute('lang', 'es');
  for (const query of ['?review=1', '?export=1']) {
    await page.goto(workspace.url + '/' + query);
    await expect(page.getByRole('button', { name: /^(Switch to Spanish|Cambiar a inglés)$/ })).toHaveText(/^(Spanish|Inglés)$/);
  }
});

test('a repository without specifications names its folder and explains each way to start', async ({ page, workspace }) => {
  await page.goto(workspace.url);
  const panel = page.locator('.empty-repository');
  await expect(panel.locator('.empty-folder')).toHaveText(/^Open folder: \S+/);
  await expect(panel.getByRole('button', { name: 'New specification', exact: true })).toHaveAccessibleDescription('Answer a few questions and get a first draft.');
  await expect(panel.getByRole('button', { name: 'Open an example', exact: true })).toHaveAccessibleDescription('See a finished review before you use your own documents.');
  await expect(panel.locator('button .source-tile svg')).toHaveCount(3);
  expect(await panel.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  await panel.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(panel).toBeHidden();
});

test('an error banner follows a language switch, and server text stays verbatim', async ({ page, workspace }) => {
  await page.goto(workspace.url);
  await expect(page.getByRole('heading', { name: 'This repository has no specifications yet' })).toBeVisible();
  // An error the interface raises is re-rendered in the new language, both ways.
  await page.locator('input[type=file][accept=".md"]').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('notes') });
  const alert = page.getByRole('alert');
  await expect(alert).toHaveText('Use Markdown files smaller than 1 MB.Dismiss');
  await page.getByRole('button', { name: 'Switch to Spanish', exact: true }).click();
  await expect(alert).toHaveText('Usa archivos Markdown de menos de 1 MB.Cerrar');
  await page.getByRole('button', { name: 'Cambiar a inglés', exact: true }).click();
  await expect(alert).toHaveText('Use Markdown files smaller than 1 MB.Dismiss');
  // So is a connection failure the interface detects itself.
  await page.route('**/api/workspace', route => route.abort('connectionrefused'));
  await reloadButton(page).click();
  await expect(alert).toContainText('The local workbench is not reachable.');
  await page.getByRole('button', { name: 'Switch to Spanish', exact: true }).click();
  await expect(alert).toContainText('No se puede conectar con el workbench local.');
  await page.getByRole('button', { name: 'Cambiar a inglés', exact: true }).click();
  await page.unroute('**/api/workspace');
  // Text the server sends is canonical: only the interface around it changes language.
  await page.route('**/api/workspace', route => route.fulfill({ status: 500, json: { error: 'Workspace read failed on the server.' } }));
  await reloadButton(page).click();
  await expect(alert).toHaveText('Workspace read failed on the server.Dismiss');
  await page.getByRole('button', { name: 'Switch to Spanish', exact: true }).click();
  await expect(alert).toHaveText('Workspace read failed on the server.Cerrar');
  // #266 D6: a scope refusal is explained in the interface language, the server text kept as the detail, both ways.
  await page.unroute('**/api/workspace');
  const invalid = 'Invalid .spectorque.json: root: expected an object';
  await page.route('**/api/workspace', route => route.fulfill({ status: 400, json: { error: invalid, reason: 'config' } }));
  await reloadButton(page, true).click();
  await expect(alert).toHaveText(t('es', 'ui.scope.config', { detail: invalid }) + 'Cerrar');
  await page.getByRole('button', { name: 'Cambiar a inglés', exact: true }).click();
  await expect(alert).toHaveText(invalid + 'Dismiss');
  await page.getByRole('button', { name: 'Switch to Spanish', exact: true }).click();
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(alert).toHaveCount(0);
  // A failure without usable server text, even a body that is not JSON, names a generic failure.
  await page.unroute('**/api/workspace');
  await page.route('**/api/workspace', route => route.fulfill({ status: 502, contentType: 'text/html', body: '<h1>Bad gateway</h1>' }));
  await reloadButton(page, true).click();
  await expect(alert).toHaveText('La operación falló.Cerrar');
  await page.getByRole('button', { name: 'Cambiar a inglés', exact: true }).click();
  await expect(alert).toHaveText('Operation failed.Dismiss');
});

test('an error raised while applying a reviewed change follows a language switch', async ({ page, workspace }) => {
  await writeFile(join(workspace.root, 'spec.md'), 'FR-001: The system MUST be fast.');
  await page.goto(workspace.url);
  await expect(page.getByRole('textbox', { name: 'Document text editor' })).toHaveValue('FR-001: The system MUST be fast.');
  await page.getByRole('button').filter({ hasText: 'Unbounded wording:' }).click();
  await page.getByRole('textbox', { name: 'Proposed replacement' }).fill('FR-001: The system MUST be [NEEDS CLARIFICATION: define fast].');
  await page.getByRole('button', { name: 'Review difference', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Write this change to the local workspace' }).check();
  await page.route('**/api/apply', route => route.abort('connectionrefused'));
  await page.getByRole('button', { name: 'Accept change', exact: true }).click();
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('The local workbench is not reachable.');
  await page.getByRole('button', { name: 'Switch to Spanish', exact: true }).click();
  await expect(alert).toContainText('No se puede conectar con el workbench local.');
});

test('review and export page messages follow a language switch, and server text stays verbatim', async ({ page, workspace }) => {
  const toSpanish = page.getByRole('button', { name: 'Switch to Spanish', exact: true });
  const toEnglish = page.getByRole('button', { name: 'Cambiar a inglés', exact: true });
  const status = page.getByRole('status');
  await page.goto(workspace.url + '/?review=1');
  const input = page.getByRole('textbox');
  const verify = page.getByRole('button', { name: 'Verify review', exact: true });
  // Each verification below gets the server reply set just before it.
  let reply: (route: Route) => Promise<void> = route => route.continue();
  await page.route('**/api/scoped-review', route => reply(route));
  // Pasted data that is not JSON.
  await input.fill('not json');
  await verify.click();
  await expect(status).toHaveText('The review data is not valid. Copy it again from the Codex viewer. No file was written.');
  await toSpanish.click();
  await expect(status).toHaveText('Los datos de revisión no son válidos. Vuelve a copiarlos desde el visor de Codex. No se escribió ningún archivo.');
  await toEnglish.click();
  // An unreachable workbench, in this page's own wording.
  reply = route => route.abort('connectionrefused');
  await input.fill('{}');
  await verify.click();
  await expect(status).toContainText('The local workbench is not reachable. Restart it');
  await toSpanish.click();
  await expect(status).toContainText('No se puede conectar con el workbench local. Reinícialo');
  await expect(status).toContainText('?review=1');
  await toEnglish.click();
  // A status the page announces itself.
  const proposal = { id: 'p', path: 'spec.md', line: 1, original: 'Before text', replacement: 'After text', baseHash: 'x', reason: 'r', source: 'host' };
  reply = route => route.fulfill({ json: { root: '/r', feature: null, revision: 'abc', findingId: 'f', proposal } });
  await input.fill('{}');
  await verify.click();
  await page.getByRole('button', { name: 'Reject change', exact: true }).click();
  await expect(status).toHaveText('Change rejected. No file was written.');
  await toSpanish.click();
  await expect(status).toHaveText('Cambio rechazado. No se escribió ningún archivo.');
  await toEnglish.click();
  // Server text is canonical and stays as sent.
  reply = route => route.fulfill({ status: 400, json: { error: 'The proposal differs from the current worktree review.' } });
  await input.fill('{}');
  await verify.click();
  await expect(status).toHaveText('The proposal differs from the current worktree review.');
  await toSpanish.click();
  await expect(status).toHaveText('The proposal differs from the current worktree review.');

  await page.goto(workspace.url + '/?export=1');
  await page.getByRole('button', { name: 'Switch to Spanish', exact: true }).click();
  await page.getByRole('textbox').fill('not json');
  await page.getByRole('button', { name: 'Descargar JSON', exact: true }).click();
  await expect(status).toHaveText('La selección de exportación no es válida. Vuelve a copiarla desde el visor de Codex.');
  await toEnglish.click();
  await expect(status).toHaveText('The export selection is not valid. Copy it again from the Codex viewer.');
  await page.route('**/api/scoped-export', route => route.abort('connectionrefused'));
  await page.getByRole('textbox').fill('{"revision":"abc"}');
  await page.getByRole('button', { name: 'Download JSON', exact: true }).click();
  await expect(status).toContainText('?export=1');
  await expect(status).toContainText('The local workbench is not reachable. Restart it');
  await toSpanish.click();
  await expect(status).toContainText('No se puede conectar con el workbench local. Reinícialo');
});

test('export errors follow a language switch in the workbench and on the export page', async ({ page, workspace }) => {
  // Each document is under the 1 MB read limit, but the 21 together exceed the 20 MB archive limit.
  const filler = ('x'.repeat(998) + '\n').repeat(990);
  const documents = [1, 2, 3, 4, 5, 6].flatMap(i => ['spec.md', 'plan.md', 'tasks.md', 'design.md'].map(name => ({ i, name }))).slice(0, 21);
  await Promise.all([1, 2, 3, 4, 5, 6].map(i => mkdir(join(workspace.root, 'specs', `00${i}-part`), { recursive: true })));
  await Promise.all(documents.map(({ i, name }) => writeFile(join(workspace.root, 'specs', `00${i}-part`, name), `# ${name}\n\nFR-00${i}: The system MUST be fast.\n\n${filler}`)));
  const tooLarge = 'The document archive exceeds 20 MB. Export one feature at a time.';
  const tooLargeEs = 'Los documentos superan los 20 MB. Exporta una funcionalidad cada vez.';
  await page.goto(workspace.url);
  // Wait for the workspace itself, not the sample shown before it loads. These 21 MB can take a busy browser a while.
  await expect(page.getByRole('textbox', { name: 'Document text editor' })).toHaveValue(/^# spec\.md\n\nFR-001/, { timeout: 20_000 });
  await page.getByRole('button', { name: '↓ Documents', exact: true }).click();
  const alert = page.getByRole('alert');
  await expect(alert).toHaveText(tooLarge + 'Dismiss', { timeout: 20_000 });
  await page.getByRole('button', { name: 'Switch to Spanish', exact: true }).click();
  await expect(alert).toHaveText(tooLargeEs + 'Cerrar');

  const view = await bindWorkspace(workspace.root).then(binding => binding.assess(null));
  await page.goto(workspace.url + '/?export=1');
  await page.getByRole('textbox').fill(JSON.stringify({ root: view.root, feature: view.feature, revision: view.assessment!.id, createdAt: view.assessment!.createdAt }));
  await page.getByRole('button', { name: 'Download ZIP', exact: true }).click();
  const status = page.getByRole('status');
  await expect(status).toHaveText(tooLarge, { timeout: 20_000 });
  await page.getByRole('button', { name: 'Switch to Spanish', exact: true }).click();
  await expect(status).toHaveText(tooLargeEs);
});

test('the builder error follows a language switch', async ({ page, workspace }) => {
  await page.goto(workspace.url);
  await page.getByRole('button', { name: 'Build a spec', exact: true }).click();
  for (let step = 0; step < 3; step++) await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Create and analyze draft', exact: true }).click();
  const alert = page.locator('.builder').getByRole('alert');
  await expect(alert).toHaveText('Provide a name, purpose and at least one behavior.');
  await page.getByRole('button', { name: 'Switch to Spanish', exact: true }).click();
  await expect(alert).toHaveText('Indica nombre, objetivo y al menos un comportamiento.');
  await page.getByRole('button', { name: 'Cambiar a inglés', exact: true }).click();
  await expect(alert).toHaveText('Provide a name, purpose and at least one behavior.');
  // A complete draft is created and leaves no error behind on the builder.
  await page.getByRole('button', { name: 'Purpose', exact: true }).click();
  await page.getByRole('textbox', { name: 'Project name' }).fill('Bookings');
  await page.getByRole('textbox', { name: 'What problem does it solve?' }).fill('Book a room.');
  await page.getByRole('button', { name: 'Behavior', exact: true }).click();
  await page.getByRole('textbox', { name: 'What must it do?' }).fill('The system MUST record the booking.');
  await page.getByRole('button', { name: 'Verification', exact: true }).click();
  await page.getByRole('button', { name: 'Create and analyze draft', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Document text editor' })).toHaveValue(/record the booking/);
  await page.getByRole('button', { name: 'Build a spec', exact: true }).click();
  await expect(alert).toHaveCount(0);
});

/** The snippets of the Connect page in order: the name in its copy button and the exact text a person pastes. */
const snippets: [string, string][] = [
  ['Claude Code', 'claude plugin marketplace add jayanez/spec-torque\nclaude plugin install spectorque@spectorque'],
  ['Codex', 'codex plugin marketplace add jayanez/spec-torque\ncodex plugin add spectorque@spectorque'],
  ['OpenCode', `{"plugins":["opencode-spectorque@${PRODUCT_VERSION}"]}`],
  ['Pi / ThinkRail', 'pi install npm:pi-spectorque@' + PRODUCT_VERSION],
  ['VS Code', 'code --install-extension jayanez.spectorque'],
  ['npm', JSON.stringify({ mcpServers: { spectorque: { command: 'npx', args: ['-y', `spectorque@${PRODUCT_VERSION}`, 'mcp'] } } }, null, 2)],
  ['checkout', JSON.stringify({ mcpServers: { spectorque: { command: 'node', args: ['/absolute/path/to/spectorque/dist/mcp.js'],
    env: { SPECTORQUE_ROOT: '/absolute/path/to/your/project' } } } }, null, 2)],
];

for (const language of ['en', 'es'] as const) {
  const es = language === 'es';
  const openConnect = async (page: Page, url: string) => {
    await page.goto(url + '?lang=' + language);
    await page.getByRole('button', { name: es ? 'Conectar agentes' : 'Connect agents', exact: true }).click();
    await expect(page.locator('main:visible h1')).toHaveText(es ? 'El mismo motor, en tu entorno' : 'One engine, in your environment');
    return page.locator('main:visible');
  };

  test(`${language} a snippet that cannot be copied says so`, async ({ page, workspace }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
    const view = await openConnect(page, workspace.url);
    const block = view.locator('.copy-block').first();
    await block.getByRole('button').click();
    await expect(block.getByRole('button')).toHaveAccessibleName(es ? 'No copiado' : 'Not copied');
    await expect(block.getByRole('status')).toHaveText(es ? 'No copiado' : 'Not copied');
  });

  test(`${language} every Connect snippet is copied as it is shown`, async ({ page, context, browserName, workspace }) => {
    if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const view = await openConnect(page, workspace.url);
    const blocks = view.locator('.copy-block');
    await expect(blocks.locator('pre')).toHaveText(snippets.map(([, text]) => text), { useInnerText: true });
    await expect(view.locator('pre')).toHaveCount(snippets.length);
    for (const [index, [name, text]] of snippets.entries()) {
      const block = blocks.nth(index);
      const copy = block.getByRole('button');
      await expect(copy).toHaveAccessibleName(es ? `Copiar el fragmento de ${name}` : `Copy the ${name} snippet`);
      await expect(copy).toHaveText(es ? 'Copiar' : 'Copy');
      await expect(block.getByRole('status')).toHaveText('');
      await copy.click();
      await expect(copy).toHaveText(es ? 'Copiado' : 'Copied');
      await expect(block.getByRole('status')).toHaveText(es ? 'Copiado' : 'Copied');
      // Only Chromium lets a test read the clipboard back.
      if (browserName === 'chromium') expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text);
    }
    // The confirmation goes away on its own.
    await expect(blocks.last().getByRole('button')).toHaveText(es ? 'Copiar' : 'Copy');
    await expect(blocks.last().getByRole('status')).toHaveText('');
  });

  test(`${language} the Connect page has no detectable accessibility violations`, async ({ page, workspace }, info) => {
    test.skip(info.project.name.endsWith('-768'), 'scanned at 375 and 1280 px');
    await openConnect(page, workspace.url);
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(node => node.target.join(' ') + ': ' + node.failureSummary) }))).toEqual([]);
  });

  test(`${language} the Connect page does not scroll sideways`, async ({ page, workspace }) => {
    await openConnect(page, workspace.url);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
}

test('the document list is searched and walked by keyboard, and moving through it reads nothing', async ({ page, workspace }) => {
  for (let i = 1; i <= 90; i++) await writeFeature(workspace.root, `specs/${String(i).padStart(3, '0')}-item`, `FR-${i}: Item ${i} MUST be fast.\n`);
  for (let i = 1; i <= 90; i++) for (const name of ['plan.md', 'tasks.md', 'design.md', 'research-plan.md', 'data-model.md']) await writeFile(join(workspace.root, `specs/${String(i).padStart(3, '0')}-item`, name), '# Notes\n');
  const reads: string[] = [];
  page.on('request', request => { if (request.url().includes('/api/workspace')) reads.push(request.url()); });
  await page.goto(workspace.url);
  const search = page.getByRole('searchbox', { name: 'Search by name' });
  const tree = page.getByRole('tree', { name: 'Features and documents' });
  await search.fill('06');
  await expect(tree.getByRole('treeitem')).toHaveCount(11);
  await page.keyboard.press('ArrowDown');
  await expect(tree).toBeFocused();
  const at = () => tree.evaluate(node => document.getElementById(node.getAttribute('aria-activedescendant')!)?.title);
  expect(await at()).toBe('specs/006-item');
  await page.keyboard.press('End');
  await expect.poll(at).toBe('specs/069-item');
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowUp');
  await expect.poll(at).toBe('specs/066-item');
  expect(reads).toEqual([]);
  await page.keyboard.press('Enter');
  await expect(page.getByTitle('specs/066-item/spec.md')).toHaveAttribute('aria-current', 'true');
  expect(reads).toHaveLength(1);
  // The open feature is announced as such, its documents follow it, and Escape only empties the search.
  await expect(row(page, 'specs/066-item')).toHaveAttribute('aria-expanded', 'true');
  // The documents of the open feature are the ones that were read, so they are found too.
  await search.fill('tasks');
  await expect(row(page, 'specs/066-item/tasks.md')).toBeVisible();
  await search.focus();
  await page.keyboard.press('Escape');
  await expect(search).toHaveValue('');
  await expect(row(page, 'specs/066-item')).toHaveAttribute('aria-selected', 'true');
  await expect(row(page, 'specs/066-item')).toBeInViewport();
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([]);
});

test('a loaded set is also searched by its text, and choosing a document shows it even from a closed panel', async ({ page, workspace }) => {
  for (let i = 1; i <= 12; i++) await writeFeature(workspace.root, `specs/${String(i).padStart(3, '0')}-item`, `FR-${i}: Item ${i} MUST be fast.\n`);
  await writeFile(join(workspace.root, 'specs/007-item/plan.md'), '# Plan\n\nUse a Lanzarote queue.\n');
  await page.goto(workspace.url);
  await expect(row(page, 'specs/001-item')).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('searchbox', { name: 'Search all content' }).fill('lanzarote');
  await expect(page.getByRole('treeitem')).toHaveCount(1);
  await expect(row(page, 'specs/007-item')).toContainText('Found in: plan.md');
  await page.getByRole('button', { name: 'Collapse Document text', exact: true }).click();
  await row(page, 'specs/007-item').click();
  await row(page, 'specs/007-item/plan.md').click();
  const editor = page.getByRole('textbox', { name: 'Document text editor' });
  await expect(editor).toBeInViewport();
  await expect(editor).toHaveValue(/Lanzarote/);
  // Below the list, the text takes the focus from its first character. Beside it, the keyboard stays in the list.
  const below = await page.locator('.detail-content').evaluate(node => getComputedStyle(node).position !== 'sticky');
  if (below) {
    await expect(editor).toBeFocused();
    expect(await editor.evaluate((node: HTMLTextAreaElement) => [node.selectionStart, node.selectionEnd])).toEqual([0, 0]);
  } else await expect(editor).not.toBeFocused();
  await expect(page.getByRole('heading', { name: 'Document text', exact: true })).toBeInViewport();
});

test('Refresh keeps the open feature and document, and says when the feature is gone', async ({ page, workspace }) => {
  for (const id of ['specs/001-first', 'specs/002-second', 'specs/003-third']) {
    await writeFeature(workspace.root, id, 'FR-001: The system MUST be fast.\n');
    await writeFile(join(workspace.root, id, 'plan.md'), '# Plan\n');
  }
  await page.goto(workspace.url);
  await row(page, 'specs/002-second').click();
  await row(page, 'specs/002-second/plan.md').click();
  await writeFile(join(workspace.root, 'specs/002-second/plan.md'), '# Plan\n\nChanged.\n');
  await reloadButton(page).click();
  await expect(page.getByRole('textbox', { name: 'Document text editor' })).toHaveValue('# Plan\n\nChanged.\n');
  await expect(row(page, 'specs/002-second')).toHaveAttribute('aria-selected', 'true');
  await expect(row(page, 'specs/002-second/plan.md')).toHaveAttribute('aria-current', 'true');
  await rm(join(workspace.root, 'specs/002-second'), { recursive: true });
  await reloadButton(page).click();
  await expect(page.getByRole('alert')).toContainText('specs/002-second is no longer in this source.');
  await expect(wideRow(page, 'All documents')).toHaveAttribute('aria-current', 'true');
});

test('a Spec Kit feature opens on spec.md, not its requirements checklist, and the sample stays out of history', async ({ page, workspace }) => {
  await writeFeature(workspace.root, 'specs/066-shadow', 'FR-066: The shadow system MUST be fast.\n');
  await mkdir(join(workspace.root, 'specs/066-shadow/checklists'), { recursive: true });
  await writeFile(join(workspace.root, 'specs/066-shadow/checklists/requirements.md'), '# Requirements checklist\n\n- [ ] CHK001 Requirements are testable.\n');
  await served(workspace.root, 'specs/066-shadow', async url => {
    await page.goto(url);
    await expect(page.getByTitle('specs/066-shadow/spec.md')).toHaveAttribute('aria-current', 'true');
    await expect(page.getByRole('textbox', { name: 'Document text editor' })).toHaveValue('FR-066: The shadow system MUST be fast.\n');
    await page.getByRole('button', { name: 'History', exact: true }).click();
    await expect(page.locator('.history-row')).toHaveCount(1);
    await expect(page.locator('.history-row')).not.toContainText('Booking');
  });
});

test('Connect agents shows the released install commands for each host in both languages', async ({ page, workspace }) => {
  await page.goto(workspace.url);
  await page.getByRole('button', { name: 'Connect agents', exact: true }).click();
  const view = page.locator('main', { has: page.getByRole('heading', { level: 1, name: /^(One engine, in your environment|El mismo motor, en tu entorno)$/ }) });
  const card = (host: string) => view.getByRole('article', { name: host, exact: true });
  await expect(card('Claude Code')).toContainText('claude plugin marketplace add jayanez/spec-torque\nclaude plugin install spectorque@spectorque');
  await expect(card('Codex')).toContainText('codex plugin marketplace add jayanez/spec-torque\ncodex plugin add spectorque@spectorque');
  await expect(card('Codex')).toContainText('Trust the local worktree, choose $spec-setup from the $ menu, confirm the root and approve the protected write. Open a new local chat for $spec-view.');
  await expect(card('OpenCode')).toContainText('{"plugins":["opencode-spectorque@' + PRODUCT_VERSION + '"]}');
  await expect(card('OpenCode')).toContainText('~/.config/opencode/cli.json');
  await expect(card('Pi / ThinkRail')).toContainText('pi install npm:pi-spectorque@' + PRODUCT_VERSION);
  await expect(card('VS Code')).toContainText('code --install-extension jayanez.spectorque');
  await expect(view).not.toContainText(/pre-?release/i);
  await expect(page.getByText('"spectorque@' + PRODUCT_VERSION + '"')).toBeAttached();
  await expect(page.getByText('/absolute/path/to/spectorque/dist/mcp.js', { exact: false })).toBeAttached();
  await expect(view).not.toContainText(/integrations\/(claude|vscode|opencode|pi)/);
  expect((await new AxeBuilder({ page }).include('main:not([hidden]) .integration-grid').analyze()).violations).toEqual([]);
  await page.getByRole('button', { name: 'Switch to Spanish', exact: true }).click();
  await expect(view.getByRole('heading', { level: 1 })).toHaveText('El mismo motor, en tu entorno');
  await expect(card('Codex')).toContainText('Confía en el worktree local, elige $spec-setup en el menú $, confirma la raíz y autoriza la escritura protegida. Abre un chat local nuevo para $spec-view.');
  await expect(card('VS Code')).toContainText('Extensión + banco de trabajo');
  await expect(page.getByText('Desde npm, en cualquier cliente MCP:', { exact: true })).toBeVisible();
  for (const text of ['From npm, in any MCP client:', 'Run /spectorque', 'Commands + widgets']) await expect(page.getByText(text, { exact: true })).toHaveCount(0);
});

test('the Spanish view translates the header, dimensions, practices, roles and counts', async ({ page, workspace }) => {
  await writeFile(join(workspace.root, 'AGENTS.md'), '# Agents\n\nFollow the specs.\n');
  await writeFeature(workspace.root, 'specs/001-first', 'FR-001: The first system MUST be fast.\n');
  await page.goto(workspace.url);
  await expect(page.getByRole('textbox', { name: 'Document text editor' })).toHaveValue('FR-001: The first system MUST be fast.\n');
  await page.getByRole('button', { name: 'Switch to Spanish', exact: true }).click();
  await expect(page).toHaveTitle('SpecTorque — Banco de trabajo de especificaciones');
  for (const text of ['Banco de trabajo de especificaciones', 'Proyecto local conectado', 'Sin ambigüedad', 'Planificación de la implementación', 'spec-kit', 'instrucciones']) {
    await expect(page.getByText(text, { exact: true }).first()).toBeAttached();
  }
  await expect(page.locator('.detail-panel .panel-header .pill')).toHaveText('Proyecto');
  for (const text of ['Unambiguity', 'Specification workbench', 'Local workspace connected']) await expect(page.getByText(text, { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '40 prácticas', exact: true }).click();
  await expect(page.getByText('Requisitos cuantificados y medibles').first()).toBeVisible();
  await expect(page.getByText(/^(supported|partial|missing)$/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Evolución', exact: true }).click();
  await expect(page.locator('.history-row').first()).toContainText(/\d+ hallazgos?/);
  await expect(page.locator('.history-row').first()).not.toContainText('1 hallazgos');
  await page.getByRole('button', { name: 'Conectar agentes', exact: true }).click();
  await expect(page.getByText('Plugin + visor integrado', { exact: true })).toBeVisible();
});

// #98a: interface text the Spanish view must not show. English catalog strings that differ in Spanish, matched exactly
// against interface elements, so file text is ignored. 98b (#98) adds the engine's finding, reason and suggestion text.
const englishChrome = async () => {
  const leaves = (tree: object, out: Record<string, string> = {}, prefix = ''): Record<string, string> => {
    for (const [key, value] of Object.entries(tree)) typeof value === 'string' ? out[prefix + key] = value : leaves(value, out, prefix + key + '.');
    return out;
  };
  const [en, es] = await Promise.all(['en', 'es'].map(async name => leaves(JSON.parse(await readFile(`src/locales/${name}.json`, 'utf8')))));
  // A message with placeholders matches as a pattern; it is English only if the Spanish pattern does not also match.
  const pattern = (text: string) => new RegExp('^' + text.split(/\{\{\s*\w+\s*\}\}/).map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+?') + '$');
  // A message that is only placeholders (ui.scope.*: the server's text) has no English words to recognize.
  const worded = (text: string) => /\p{L}/u.test(text.replace(/\{\{\s*\w+\s*\}\}/g, ''));
  const messages = Object.entries(en).filter(([key, text]) => /^(?:ui|finding|reason|fix|presentation|clarify)\./.test(key) && key !== 'reason.not-applicable' && es[key] !== text && worded(text)).map(([key, text]) => [pattern(text), pattern(es[key])]);
  return (text: string) => /\{\{\s*\w+\s*\}\}/.test(text) || messages.some(([english, spanish]) => english.test(text) && !spanish.test(text));
};
// Every visible text node and labelling attribute outside document content (file text, evidence, engine findings).
const chromeTexts = (page: import('@playwright/test').Page) => page.evaluate(() => {
  const content = '.decision-text, blockquote, textarea, pre, code, .document-list strong, .finding-meta';
  const texts: string[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!parent || parent.closest(content) || (parent.offsetParent === null && !parent.closest('option, .sr-only'))) continue;
    texts.push(node.textContent?.replace(/^[\s·↓◉]+/, '').trim() ?? '');
  }
  for (const node of document.querySelectorAll<HTMLElement>('[aria-label], [placeholder], [title]')) {
    for (const name of ['aria-label', 'placeholder', 'title']) { const value = node.getAttribute(name); if (value) texts.push(value.trim()); }
  }
  return [...new Set(texts.filter(Boolean))];
});

test('the Spanish view shows no English interface text on any tab', async ({ page, workspace }) => {
  await writeFeature(workspace.root, 'specs/001-first', 'FR-001: The first system MUST be fast.\nFR-002: See FR-009.\n[NEEDS CLARIFICATION: owner?]\n');
  await writeFeature(workspace.root, 'specs/002-second', 'FR-001: The second system MUST respond as needed.\n');
  const isEnglish = await englishChrome();
  await page.goto(workspace.url);
  // The sample fills the editor first: a click before the work tree replaces it would lose its finding.
  await expect(page.getByRole('textbox', { name: 'Document text editor' })).toHaveValue(/The first system MUST be fast/);
  await page.getByRole('button', { name: 'Switch to Spanish', exact: true }).click();
  const seen = new Set<string>();
  const collect = async () => { for (const text of await chromeTexts(page)) seen.add(text); };
  await collect();
  await page.locator('.finding').first().click();
  await page.getByText('Asistencia de un modelo', { exact: true }).click();
  await collect();
  // 98b: the proposed change repeats the finding's suggestion; it must be Spanish too.
  await page.getByRole('button', { name: 'Marcar la aclaración', exact: true }).click();
  await page.getByRole('button', { name: 'Revisar diferencia', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Cambio propuesto' })).toBeVisible();
  await collect();
  for (const view of ['40 prácticas', 'Trazabilidad', 'Decisiones']) { await page.getByRole('button', { name: view, exact: true }).click(); await collect(); }
  await page.getByRole('button', { name: 'Crear una spec', exact: true }).click();
  for (let step = 0; step < 4; step++) { await collect(); if (step < 3) await page.getByRole('button', { name: 'Siguiente', exact: true }).click(); }
  for (const tab of ['Evolución', 'Conectar agentes']) { await page.getByRole('button', { name: tab, exact: true }).click(); await collect(); }
  expect([...seen].filter(isEnglish)).toEqual([]);
});

for (const es of [false, true]) {
  test(`${es ? 'ES' : 'EN'} the overview states the highest reachable total only when the assessment is complete`, async ({ page, workspace }) => {
    // #134: the complete fixture without its glossary scores below its reachable maximum, so the two numbers differ.
    await mkdir(join(workspace.root, 'specs/001-booking'), { recursive: true });
    for (const name of ['spec.md', 'plan.md', 'tasks.md']) {
      const text = await readFile(join('fixtures/en-complete/specs/booking', name), 'utf8');
      await writeFile(join(workspace.root, 'specs/001-booking', name), text.replace(/## Glossary\n[^#]*/, ''));
    }
    await writeFeature(workspace.root, 'specs/002-draft', 'FR-001: The system MUST be fast.\n');
    const binding = await bindWorkspace(workspace.root);
    const assessed = (await binding.assess('specs/001-booking')).assessment, complete = assessed.summary;
    const draft = (await binding.assess('specs/002-draft')).assessment.summary;
    expect(complete.score).not.toBe(complete.reachable);
    await page.goto(workspace.url);
    if (es) await page.getByRole('button', { name: 'Switch to Spanish', exact: true }).click();
    const overview = page.getByRole('region', { name: es ? 'Resumen de la evaluación' : 'Assessment overview' });
    const reachable = overview.getByText(/^(highest reachable|máximo alcanzable):/i);
    await row(page, 'specs/001-booking').click();
    await expect(overview.getByText(`${complete.score}/${complete.maximum}`, { exact: true })).toBeVisible();
    await expect(reachable).toHaveText(`${es ? 'Máximo alcanzable' : 'Highest reachable'}: ${complete.reachable}`);
    // #172: each dimension bar names its signal, verified and missing segments, and a legend names the colors.
    const view = presentation(es ? 'es' : 'en');
    for (const d of assessed.dimensions) await expect(overview.getByRole('img', { name: view.segmentsText(d.score!), exact: true }).first()).toBeVisible();
    await expect(overview.locator('.dimension-bars .track')).toHaveCount(assessed.dimensions.length);
    for (const part of ['signal', 'verified', 'missing'] as const) await expect(overview.locator('.bar-legend').getByText(view.segmentNames[part], { exact: true })).toBeVisible();
    await row(page, 'specs/002-draft').click();
    // #388: an incomplete assessment reads as a word, not a bar-like dash over a withheld total.
    const score = overview.locator('.score-value');
    await expect(score).toHaveText(es ? 'Incompleta' : 'Incomplete');
    await expect(score).not.toContainText('—');
    await expect(score).not.toContainText(`/${draft.maximum}`);
    expect(await score.evaluate(node => getComputedStyle(node).letterSpacing)).toMatch(/^(normal|0px)$/);
    await expect(reachable).toHaveCount(0);
  });
}

test('the language toggle keeps light-on-dark text on hover', async ({ page, workspace }) => {
  await page.goto(workspace.url);
  const toggle = page.getByRole('button', { name: 'Switch to Spanish', exact: true });
  await toggle.hover();
  const { color, background } = await toggle.evaluate(node => { const style = getComputedStyle(node); return { color: style.color, background: style.backgroundColor }; });
  expect(color).toBe('rgb(255, 255, 255)');
  expect(background).not.toMatch(/^rgb\(2[0-9]{2}, 2[0-9]{2}, 2[0-9]{2}\)$/);
});

test('both panels at their widest never scroll sideways, and picking a finding opens Document text', async ({ page, workspace }) => {
  await writeFeature(workspace.root, 'specs/001-first', 'FR-001: The first system MUST be fast.\n');
  for (const width of [1280, 1600, 1700]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(workspace.url);
    await expect(page.getByRole('textbox', { name: 'Document text editor' })).toHaveValue('FR-001: The first system MUST be fast.\n');
    for (const name of ['Resize Documents', 'Resize Document text']) {
      await page.getByRole('separator', { name }).focus();
      await page.keyboard.press('End');
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `no sideways scroll at ${width}px`).toBe(true);
  }
  await page.getByRole('button', { name: 'Collapse Document text', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Document text editor' })).toBeHidden();
  await page.getByRole('button').filter({ hasText: 'Unbounded wording:' }).first().click();
  await expect(page.getByRole('button', { name: 'Collapse Document text', exact: true })).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('textbox', { name: 'Proposed replacement' })).toBeVisible();
});

test('the Document text heading shows a focus outline after an accepted change', async ({ page, workspace }) => {
  await writeFeature(workspace.root, 'specs/001-first', 'FR-001: The first system MUST be fast.\n');
  await page.goto(workspace.url);
  await page.getByRole('button').filter({ hasText: 'Unbounded wording:' }).first().click();
  await page.getByRole('textbox', { name: 'Proposed replacement' }).fill('FR-001: The first system MUST be [NEEDS CLARIFICATION: define fast].');
  await page.getByRole('button', { name: 'Review difference', exact: true }).click();
  await page.getByRole('button', { name: 'Accept change', exact: true }).click();
  const heading = page.getByRole('heading', { name: 'Document text', exact: true });
  await expect(heading).toBeFocused();
  expect(await heading.evaluate(node => getComputedStyle(node).outlineStyle)).toBe('solid');
});

test('a sample is named in the view language, and its first edit compares with the unedited sample', async ({ page, workspace }) => {
  await page.goto(workspace.url);
  await expect(page.getByRole('heading', { name: 'This repository has no specifications yet' })).toBeVisible();
  await chooseWorkbenchSource(page, 'examples');
  await page.getByRole('button', { name: 'Spec + plan + tasks', exact: true }).click();
  await expect(page.locator('.workspace-name strong')).toHaveText('Booking · document set');
  await page.getByRole('button', { name: 'Switch to Spanish', exact: true }).click();
  await expect(page.locator('.workspace-name strong')).toHaveText('Reservas · conjunto de documentos');
  await page.getByRole('button', { name: 'Cambiar a inglés', exact: true }).click();
  // An edit made before the sample is assessed has nothing to compare with.
  await expect(page.getByRole('region', { name: 'Assessment overview' })).toBeVisible();
  const editor = page.getByRole('textbox', { name: 'Document text editor' });
  await editor.fill((await editor.inputValue()) + '\nFR-099: The system MUST be fast.\n');
  await expect(page.getByText(/^Previous assessment:/)).toBeVisible();
  await page.getByRole('button', { name: 'History', exact: true }).click();
  // Only the edit is listed: the unedited sample is a baseline, not the user's work.
  await expect(page.locator('.history-row')).toHaveCount(1);
});

test('the previous assessment comes from the same documents, never from another local scope', async ({ page, workspace }) => {
  await writeFeature(workspace.root, 'specs/001-first', 'FR-001: The first system MUST be fast.\n');
  await writeFeature(workspace.root, 'specs/002-second', 'FR-002: The second system MUST respond as needed.\n');
  await served(workspace.root, 'specs/001-first', async url => {
    await page.goto(url);
    await expect(page.getByTitle('specs/001-first/spec.md')).toHaveAttribute('aria-current', 'true');
    await row(page, 'specs/002-second').click();
    await expect(page.getByTitle('specs/002-second/spec.md')).toHaveAttribute('aria-current', 'true');
    await expect(page.getByText(/^Engine \d+\.\d+\.\d+ · Rubric /)).toBeAttached();
    await expect(page.getByText(/^Previous assessment:/)).toHaveCount(0);
    // The same feature read again after an edit on disk compares with its own earlier assessment.
    await writeFile(join(workspace.root, 'specs/002-second/spec.md'), 'FR-002: The second system MUST respond within 2 seconds.\n');
    await reloadButton(page).click();
    await expect(page.getByText(/^Previous assessment:/)).toBeVisible();
  });
});

// #146: local scopes share the work-tree name, so each history row names the scope it read.
test('history rows name the local scope each assessment read', async ({ page, workspace }) => {
  await writeFeature(workspace.root, 'specs/001-first', 'FR-001: The first system MUST be fast.\n');
  await writeFeature(workspace.root, 'specs/002-second', 'FR-002: The second system MUST be fast.\n');
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'init.defaultBranch=main', ...args], { cwd: workspace.root });
  git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'base');
  await writeFeature(workspace.root, 'specs/002-second', 'FR-002: The second system MUST respond within 2 seconds.\n');
  await served(workspace.root, { changed: true, base: 'HEAD' }, async url => {
    await page.goto(url);
    await expect(page.getByTitle('specs/002-second/spec.md')).toBeAttached();
    // A scope left before it is assessed has no row.
    await expect(page.getByRole('region', { name: 'Assessment overview' })).toBeVisible();
    await row(page, 'specs/001-first').click();
    await expect(page.getByTitle('specs/001-first/spec.md')).toHaveAttribute('aria-current', 'true');
    await page.getByRole('button', { name: 'History', exact: true }).click();
    const name = basename(workspace.root);
    await expect(page.locator('.history-row strong')).toHaveText([name + ' · Changed on this branch', name + ' · specs/001-first']);
    await page.getByRole('button', { name: 'Switch to Spanish', exact: true }).click();
    await expect(page.locator('.history-row strong').first()).toHaveText(name + ' · Cambiado en esta rama');
  });
});

test('a preselected feature removed from disk is reported once, and Reload reads what is left', async ({ page, workspace }) => {
  await writeFeature(workspace.root, 'specs/001-first', 'FR-001: The first system MUST be fast.\n');
  await writeFeature(workspace.root, 'specs/002-second', 'FR-002: The second system MUST be fast.\n');
  await served(workspace.root, 'specs/002-second', async url => {
    await rm(join(workspace.root, 'specs/002-second'), { recursive: true });
    await page.goto(url);
    await expect(page.getByRole('alert')).toContainText('specs/002-second is no longer in this work tree');
    await chooseWorkbenchSource(page, 'repository');
    await reloadButton(page).click();
    await expect(page.getByTitle('specs/001-first/spec.md')).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
});

test('a feature removed after it was read is reported once, and Refresh then reads what is left', async ({ page, workspace }) => {
  await writeFeature(workspace.root, 'specs/001-first', 'FR-001: The first system MUST be fast.\n');
  await writeFeature(workspace.root, 'specs/002-second', 'FR-002: The second system MUST be fast.\n');
  await served(workspace.root, 'specs/002-second', async url => {
    await page.goto(url);
    await assessed(page, 'specs/002-second');
    await rm(join(workspace.root, 'specs/002-second'), { recursive: true });
    await reloadButton(page).click();
    await expect(page.getByRole('alert')).toContainText('specs/002-second is no longer in this work tree');
    await reloadButton(page).click();
    await expect(page.getByRole('textbox', { name: 'Document text editor' })).toHaveValue(/first system/);
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
});

test('a failed read of the preselected feature keeps the preselection for Reload', async ({ page, workspace }) => {
  await writeFeature(workspace.root, 'specs/001-first', 'FR-001: The first system MUST be fast.\n');
  await writeFeature(workspace.root, 'specs/002-second', 'FR-002: The second system MUST be fast.\n');
  await served(workspace.root, 'specs/002-second', async url => {
    // The first read never reaches the server, the second fails on the server; neither says the feature is gone.
    let reads = 0;
    await page.route('**/api/workspace?feature=*', route => ++reads === 1 ? route.abort()
      : reads === 2 ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Temporary failure.' }) }) : route.continue());
    await page.goto(url);
    await expect(page.getByRole('alert')).toContainText('not reachable');
    await chooseWorkbenchSource(page, 'repository');
    const reload = reloadButton(page);
    await reload.click();
    await expect(page.getByRole('alert')).toContainText('Temporary failure.');
    await reload.click();
    await expect(page.getByTitle('specs/002-second/spec.md')).toHaveAttribute('aria-current', 'true');
    await expect(page.getByTitle('specs/001-first/spec.md')).toHaveCount(0);
    expect(reads).toBe(3);
  });
});

// #177: the reviewer acts on a finding without scrolling back to the panel, at every layout width.
// The editor's selection and scroll. Lines are of similar length, so the selected line's top is about its share of the
// text times the scroll height.
const editorView = (editor: Locator) => editor.evaluate((node: HTMLTextAreaElement) => ({
  text: node.value.slice(node.selectionStart, node.selectionEnd), top: node.selectionStart / node.value.length * node.scrollHeight,
  scrollTop: node.scrollTop, clientHeight: node.clientHeight, maxScroll: node.scrollHeight - node.clientHeight,
}));
function expectLineInView(view: Awaited<ReturnType<typeof editorView>>) {
  expect(view.top).toBeGreaterThanOrEqual(view.scrollTop);
  expect(view.top).toBeLessThanOrEqual(view.scrollTop + view.clientHeight);
}

test('Refine with evidence is in view after selecting the last finding of a long list', async ({ page, workspace }) => {
  const viewport = page.viewportSize()!; const wide = viewport.width > 1250;
  const lines = Array.from({ length: 40 }, (_, i) => `- FR-${String(i + 1).padStart(3, '0')}: The system MUST be fast for request ${i + 1}.`);
  await writeFile(join(workspace.root, 'spec.md'), '# Requests\n\n' + lines.join('\n') + '\n');
  await page.goto(workspace.url);
  await expect(page.getByRole('textbox', { name: 'Document text editor' })).toHaveValue(/FR-040/);
  const findings = page.locator('.findings-list .finding');
  // The assessment arrives after the text.
  await expect(findings.nth(29)).toBeAttached();
  const last = findings.last();
  await last.click();
  await expect(last).toHaveClass(/selected/);
  const review = page.locator('.review-panel');
  const editor = page.getByRole('textbox', { name: 'Document text editor' });
  await expect(review.getByRole('heading', { name: 'Refine with evidence', exact: true })).toBeInViewport();
  const proposal = review.getByRole('textbox', { name: 'Proposed replacement' });
  await expect(proposal).toBeInViewport();
  await expect(proposal).toHaveValue(/FR-040/);
  // The evidence line is the selection in the editor and scrolled into its view, whichever way the panel was revealed.
  // The selected line lies inside the editor's visible range.
  const view = await editorView(editor);
  expect(view.text).toMatch(/^- FR-040:/);
  expect(view.scrollTop).toBeGreaterThan(0);
  expectLineInView(view);
  // A second pick away from the end of the file is placed, not clamped to the bottom; on the wide layout it also brings
  // the editor back after the panel's own scroll moved down to Refine with evidence.
  if (wide) await page.locator('.detail-content > .panel-body').evaluate(node => { node.scrollTop = node.scrollHeight; });
  const middle = findings.nth(19);
  await middle.click();
  await expect(editor).toBeFocused();
  await expect(editor).toBeInViewport();
  const placed = await editorView(editor);
  expect(placed.text).toMatch(/^- FR-020:/);
  expect(placed.scrollTop).toBeGreaterThan(0);
  expect(placed.scrollTop).toBeLessThan(placed.maxScroll);
  expectLineInView(placed);
  if (wide) await expect(middle).toBeInViewport();
  await last.click();
  await expect(editor).toBeFocused();
  await expect(editor).toBeInViewport();
  if (wide) {
    // The wide layout keeps the panel beside the list: the selected finding stays where the reviewer left it, and the
    // panel content ends inside the window, so its own scroll reaches everything in it.
    await expect(last).toBeInViewport();
    const box = (await page.locator('.detail-content').boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
  } else {
    // Below the findings, the panel is brought to the top of the window, as far as the page can scroll: near the end
    // of the page it starts in the upper half.
    const top = (await page.locator('.detail-panel').boundingBox())!.y;
    expect(top).toBeGreaterThanOrEqual(-2);
    expect(top).toBeLessThan(viewport.height / 2);
  }
  // The existing focus moves still apply inside the panel.
  await proposal.fill('- FR-040: The system MUST be [NEEDS CLARIFICATION: define fast] for request 40.');
  await review.getByRole('button', { name: 'Review difference', exact: true }).click();
  const difference = review.getByRole('heading', { name: 'Proposed change' });
  await expect(difference).toBeFocused();
  await expect(difference).toBeInViewport();
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([]);
});

for (const es of [false, true]) {
  test(`${es ? 'ES' : 'EN'} a large work tree shows an empty state on connect instead of the sample assessment`, async ({ page, workspace }) => {
    await largeTree(workspace.root);
    const indexed = page.waitForResponse('**/api/features');
    await page.goto(workspace.url);
    if (es) await page.getByRole('button', { name: 'Switch to Spanish', exact: true }).click();
    await indexed;
    const picker = page.getByRole('searchbox', { name: es ? 'Buscar por nombre' : 'Search by name' });
    await expect(picker).toBeVisible();
    const empty = emptyState(page, es ? 'es' : 'en');
    await expect(empty).toBeVisible();
    // Nothing of the sample remains: no assessment, no sample files, no sample name in the header.
    await expect(overviewRegion(page, es ? 'es' : 'en')).toHaveCount(0);
    await expect(page.locator('.findings-list')).toHaveCount(0);
    await expect(page.getByTitle('specs/booking/spec.md')).toHaveCount(0);
    await expect(page.locator('.workspace-name strong')).toHaveText(es ? 'Proyecto local' : 'Local work tree');
    await expect(page.getByRole('status')).toContainText(es ? 'Aún no hay documentos cargados.' : 'No documents loaded yet.');
    expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([]);
    // Reload reads nothing more: the empty state and the list stay until a feature is chosen.
    await reloadButton(page, es).click();
    await expect(picker).toBeVisible();
    await expect(empty).toBeVisible();
    // Choosing a feature replaces the empty state with its assessment; the sample is not in History.
    await picker.fill('042');
    await row(page, 'specs/042-feature').click();
    await expect(overviewRegion(page, es ? 'es' : 'en')).toBeVisible();
    await expect(empty).toHaveCount(0);
    await page.getByRole('button', { name: es ? 'Evolución' : 'History', exact: true }).click();
    await expect(page.locator('.history-row')).toHaveCount(1);
  });
}

test('an indexed repository without reviewable documents offers starting actions', async ({ page, workspace }) => {
  await mkdir(join(workspace.root, 'notes'), { recursive: true });
  for (let i = 1; i <= 501; i++) await writeFile(join(workspace.root, 'notes', `note-${i}.md`), `# Note ${i}\n\nThe system MUST record note ${i}.\n`);
  const indexed = page.waitForResponse('**/api/features');
  await page.goto(workspace.url);
  await indexed;
  await expect(page.getByRole('tree')).toHaveCount(0);
  await expect(emptyState(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'This repository has no specifications yet' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open an example' })).toBeVisible();
});

test('a large work tree opens its preselected feature on connect, not the empty state', async ({ page, workspace }) => {
  await largeTree(workspace.root);
  await served(workspace.root, 'specs/042-feature', async url => {
    await page.goto(url);
    await expect(page.getByTitle('specs/042-feature/spec.md')).toBeVisible();
    await expect(overviewRegion(page)).toBeVisible();
    await expect(emptyState(page)).toHaveCount(0);
    await expect(page.locator('.workspace-name strong')).not.toHaveText('Local work tree');
  });
});

test('a large work tree whose preselected feature is gone shows the empty state, not the sample', async ({ page, workspace }) => {
  await largeTree(workspace.root);
  await served(workspace.root, 'specs/042-feature', async url => {
    // 101 features and 505 documents remain: still too many to read at once.
    await rm(join(workspace.root, 'specs/042-feature'), { recursive: true });
    await page.goto(url);
    await expect(page.getByRole('alert')).toContainText('specs/042-feature is no longer in this work tree.');
    await expect(emptyState(page)).toBeVisible();
    await expect(page.getByTitle('specs/booking/spec.md')).toHaveCount(0);
    await expect(page.getByRole('searchbox', { name: 'Search by name' })).toBeVisible();
    // Reload reads the index again: the earlier failure is cleared, and the empty state and the list stay.
    await reloadButton(page).click();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByRole('searchbox', { name: 'Search by name' })).toBeVisible();
    await expect(emptyState(page)).toBeVisible();
  });
});

test('an edit made before a large work tree is indexed is kept, with no empty state', async ({ page, workspace }) => {
  await largeTree(workspace.root);
  let release!: () => void; const held = new Promise<void>(done => { release = done; });
  await page.route('**/api/features', async route => { await held; await route.continue(); });
  await page.goto(workspace.url);
  const editor = page.getByRole('textbox', { name: 'Document text editor' });
  await expect(editor).toHaveValue(/Room booking/);
  await editor.press('End');
  await editor.pressSequentially(' edited');
  release();
  await expect(editor).toHaveValue(/ edited/);
  await expect(emptyState(page)).toHaveCount(0);
  await expect(overviewRegion(page)).toBeVisible();
  await chooseWorkbenchSource(page, 'repository');
  await expect(reloadButton(page)).toBeVisible();
  await page.locator('.main-tabs').getByRole('button', { name: 'Analyze', exact: true }).click();
  await expect(editor).toHaveValue(/ edited/);
});

test('a large work tree recovers its preselected feature on Reload after a transient read failure', async ({ page, workspace }) => {
  await largeTree(workspace.root);
  await served(workspace.root, 'specs/042-feature', async url => {
    let reads = 0;
    await page.route('**/api/workspace?feature=*', route => ++reads === 1 ? route.abort('connectionrefused') : route.continue());
    await page.goto(url);
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(emptyState(page)).toBeVisible();
    await expect(page.getByTitle('specs/booking/spec.md')).toHaveCount(0);
    await chooseWorkbenchSource(page, 'repository');
    await reloadButton(page).click();
    await expect(page.getByTitle('specs/042-feature/spec.md')).toHaveAttribute('aria-current', 'true');
    await expect(overviewRegion(page)).toBeVisible();
    await expect(emptyState(page)).toHaveCount(0);
  });
});

test('pasted text replaces the large work tree empty state and is analyzed', async ({ page, workspace }) => {
  await largeTree(workspace.root);
  await page.goto(workspace.url);
  await expect(emptyState(page)).toBeVisible();
  await expect(page.locator('.detail-panel .panel-header .pill')).toHaveText('Workspace');
  await chooseWorkbenchSource(page, 'draft');
  await page.getByRole('textbox', { name: 'Paste the text you want to review' }).fill('The system MUST be fast.\n');
  await page.getByRole('button', { name: 'Analyze text', exact: true }).click();
  await expect(overviewRegion(page)).toBeVisible();
  await expect(emptyState(page)).toHaveCount(0);
  await expect(page.locator('.workspace-name strong')).not.toHaveText('Local work tree');
  await expect(page.locator('.detail-panel .panel-header .pill')).toHaveText('In memory');
});

// #191: with a local workspace and a feature selected, the builder drafts against it through the local server.
test('the builder drafts against the selected feature in its convention', async ({ page, workspace }) => {
  await writeFeature(workspace.root, 'specs/001-first', '- FR-001: The first system MUST be fast.\n');
  await writeFeature(workspace.root, 'specs/002-second', '- FR-002: The second system MUST be fast.\n');
  await page.goto(workspace.url);
  await row(page, 'specs/002-second').click();
  await page.getByRole('button', { name: 'Build a spec', exact: true }).click();
  await page.getByRole('checkbox', { name: /^Draft against specs\/002-second/ }).check();
  await page.getByRole('textbox', { name: 'Project name' }).fill('Waitlist');
  await page.getByRole('textbox', { name: 'What problem does it solve?' }).fill('Offer a waitlist.');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('textbox', { name: 'What must it do?' }).fill('The service MUST offer a waitlist.\nThe service MUST extend FR-001.');
  for (let step = 1; step < 3; step++) await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('button', { name: 'Create and analyze draft', exact: true }).click();
  await expect(page.getByTitle('specs/003-waitlist/spec.md')).toHaveAttribute('aria-current', 'true');
  await expect(page.getByRole('textbox', { name: 'Document text editor' })).toHaveValue(/^- FR-003: The service MUST offer a waitlist\.\n- FR-004: The service MUST extend SPEC-001\/FR-001\.$/m);
});

// #216: a reviewer confirms a practice in the workbench; automatic and confirmed credit are shown apart, and an edit to
// a cited document makes the confirmation stale. The whole flow is keyboard-operable, named for assistive technology, and in EN/ES.
const CONFIRM_SPEC = '# A\n\nTemplate: spec-kit\n\n- FR-001: The system MUST confirm a booking within 2 seconds.\n';
for (const es of [false, true]) {
  test(`${es ? 'ES' : 'EN'} a reviewer confirms a practice, credit is shown apart, and an edit makes it stale`, async ({ page, workspace }) => {
    const lang = es ? 'es' : 'en';
    const view = presentation(lang);
    const say = (key: Parameters<typeof t>[1], params?: Record<string, string | number>) => t(lang, key, params);
    const dir = join(workspace.root, 'specs/001-a');
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'spec.md'), CONFIRM_SPEC);
    await writeFile(join(dir, 'plan.md'), '# Plan\n\nImplements FR-001 with a queue.\n');
    await writeFile(join(dir, 'tasks.md'), '- [ ] T001 Implement FR-001.\n');
    const before = (await (await bindWorkspace(workspace.root)).assess(null)).assessment!;
    // I1 has a signal for every practice, and I1.1 is not verified by a check: confirming it lifts I1 only.
    expect(before.practices.find(p => p.id === 'I1.1')!.status).toBe('partial');
    const automatic = before.summary.score!;
    await page.goto(workspace.url);
    if (es) await page.getByRole('button', { name: 'Switch to Spanish', exact: true }).click();
    const overview = page.getByRole('region', { name: say('ui.app.overview') });
    await expect(overview.getByText(`${automatic}/30`, { exact: true })).toBeVisible();
    await expect(overview.getByText(/\+.* (confirmed|confirmado)/)).toHaveCount(0);
    await page.getByRole('button', { name: say('ui.app.viewPractices'), exact: true }).click();
    const practice = page.locator('.checklist details').filter({ has: page.locator('summary strong', { hasText: /^I1\.1$/ }) });
    await practice.locator('summary').click();

    // The citation picker, the reviewer field and the action are reached and used by keyboard alone.
    const cited = practice.getByRole('checkbox', { name: /specs\/001-a\/plan\.md:1/ });
    const submit = practice.getByRole('button', { name: say('ui.confirm.submit', { practice: 'I1.1' }), exact: true });
    await expect(submit).toBeDisabled();
    await expect(practice.getByRole('group', { name: say('ui.confirm.evidence', { practice: 'I1.1' }) })).toBeVisible();
    await cited.focus();
    await page.keyboard.press('Space');
    await expect(cited).toBeChecked();
    const reviewer = practice.getByRole('textbox', { name: say('ui.confirm.reviewer') });
    await reviewer.focus();
    await page.keyboard.type('Ana Reviewer');
    await expect(submit).toBeEnabled();
    expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([]);
    await page.keyboard.press('Enter');
    await expect(practice.getByRole('status')).toHaveText(say('ui.confirm.done', { practice: 'I1.1' }));

    // Automatic and confirmed credit apart: 0.4 more in I1 only, and the stored file names the reviewer and the bound hashes.
    const credited = (before.summary.score! * 10 + 4) / 10;
    await expect(overview.getByText(`${credited}/30`, { exact: true })).toBeVisible();
    await expect(overview.getByText(say('ui.app.creditSplit', { automatic: automatic.toFixed(1), confirmed: '0.4' }), { exact: true })).toBeVisible();
    await expect(overview.locator('.bar-legend').getByText(view.segmentNames.confirmed, { exact: true })).toBeVisible();
    const i1 = before.dimensions.find(d => d.id === 'I1')!.score!;
    await expect(overview.getByRole('img', { name: view.segmentsText(i1, 0.4), exact: true })).toBeVisible();
    await expect(practice.getByText(say('ui.confirm.credited', { reviewer: 'Ana Reviewer', date: new Date().toISOString().slice(0, 10) }))).toBeVisible();
    const stored = JSON.parse(await readFile(join(workspace.root, '.spectorque/confirmations.json'), 'utf8'));
    expect(stored.confirmations).toHaveLength(1);
    expect(stored.confirmations[0]).toMatchObject({ practiceId: 'I1.1', reviewer: 'Ana Reviewer', revision: before.id });
    expect(stored.confirmations[0].artifacts).toEqual([{ path: 'specs/001-a/plan.md', hash: before.artifacts.find(a => a.path === 'specs/001-a/plan.md')!.hash }]);
    const report = page.waitForEvent('download');
    await page.getByRole('button', { name: `↓ ${say('ui.app.report')}`, exact: true }).click();
    expect(await readFile(await (await report).path(), 'utf8')).toContain('**I1.1** · ' + presentation('en').confirmationState('credited') + ' · Ana Reviewer');

    // An edit to the cited document on disk: after a reload the confirmation is stale and gives no credit.
    await writeFile(join(dir, 'plan.md'), '# Plan\n\nImplements FR-001 with a queue.\nImplements FR-002 with a log.\n');
    page.once('dialog', dialog => dialog.accept());
    await reloadButton(page, es).click();
    const after = (await (await bindWorkspace(workspace.root)).assess(null)).assessment!;
    await expect(overview.getByText(`${after.summary.score}/30`, { exact: true })).toBeVisible();
    // The stale confirmation is still named, and gives nothing: the confirmed share is zero.
    await expect(overview.getByText(say('ui.app.creditSplit', { automatic: after.summary.score!.toFixed(1), confirmed: '0.0' }), { exact: true })).toBeVisible();
    await page.getByRole('button', { name: say('ui.app.viewPractices'), exact: true }).click();
    const again = page.locator('.checklist details').filter({ has: page.locator('summary strong', { hasText: /^I1\.1$/ }) });
    await expect(again.locator('summary small')).toContainText(say('ui.confirm.staleTag'));
    await again.locator('summary').click();
    await expect(again.getByText(say('ui.confirm.stale', { reviewer: 'Ana Reviewer', date: new Date().toISOString().slice(0, 10) }))).toBeVisible();
    await expect(again.getByRole('button', { name: say('ui.confirm.submitAgain', { practice: 'I1.1' }), exact: true })).toBeDisabled();
    expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([]);
    const small = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
    expect(small).toBe(true);
  });
}

/** Planning is the last tab of the review, in either language. */
const openPlanning = (page: Page) => page.locator('.work-tabs button').last().click();

test('planning is the last tab of the review: it keeps its report and never moves the score', async ({ page, workspace }) => {
  await writeFeature(workspace.root, 'specs/001-booking', '# Booking\n\nFR-001: The system MUST be fast.\n');
  await page.goto(workspace.url);
  await expect(page.locator('.document-path')).toHaveText('specs/001-booking/spec.md');
  const tabs = page.locator('.work-tabs');
  const tab = (name: string) => tabs.getByRole('button', { name, exact: true });
  await expect(tabs.getByRole('button')).toHaveText(['Findings', '40 practices', 'Traceability', 'Decisions', 'Planning']);
  const planning = page.locator('.planning'), report = planning.locator('.planning-report');
  await expect(planning).toBeHidden();
  await expect(page.locator('.finding').first()).toBeVisible();
  const top = async () => (await page.locator('.overview').boundingBox())!.y + await page.evaluate(() => window.scrollY);
  const before = await top();
  await tab('Planning').click();
  await expect(page.locator('.finding')).toHaveCount(0);
  await expect(planning).toContainText(t('en', 'ui.planning.separate'));
  await planning.getByRole('button', { name: 'Status', exact: true }).click();
  await expect(report).toContainText('specs/001-booking');
  expect(await top()).toBeCloseTo(before, 1);

  // Another tab and back: the same report, without reading it again.
  let reads = 0;
  page.on('request', request => { if (request.url().includes('/api/planning')) reads++; });
  await tab('Findings').click();
  await expect(planning).toBeHidden();
  await tab('Planning').click();
  await expect(report).toContainText('specs/001-booking');
  expect(reads).toBe(0);

  // An edit makes the report stale, but the person stays on the tab they chose.
  await page.getByRole('textbox', { name: 'Document text editor' }).fill('# Booking\n\nFR-001: The system MUST answer in 2 s.\n');
  await expect(report).not.toContainText('specs/001-booking');
  await expect(tab('Planning')).toHaveAttribute('aria-pressed', 'true');
  await expect(planning).toBeVisible();
});

// Planning is read-only, operable from the keyboard alone, in EN and ES; each view shows its own content, a source
// button opens the cited document, and a failed read leaves a visible error that the next read clears.
for (const es of [false, true]) {
  test(`${es ? 'ES' : 'EN'} planning reads saved files by keyboard, per view, and recovers from a failed read`, async ({ page, workspace }) => {
    const lang = es ? 'es' : 'en';
    const say = (key: Parameters<typeof t>[1], params?: Record<string, string | number>) => t(lang, key, params);
    const press = async (target: Locator) => { await target.focus(); await page.keyboard.press('Enter'); };
    await mkdir(join(workspace.root, 'booking'), { recursive: true });
    await writeFile(join(workspace.root, 'booking/spec.md'), '# Booking\n\nDepends on: none\n');
    await writeFile(join(workspace.root, 'booking/tasks.md'), '- [x] Review\n- [ ] Verify\n');
    await page.goto(workspace.url);
    if (es) await page.getByRole('button', { name: 'Switch to Spanish', exact: true }).click();
    const section = page.locator('.planning');
    await press(page.locator('.work-tabs').getByRole('button', { name: say('ui.planning.title'), exact: true }));
    await expect(section.getByRole('heading', { name: say('ui.planning.title') })).toBeVisible();
    await expect(section.getByText(say('ui.planning.disk'))).toBeVisible();
    const report = section.locator('.planning-report');
    const level = say('planning.level', { level: 1, units: 'booking' });
    const roadmap = section.getByRole('button', { name: say('ui.planning.roadmap'), exact: true });
    await press(roadmap);
    await expect(roadmap).toHaveAttribute('aria-pressed', 'true');
    await expect(report).toContainText(level);
    await expect(report.getByRole('listitem')).toHaveCount(1);
    // Only a short summary is announced; the report is not a live region.
    await expect(section.locator('[aria-live="polite"]')).toHaveText(say('ui.planning.loaded', { view: say('ui.planning.roadmap'), count: 1 }));
    await expect(report).not.toHaveAttribute('aria-live');
    await expect(report.locator('pre').first()).toContainText(say('planning.checked', { checked: '1/2' }));
    const status = section.getByRole('button', { name: say('ui.planning.status'), exact: true });
    await press(status);
    await expect(status).toHaveAttribute('aria-pressed', 'true');
    await expect(report).toContainText(say('planning.header'));
    await expect(report).not.toContainText(level);
    await press(section.getByRole('button', { name: say('ui.planning.open', { path: 'booking/tasks.md', line: 1 }) }));
    await expect(page.locator('.document-path')).toHaveText('booking/tasks.md');
    // The work tree is not a git repository, so impact fails visibly; the next read clears the error.
    await press(section.getByRole('button', { name: say('ui.planning.impact'), exact: true }));
    // #266 D6: the refusal is explained in the interface language, with the server's text as the detail.
    const detail = 'A change report needs a git work tree.';
    await expect(section.getByRole('alert')).toHaveText(say('ui.scope.git', { detail }));
    // The alert keeps the refusal, not its text, so it follows a language switch and back.
    await page.getByRole('button', { name: es ? 'Cambiar a inglés' : 'Switch to Spanish', exact: true }).click();
    await expect(section.getByRole('alert')).toHaveText(t(es ? 'en' : 'es', 'ui.scope.git', { detail }));
    await page.getByRole('button', { name: es ? 'Switch to Spanish' : 'Cambiar a inglés', exact: true }).click();
    await expect(section.getByRole('alert')).toHaveText(say('ui.scope.git', { detail }));
    await expect(report).toHaveAttribute('aria-busy', 'false');
    // The error belongs to the source it was read from: reloading the workspace hides it.
    await reloadButton(page, es).click();
    await expect(section.getByRole('alert')).toHaveCount(0);
    await press(section.getByRole('button', { name: say('ui.planning.impact'), exact: true }));
    await expect(section.getByRole('alert')).toBeVisible();
    await press(status);
    await expect(section.getByRole('alert')).toHaveCount(0);
    await expect(report).toContainText(say('planning.header'));
    expect((await new AxeBuilder({ page }).include('.planning').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([]);
  });
}

for (const language of ['en', 'es'] as const) {
  const say = (key: Parameters<typeof t>[1]) => t(language, key);

  test(`${language.toUpperCase()} folder import accepts a metadata-only BMAD project`, async ({ page, workspace }, testInfo) => {
    const dir = testInfo.outputPath('bmad');
    const { bmad }: { bmad: Record<string, string> } = JSON.parse(
      await readFile(new URL('../fixtures/planning/projects.json', import.meta.url), 'utf8'),
    );
    for (const [path, content] of Object.entries(bmad)) {
      await mkdir(join(dir, path, '..'), { recursive: true });
      await writeFile(join(dir, path), content);
    }

    await page.goto(`${workspace.url}/?lang=${language}`);
    await expect(reloadButton(page, language === 'es')).toBeVisible();
    await page.locator('input[webkitdirectory]').setInputFiles(dir);
    await expect(page.locator('.source-panel .capture-none')).toHaveText(t(language, 'ui.source.noDocuments'));
    await expect(page.getByRole('button', { name: say('ui.app.saveNew'), exact: true })).toHaveCount(0);
    // There is nothing to assess, so the planning tab is already open.
    const section = page.locator('.planning');
    await expect(section).toBeVisible();
    const report = section.locator('.planning-report');
    await section.getByRole('button', { name: say('ui.planning.status'), exact: true }).click();
    await expect(report).toContainText('Booking');
    await section.getByRole('button', { name: say('ui.planning.roadmap'), exact: true }).click();
    await expect(report).toContainText('Reserve seat');
    await expect(report).toContainText('Verify cancellation');
    await expect(page.getByRole('alert')).toHaveCount(0);

    const exported = page.waitForEvent('download');
    await page.getByRole('button', { name: '↓ JSON', exact: true }).click();
    const assessment = JSON.parse(await readFile(await (await exported).path(), 'utf8'));
    expect(assessment.artifacts).toEqual([]);
    expect(assessment.summary.score).toBeNull();

    // The next source has documents to assess, so its findings are shown first.
    await chooseWorkbenchSource(page, 'examples');
    await page.locator('.sources-detail').getByRole('button').first().click();
    await expect(page.locator('.finding').first()).toBeVisible();
    await expect(section).toBeHidden();
  });

  test(`${language.toUpperCase()} folder import takes priority over a pending startup workspace read`, async ({ page, workspace }, testInfo) => {
    await writeFeature(workspace.root, 'specs/001-local', '# Local workspace\n');
    await writeFeature(workspace.root, 'specs/002-other', '# Other local feature\n');
    const dir = testInfo.outputPath('imported');
    const imported = '# Selected folder\n';
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'spec.md'), imported);

    let releaseWorkspace!: () => void;
    const held = new Promise<void>(done => { releaseWorkspace = done; });
    await page.route('**/api/workspace', async route => { await held; await route.continue(); });
    await page.addInitScript(() => {
      const readText = File.prototype.text;
      File.prototype.text = async function (this: File) {
        await new Promise<void>(resolve => {
          window.addEventListener('finish-folder-read', () => resolve(), { once: true });
          document.documentElement.dataset.importReading = 'true';
        });
        return readText.call(this);
      };
    });

    try {
      const startup = page.waitForRequest('**/api/workspace');
      await page.goto(`${workspace.url}/?lang=${language}`);
      await startup;
      await chooseWorkbenchSource(page, 'folder');
      await page.locator('input[webkitdirectory]').setInputFiles(dir);
      await expect(page.locator('html')).toHaveAttribute('data-import-reading', 'true');
      const response = page.waitForResponse('**/api/workspace');
      releaseWorkspace();
      await response;
      await expect(page.locator('.sources-page')).toBeVisible();
      await page.evaluate(() => window.dispatchEvent(new Event('finish-folder-read')));
      await expect(page.getByRole('textbox', { name: say('ui.app.editor') })).toHaveValue(imported);
      await expect(page.getByTitle('specs/001-local/spec.md')).toHaveCount(0);
      await chooseWorkbenchSource(page, 'repository');
      await expect(reloadButton(page, language === 'es')).toBeVisible();
      await expect(page.getByRole('alert')).toHaveCount(0);
    } finally { releaseWorkspace(); }
  });
}

for (const es of [false, true]) {
  test(`${es ? 'ES' : 'EN'} planning explains each view and jumps to the exact action evidence`, async ({ page, workspace }) => {
    const lang = es ? 'es' : 'en';
    const say = (key: Parameters<typeof t>[1], params?: Record<string, string | number>) => t(lang, key, params);
    const decision = es ? 'PENDIENTE DE ACLARAR: definir el límite de plazas.' : 'NEEDS CLARIFICATION: define the seat limit.';
    await mkdir(join(workspace.root, 'booking'), { recursive: true });
    await writeFile(join(workspace.root, 'booking/spec.md'), `# Booking\n\nFR-001: The service MUST reserve a seat.\n\n${decision}\n`);
    await writeFile(join(workspace.root, 'booking/tasks.md'), '- [ ] Reserve seat\n');
    await page.goto(workspace.url);
    if (es) await page.getByRole('button', { name: 'Switch to Spanish', exact: true }).click();

    await expect(page.locator('.document-path')).toHaveText('booking/spec.md');
    const section = page.locator('.planning');
    await openPlanning(page);
    await expect(section.getByText(say('ui.planning.disk'))).toBeVisible();
    const status = section.getByRole('button', { name: say('ui.planning.status'), exact: true });
    const roadmap = section.getByRole('button', { name: say('ui.planning.roadmap'), exact: true });
    await expect(status).toHaveAccessibleDescription(say('ui.planning.statusPurpose'));
    await expect(roadmap).toHaveAccessibleDescription(say('ui.planning.roadmapPurpose'));
    await status.focus();
    await page.keyboard.press('Enter');
    const report = section.locator('.planning-report');
    await expect(status).toBeFocused();
    const action = report.locator('.planning-next');
    await expect(action).toContainText(say('ui.planning.next', { action: say('planning.label.clarify') }));
    const citation = action.getByRole('button', { name: say('ui.planning.open', { path: 'booking/spec.md', line: 5 }) });
    await citation.focus();
    await page.keyboard.press('Enter');
    const editor = page.getByRole('textbox', { name: say('ui.app.editor') });
    await expect(editor).toBeFocused();
    expect(await editor.evaluate((field: HTMLTextAreaElement) => field.value.slice(field.selectionStart, field.selectionEnd))).toBe(decision);

    await roadmap.click();
    await expect(roadmap).toHaveAttribute('aria-pressed', 'true');
    await expect(report).toContainText(say('ui.planning.noDependencies'));
    await expect(report.getByRole('heading', { name: say('ui.planning.dependencyOrder') })).toHaveCount(0);
    const edited = '# Inserted local line\n' + await editor.inputValue();
    await editor.fill(edited);
    await status.click();
    await expect(action.getByText('booking/spec.md:5', { exact: false })).toBeVisible();
    await expect(action.getByText(say('ui.planning.revisionMismatch'), { exact: false })).toBeVisible();
    await expect(citation).toHaveCount(0);
    await expect(editor).toHaveValue(edited);
    expect((await new AxeBuilder({ page }).include('.planning').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([]);
  });
}

for (const language of ['en', 'es'] as const) {
  test(`${language.toUpperCase()} planning cites the blocking declarations and shows the default next step`, async ({ page, workspace }) => {
    const say = (key: Parameters<typeof t>[1], params?: Record<string, string | number>) => t(language, key, params);
    await writeFeature(workspace.root, 'specs/001-booking',
      '# Booking\nDepends on: specs/002-inventory\nDepends on: specs/003-payment\nDepends on: specs/004-unknown\n');
    await writeFeature(workspace.root, 'specs/002-inventory', 'Status: planned\n');
    await writeFeature(workspace.root, 'specs/003-payment', 'Status: blocked\n');
    await writeFeature(workspace.root, 'specs/004-unknown', '# Unknown status\n');
    const tickets = '_bmad-output/epic-review/tickets';
    await mkdir(join(workspace.root, tickets), { recursive: true });
    await writeFile(join(workspace.root, tickets, 'tickets.toml'), '[[entry]]\nid = 1\ntitle = "Review"\nafter = []\n');
    await writeFile(join(workspace.root, tickets, 'story-review.md'), '---\nid: 1\nrefined: false\n---\n');

    await page.goto(`${workspace.url}/?lang=${language}`);
    const path = 'specs/001-booking/spec.md';
    await expect(page.getByTitle(path)).toBeVisible();
    const section = page.locator('.planning');
    await openPlanning(page);
    await section.getByRole('button', { name: say('ui.planning.status'), exact: true }).click();
    const action = section.locator('.planning-units li').filter({ has: page.getByRole('heading', { name: /specs\/001-booking/ }) }).locator('.planning-next');
    await expect(action).toContainText(say('ui.planning.next', { action: say('planning.label.resolve-dependency') }));
    await expect(action.getByRole('button')).toHaveText([path + ':2', path + ':3']);
    await action.getByRole('button', { name: say('ui.planning.open', { path, line: 3 }) }).click();
    const editor = page.getByRole('textbox', { name: say('ui.app.editor') });
    await expect(editor).toBeFocused();
    expect(await editor.evaluate((field: HTMLTextAreaElement) => field.value.slice(field.selectionStart, field.selectionEnd)))
      .toBe('Depends on: specs/003-payment');
    const refine = section.locator('.planning-next').filter({ hasText: say('ui.planning.next', { action: say('planning.label.refine') }) });
    await expect(refine).toContainText(tickets + '/story-review.md:3');
    await expect(section.locator('.planning-next').filter({ hasText: say('ui.planning.next', { action: say('planning.label.review-evidence') }) }).first()).toBeVisible();
  });
}

for (const es of [false, true]) {
  test(`${es ? 'ES' : 'EN'} folder import reads planning metadata without including it in EPIC`, async ({ page, workspace, browserName }, testInfo) => {
    // Keep the import outside the served workspace so its disk auto-load cannot pick it up.
    await page.goto(workspace.url);
    if (es) await page.getByRole('button', { name: 'Switch to Spanish', exact: true }).click();
    await expect(reloadButton(page, es)).toBeVisible();
    const dir = testInfo.outputPath('imported');
    for (const [path, content] of Object.entries({
      'kitty-specs/release/spec.md': '# Release',
      'kitty-specs/release/tasks/WP01-check.md': '- [x] Check',
      'kitty-specs/release/status.events.jsonl': '{"at":"2026-03-01T10:00:00Z","wp_id":"WP01","to_lane":"done","event_id":"B"}',
      'openspec/changes/booking/.openspec.yaml': 'schema: local',
      'openspec/changes/booking/proposal.md': '# Booking',
      'openspec/schemas/local/schema.yaml': 'name: local\nversion: 1\nartifacts:\n  - id: design\n    generates: design.md',
      '_bmad-output/epic-booking/tickets/tickets.toml': '[[entry]]\nid = 1\ntitle = "Reserve seat"',
      'node_modules/_bmad-output/epic-ignored/tickets/tickets.toml': '[[entry]]\nid = 1\ntitle = "Excluded ticket"',
    })) {
      await mkdir(join(dir, path, '..'), { recursive: true });
      await writeFile(join(dir, path), content);
    }
    await chooseWorkbenchSource(page, 'folder');
    const chooser = page.waitForEvent('filechooser');
    await page.locator('.sources-detail').getByRole('button', { name: t(es ? 'es' : 'en', 'ui.source.importFolder'), exact: true }).click();
    await (await chooser).setFiles(dir);
    const section = page.locator('.planning');
    await openPlanning(page);
    const say = (key: Parameters<typeof t>[1]) => t(es ? 'es' : 'en', key);
    await expect(section.getByText(say('ui.planning.memory'))).toBeVisible();
    await expect(section.getByRole('button', { name: say('ui.planning.impact'), exact: true })).toHaveCount(0);
    await section.getByRole('button', { name: say('ui.planning.roadmap'), exact: true }).click();
    const report = section.locator('.planning-report');
    await expect(report).toContainText('kitty-specs/release/status.events.jsonl:1');
    await expect(report).toContainText('_bmad-output/epic-booking/tickets/tickets.toml:1');
    await expect(report).toContainText('Reserve seat');
    // WebKit's folder selection may omit dotfiles such as .openspec.yaml.
    if (browserName === 'chromium') await expect(report).toContainText('openspec/schemas/local/schema.yaml:4');
    await expect(report).not.toContainText('Excluded ticket');
    await expect(report).not.toContainText('imported/');
    const exported = page.waitForEvent('download');
    await page.getByRole('button', { name: '↓ JSON', exact: true }).click();
    const assessment = JSON.parse(await readFile(await (await exported).path(), 'utf8'));
    expect(assessment.artifacts.map((a: { path: string }) => a.path).sort()).toEqual([
      'kitty-specs/release/spec.md', 'kitty-specs/release/tasks/WP01-check.md', 'openspec/changes/booking/proposal.md',
    ]);
  });
}

for (const es of [false, true]) {
  test(`${es ? 'ES' : 'EN'} source actions group file import and keep draft review separate`, async ({ page, workspace, browserName }, testInfo) => {
    const lang = es ? 'es' : 'en';
    const say = (key: Parameters<typeof t>[1]) => t(lang, key);
    const source = '# Imported review file\n';
    const file = testInfo.outputPath('imported-review.md');
    await mkdir(join(file, '..'), { recursive: true });
    await writeFile(file, source);
    await page.goto(workspace.url);
    if (es) await page.getByRole('button', { name: 'Switch to Spanish', exact: true }).click();
    await chooseWorkbenchSource(page, 'files');
    const panel = page.locator('.sources-detail');
    const chooser = page.waitForEvent('filechooser');
    await panel.getByRole('button', { name: say('ui.source.import'), exact: true }).press('Enter');
    await (await chooser).setFiles(file);
    const editor = page.getByRole('textbox', { name: say('ui.app.editor') });
    await expect(editor).toHaveValue(source);

    await chooseWorkbenchSource(page, 'draft');
    const draftText = es ? 'RF-001: El sistema DEBE reservar una plaza.' : 'FR-001: The system MUST reserve a seat.';
    await panel.getByRole('textbox', { name: say('ui.source.specText') }).fill(draftText);
    await panel.getByRole('button', { name: say('ui.source.analyzeText') }).click();
    await expect(editor).toHaveValue(draftText);
    await chooseWorkbenchSource(page, 'draft');
    await expect(panel.getByRole('textbox', { name: say('ui.source.specText') })).toHaveValue('');
    expect((await new AxeBuilder({ page }).include('.source-panel').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([]);
  });
}

/** A narrow window shows the list or the detail of a capture, one at a time. */
async function openCapturePane(page: Page, pane: 'summary' | 'list') {
  const [shown, way] = pane === 'summary' ? ['.reading-summary', '.capture-summary-row'] : ['.capture-list', '.capture-steps button'];
  if (!await page.locator(shown).isVisible()) await page.locator(way).first().click();
  await expect(page.locator(shown)).toBeVisible();
}

test('Lifecycle snapshot cites original fields locally and preserves an unknown dependency', async ({ page, workspace }) => {
  await page.goto(workspace.url + '/?lang=es');
  await page.waitForLoadState('networkidle');
  const requests: string[] = [];
  page.on('request', request => requests.push(request.method()));
  await chooseWorkbenchSource(page, 'snapshot');
  const panel = page.locator('.lifecycle-snapshot');
  await panel.getByLabel('Archivo de snapshot').setInputFiles('fixtures/lifecycle/jira-cloud-es.json');
  const capture = page.locator('.capture-workspace');
  await expect(capture.getByRole('status').first()).toHaveText('Snapshot cargado');
  await openCapturePane(page, 'summary');
  const evidence = capture.locator('.capture-raw pre');
  await expect(evidence).toBeHidden();
  await capture.getByText('Evidencia como texto').click();
  await expect(evidence).toBeVisible();
  await expect(evidence).toContainText('cobertura parcial');
  await expect(evidence).not.toContainText('60 minutos');
  await openCapturePane(page, 'list');
  await capture.getByRole('option', { name: /BOOK-42/ }).click();
  await expect(evidence).toContainText('customfield_10032');
  await expect(evidence).toContainText('NO DEBE cobrar');
  await expect(capture.locator('.capture-fields')).toContainText('NO DEBE cobrar');
  await openCapturePane(page, 'list');
  // The number that Jira gives an issue inside is not a name: without a key or a title field, the item says that no title was read.
  await capture.getByRole('option', { name: /Título no leído 2/ }).click();
  await expect(capture.locator('.capture-item .capture-fields')).toContainText('No recibido');
  await expect(evidence).toContainText('desconocida');
  await expect(evidence).not.toContainText('NO DEBE cobrar');
  await expect(capture.locator('.capture-item')).not.toContainText('NO DEBE cobrar');
  await chooseWorkbenchSource(page, 'snapshot');
  await panel.getByLabel('Archivo de snapshot').setInputFiles({
    name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{"schemaVersion":"9.0"}'),
  });
  await expect(panel.getByRole('alert')).toContainText('no es un snapshot');
  await expect(capture).toHaveCount(0);
  expect(requests).toEqual([]);
});

test('Lifecycle guides the three CLI captures offline and escapes shell arguments', async ({ page, workspace }) => {
  await page.goto(workspace.url + '/?lang=es');
  await page.waitForLoadState('networkidle');
  const requests: string[] = [];
  page.on('request', request => requests.push(request.url()));
  await chooseWorkbenchSource(page, 'snapshot');
  const panel = page.locator('.lifecycle-snapshot');
  await panel.getByText('Preparar una captura del proveedor').press('Enter');
  await panel.getByLabel('Organización').fill('booking-lab');
  await panel.getByLabel('Proyecto', { exact: true }).fill("-Reservas 'EN'");
  await panel.getByLabel('Ruta de área').fill("Reservas $(touch demo)");
  await panel.getByLabel('IDs de elementos').fill('4, 5');
  await panel.getByRole('button', { name: 'Preparar comando' }).click();
  const command = panel.getByLabel('Comando de terminal');
  await expect(command).toHaveValue(/--area='Reservas \$\(touch demo\)' --ids='4,5'/);
  expect(await command.inputValue()).toContain("--project='-Reservas '\\''EN'\\'''");

  await panel.getByRole('combobox', { name: 'Proveedor', exact: true }).selectOption('jira-cloud');
  await expect(command).toHaveCount(0);
  await panel.getByLabel('Subdominio del sitio').fill('booking-lab');
  await panel.getByLabel('Proyecto', { exact: true }).fill('STLAB');
  await panel.getByLabel('ID del campo de criterios').fill('customfield_10042');
  await panel.getByLabel('Claves de incidencias').fill('STLAB-1,STLAB-2');
  await panel.getByRole('button', { name: 'Preparar comando' }).click();
  await expect(command).toHaveValue(/lifecycle-read jira-cloud .*--criteria-field='customfield_10042'/);

  await panel.getByRole('combobox', { name: 'Proveedor', exact: true }).selectOption('github-projects');
  await panel.getByLabel('Usuario de GitHub').fill('booking-lab');
  await panel.getByLabel('Número de Project personal').fill('7');
  await panel.getByRole('button', { name: 'Preparar comando' }).click();
  await expect(command).toHaveValue(/lifecycle-read github-projects --tenant='booking-lab' --project='7' --language es/);
  await panel.getByLabel('Archivo de snapshot').setInputFiles('fixtures/lifecycle/github-projects-es.json');
  await expect(page.locator('.capture-workspace').getByRole('status').first()).toHaveText('Snapshot cargado');
  await openCapturePane(page, 'summary');
  await expect(page.locator('.capture-raw pre')).toContainText('cobertura parcial');
  expect(requests).toEqual([]);
});

test('Lifecycle guide validates personal Project numbers and prepares an English capture', async ({ page, workspace }) => {
  await page.goto(workspace.url + '/?lang=en');
  await chooseWorkbenchSource(page, 'snapshot');
  const panel = page.locator('.lifecycle-snapshot');
  await panel.getByText('Prepare a provider capture').press('Enter');
  await panel.getByRole('combobox', { name: 'Provider', exact: true }).selectOption('github-projects');
  await panel.getByLabel('GitHub user').fill('booking-lab');
  await panel.getByLabel('Personal Project number').fill('0');
  await panel.getByRole('button', { name: 'Prepare command' }).click();
  await expect(panel.getByRole('alert')).toContainText('Check the provider scope');
  await expect(panel.getByLabel('Terminal command')).toHaveCount(0);
  await panel.getByLabel('Personal Project number').fill('7');
  await panel.getByRole('button', { name: 'Prepare command' }).click();
  await expect(panel.getByLabel('Terminal command')).toHaveValue(/set -C; .*--language en > github-projects-capture.json/);
});

test('a limit named in the page banner is explained beside the alert, in the language of the view', async ({ page, workspace }) => {
  await page.goto(workspace.url + '/?lang=es');
  await expect(page.locator('.empty-repository')).toBeVisible();
  await page.route('**/api/github', route => route.fulfill({ status: 400, json: { error: 'More than 100 candidate files.', reason: 'github-files' } }));
  await chooseWorkbenchSource(page, 'public-github');
  await page.getByPlaceholder('owner/repo').fill('owner/repo');
  await page.getByPlaceholder('owner/repo').press('Enter');
  const banner = page.locator('.notice.error');
  await expect(banner.getByRole('alert')).toContainText('más de 100 documentos de specs');
  await expect(banner.getByRole('alert').getByRole('button')).toHaveCount(1);
  await banner.locator('.hint-trigger').click();
  await expect(banner.locator('.hint-card')).toContainText('Cada documento es una petición');
  await page.keyboard.press('Escape');
  await expect(banner.locator('.hint-card')).toBeHidden();
  await page.getByRole('button', { name: 'Cambiar a inglés', exact: true }).click();
  await expect(banner.getByRole('alert')).toContainText('more than 100 specification documents');
  expect((await new AxeBuilder({ page }).include('.notice').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([]);

  await page.locator('.main-tabs').getByRole('button', { name: 'History', exact: true }).click();
  await expect(page.locator('main.single:visible')).toContainText('the last 20 analyses');
});

test('neighbouring columns share the line of their headings and the start of their content', async ({ page, workspace }) => {
  await writeFeature(workspace.root, 'specs/001-first', 'FR-001: The first system MUST be fast.\n');
  await writeFeature(workspace.root, 'specs/002-second', 'FR-002: The second system MUST be fast.\n');
  await page.goto(workspace.url);
  await expect(row(page, 'specs/001-first')).toBeVisible();
  // The fonts of each system differ in width. In one of the same width everywhere, every heading takes one line.
  await page.evaluate(() => { document.body.style.fontFamily = 'Arial, "Liberation Sans"'; });
  const boxes = async (selectors: string[]) => {
    const found = await Promise.all(selectors.map(selector => page.locator(selector).first().boundingBox()));
    return found.map(box => ({ middle: box!.y + box!.height / 2, top: box!.y }));
  };
  // A panel that sits below the others starts its own line.
  const beside = await page.locator('.detail-content').evaluate(node => getComputedStyle(node).position === 'sticky');
  if (page.viewportSize()!.width <= 760) return;
  const headings = ['.source-panel .panel-title', '.analysis .panel-title', ...beside ? ['.detail-panel .panel-title'] : []];
  const starts = ['.source-panel .source-card', '.analysis .scope-name', ...beside ? ['.detail-panel .document-path'] : []];
  const [first, ...others] = await boxes(headings);
  for (const { middle } of others) expect(Math.abs(middle - first.middle)).toBeLessThanOrEqual(1);
  const [start, ...rest] = await boxes(starts);
  for (const { top } of rest) expect(Math.abs(top - start.top)).toBeLessThanOrEqual(1);
  // A closed panel keeps its button on the same line.
  await page.getByRole('button', { name: 'Collapse Documents', exact: true }).click();
  const [toggle] = await boxes(['.source-panel .panel-toggle']);
  expect(Math.abs(toggle.middle - first.middle)).toBeLessThanOrEqual(1);
  if (!beside) return;
  await page.getByRole('button', { name: 'Collapse Document text', exact: true }).click();
  const [right] = await boxes(['.detail-panel .panel-toggle']);
  expect(Math.abs(right.middle - first.middle)).toBeLessThanOrEqual(1);
});

/** Holds the next read of the local workspace until the caller releases it. */
async function holdRead(page: Page) {
  let release!: () => void; let started!: () => void;
  const held = new Promise<void>(done => { release = done; });
  const entered = new Promise<void>(done => { started = done; });
  await page.route('**/api/workspace*', async route => { started(); await held; await route.continue(); }, { times: 1 });
  return { entered, release };
}
const assessed = (page: Page, name: string) => expect(page.locator('.scope-name strong')).toHaveText(name);

test('a feature opened while a refresh is reading stays open when the answer arrives', async ({ page, workspace }) => {
  await writeFeature(workspace.root, 'specs/001-first', 'FR-001: The first system MUST be fast.\n');
  await writeFeature(workspace.root, 'specs/002-second', 'FR-002: The second system MUST be fast.\n');
  await page.goto(workspace.url);
  await row(page, 'specs/001-first').click();
  await assessed(page, 'specs/001-first');
  const { entered, release } = await holdRead(page);
  await reloadButton(page).click();
  await entered;
  await row(page, 'specs/002-second').click();
  await assessed(page, 'specs/002-second');
  await writeFeature(workspace.root, 'specs/002-second', 'FR-002: The second system MUST answer.\n');
  release();
  await expect(page.getByRole('textbox', { name: 'Document text editor' })).toHaveValue('FR-002: The second system MUST answer.\n');
  await assessed(page, 'specs/002-second');
  await expect(row(page, 'specs/002-second')).toHaveAttribute('aria-selected', 'true');
});

test('a refresh that leaves one feature shows the whole source again, without saying that it is gone', async ({ page, workspace }) => {
  await writeFile(join(workspace.root, 'AGENTS.md'), '# Agents\n');
  await writeFeature(workspace.root, 'specs/001-first', 'FR-001: The first system MUST be fast.\n');
  await writeFeature(workspace.root, 'specs/002-second', 'FR-002: The second system MUST be fast.\n');
  await writeFile(join(workspace.root, 'specs/002-second/notes.md'), '# Notes\n');
  await page.goto(workspace.url);
  await row(page, 'specs/001-first').click();
  await assessed(page, 'specs/001-first');
  await rm(join(workspace.root, 'specs/002-second/spec.md'));
  await reloadButton(page).click();
  await expect(page.locator('.scope-name')).toHaveCount(0);
  const count = Number(/(\d+) documents/.exec(await page.locator('.source-panel .source-card').innerText())![1]);
  await expect(page.getByRole('treeitem')).toHaveCount(count);
  await expect(page.getByTitle('specs/001-first/spec.md')).toHaveAttribute('aria-current', 'true');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('the list stays where a person left it while they type in an open feature', async ({ page, workspace }) => {
  for (let i = 1; i <= 40; i++) await writeFeature(workspace.root, `specs/${String(i).padStart(3, '0')}-item`, `FR-${i}: Item ${i} MUST be fast.\n`);
  await page.goto(workspace.url);
  await row(page, 'specs/002-item').click();
  await assessed(page, 'specs/002-item');
  const list = page.locator('.document-list');
  expect(await list.evaluate(node => node.scrollHeight > node.clientHeight)).toBe(true);
  const top = await list.evaluate(node => { node.scrollTop = node.scrollHeight; return node.scrollTop; });
  const editor = page.getByRole('textbox', { name: 'Document text editor' });
  await editor.fill('FR-2: Item 2 MUST be faster.');
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeEnabled();
  expect(await list.evaluate(node => node.scrollTop)).toBe(top);
});

test('a search finds the documents outside a feature, also from an open feature, and Enter opens them', async ({ page, workspace }) => {
  await writeFile(join(workspace.root, 'AGENTS.md'), '# Agents\n\nFollow the specs.\n');
  await mkdir(join(workspace.root, 'notes'));
  await writeFile(join(workspace.root, 'notes/plan.md'), '# Plan\n\nOpen in Zanzibar.\n');
  for (let i = 1; i <= 8; i++) await writeFeature(workspace.root, `specs/${String(i).padStart(3, '0')}-item`, `FR-${i}: Item ${i} MUST be fast.\n`);
  await page.goto(workspace.url);
  // Eight features and two more documents are ten places to look in.
  const search = page.getByRole('searchbox', { name: 'Search all content' });
  const editor = page.getByRole('textbox', { name: 'Document text editor' });
  // Enter chooses among results: with nothing to look for, it opens nothing.
  await assessed(page, 'All documents');
  await search.press('Enter');
  await assessed(page, 'All documents');
  // The instructions belong to every feature, so they open inside the one that is open. Another document widens the scope.
  for (const [from, query, path, to] of [['All documents', 'agents.md', 'AGENTS.md', 'All documents'],
    ['specs/003-item', 'agents.md', 'AGENTS.md', 'specs/003-item'], ['specs/003-item', 'zanzibar', 'notes/plan.md', 'All documents']]) {
    if (from !== 'All documents') await row(page, from).click();
    await assessed(page, from);
    await search.fill(query);
    await expect(page.locator('.source-panel .capture-count')).toContainText('1 of 10');
    await expect(row(page, path)).toBeVisible();
    await search.press('Enter');
    await expect(editor).toHaveValue(path === 'AGENTS.md' ? '# Agents\n\nFollow the specs.\n' : '# Plan\n\nOpen in Zanzibar.\n');
    await assessed(page, to);
    await page.getByRole('button', { name: 'Clear search' }).click();
    await expect(search).toHaveValue('');
    await expect(search).toBeFocused();
  }
  // In the feature that is already open, a match in its text leads to the document that holds it.
  await writeFile(join(workspace.root, 'specs/003-item/plan.md'), '# Plan\n\nUse a Lanzarote queue.\n');
  await reloadButton(page).click();
  await expect(page.locator('.source-panel .source-card')).toContainText('11 documents');
  await row(page, 'specs/003-item').click();
  await search.fill('lanzarote');
  await search.press('Enter');
  await expect(editor).toHaveValue(/Lanzarote/);
  await assessed(page, 'specs/003-item');
  // The instructions are listed once, below the open feature, also when a search finds both.
  await search.fill('specs');
  await expect(row(page, 'specs/001-item')).toBeVisible();
  await expect(row(page, 'AGENTS.md')).toHaveCount(1);
});

test('a search ends with its source, and a refresh keeps it', async ({ page, workspace }) => {
  for (let i = 1; i <= 12; i++) await writeFeature(workspace.root, `specs/${String(i).padStart(3, '0')}-item`, `FR-${i}: Item ${i} MUST be fast.\n`);
  await page.goto(workspace.url);
  const search = page.getByRole('searchbox', { name: 'Search all content' });
  await search.fill('004');
  await expect(page.getByRole('treeitem')).toHaveCount(1);
  const read = page.waitForResponse('**/api/workspace');
  await reloadButton(page).click();
  await read;
  await expect(reloadButton(page)).not.toHaveAttribute('aria-disabled', 'true');
  await expect(search).toHaveValue('004');
  await chooseWorkbenchSource(page, 'examples');
  await page.getByRole('button', { name: 'Spec + plan + tasks', exact: true }).click();
  await expect(page.getByRole('treeitem')).toHaveCount(3);
  await expect(page.locator('.source-panel .capture-count')).toHaveCount(0);
});

test('the tree follows the arrow, Home, End and Space keys, and a feature named loose keeps its own place', async ({ page, workspace }) => {
  await writeFile(join(workspace.root, 'AGENTS.md'), '# Agents\n');
  await writeFeature(workspace.root, 'loose', 'FR-001: The loose system MUST be fast.\n');
  await writeFeature(workspace.root, 'specs/002-second', 'FR-002: The second system MUST be fast.\n');
  const errors: string[] = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(workspace.url);
  const tree = page.getByRole('tree', { name: 'Features and documents' });
  const at = () => tree.evaluate(node => document.getElementById(node.getAttribute('aria-activedescendant')!)?.querySelector('strong')?.textContent);
  await expect(tree.getByRole('treeitem')).toHaveCount(4);
  await tree.focus();
  await page.keyboard.press('End');
  await expect.poll(at).toBe('Outside a feature');
  // Right opens a closed group and then enters it. Left goes back to it and closes it.
  const group = tree.getByRole('treeitem', { name: /^Outside a feature/ });
  await page.keyboard.press('ArrowRight');
  await expect(group).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('ArrowRight');
  await expect.poll(at).toBe('AGENTS.md');
  await page.keyboard.press('ArrowLeft');
  await expect.poll(at).toBe('Outside a feature');
  await page.keyboard.press('ArrowLeft');
  await expect(group).toHaveAttribute('aria-expanded', 'false');
  await expect(tree.locator('.active')).toHaveCount(1);
  await page.keyboard.press('Home');
  const first = await at();
  expect(first).not.toBe('Outside a feature');
  await page.keyboard.press(' ');
  await expect(tree.locator('[aria-selected="true"] strong')).toHaveText(first!);
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowUp');
  expect(errors.filter(text => text.includes('same key'))).toEqual([]);
});

test('the features changed on the branch come first and are marked, and a feature being read says so', async ({ page, workspace }) => {
  for (const [id, name] of [['001', 'first'], ['002', 'second'], ['003', 'third']]) await writeFeature(workspace.root, `specs/${id}-${name}`, `FR-${id}: The ${name} system MUST be fast.\n`);
  // Shared instructions and an unchanged document at the top: neither makes the top folder a changed feature.
  await writeFile(join(workspace.root, 'AGENTS.md'), '# Agents\n');
  await writeFile(join(workspace.root, 'spec.md'), 'FR-009: The top MUST be fast.\n');
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'init.defaultBranch=main', ...args], { cwd: workspace.root });
  git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'base');
  await writeFeature(workspace.root, 'specs/003-third', 'FR-003: The third system MUST answer.\n');
  await served(workspace.root, { changed: true, base: 'HEAD' }, async url => {
    await page.goto(url);
    await assessed(page, 'Changed on this branch');
    await expect(page.locator('.document-list [aria-level="1"] strong')).toHaveText(['003-third', '001-first', '002-second', 'Top folder', 'Outside a feature']);
    await expect(row(page, 'specs/003-third')).toContainText('Changed');
    await expect(row(page, 'specs/001-first')).not.toContainText('Changed');
    await expect(row(page, '(root)')).not.toContainText('Changed');
    const { entered, release } = await holdRead(page);
    await row(page, 'specs/001-first').click();
    await entered;
    await expect(row(page, 'specs/001-first')).toContainText('Reading…');
    await expect(row(page, 'specs/001-first')).toHaveAttribute('aria-busy', 'true');
    release();
    await assessed(page, 'specs/001-first');
    await expect(row(page, 'specs/001-first')).not.toHaveAttribute('aria-busy', 'true');
  });
});

test('the documents at the top of the source have one name everywhere', async ({ page, workspace }) => {
  await writeFile(join(workspace.root, 'spec.md'), 'FR-001: The system MUST be fast.\n');
  await writeFeature(workspace.root, 'specs/002-second', 'FR-002: The second system MUST be fast.\n');
  await page.goto(workspace.url);
  await page.getByRole('treeitem', { name: /^Top folder/ }).click();
  await assessed(page, 'Top folder');
  await expect(page.locator('body')).not.toContainText('(root)');
  await page.locator('.main-tabs').getByRole('button', { name: 'History', exact: true }).click();
  await expect(page.locator('main.single:visible')).toContainText('Top folder');
  await expect(page.locator('main.single:visible')).not.toContainText('(root)');
});
