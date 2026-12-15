import { test, expect } from '@playwright/test';
import { build } from 'esbuild';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { analyze } from '../../src/core/analyze.js';
import { readScope } from '../../src/node/workspace.js';
import { indexWorkspace } from '../../src/node/scope.js';
import { bindWorkspace } from '../../src/node/scoped-review.js';
import { presentation, summaryLine } from '../../src/core/presentation.js';
import { PRODUCT_VERSION } from '../../src/version.js';
import { t } from '../../src/core/i18n.js';

// The Codex viewer inside a minimal MCP Apps host: it answers initialize and assess_worktree.
async function viewerHtml() {
  const script = await build({ entryPoints: ['integrations/codex/viewer.ts'], bundle: true, platform: 'browser', target: 'es2022', format: 'iife', write: false });
  return (await readFile('integrations/codex/viewer.html', 'utf8')).replace('<!-- VIEWER_SCRIPT -->', () => '<script>' + script.outputFiles[0].text + '</script>');
}

// A feature whose every dimension is assessed: the complete fixture without its glossary, which scores below the reachable maximum.
async function writeCompleteFeature(root: string, id: string) {
  await mkdir(join(root, id), { recursive: true });
  for (const name of ['spec.md', 'plan.md', 'tasks.md']) {
    const text = await readFile(join('fixtures/en-complete/specs/booking', name), 'utf8');
    await writeFile(join(root, id, name), text.replace(/## Glossary\n[^#]*/, ''));
  }
}

for (const locale of ['en-US', 'es-ES']) test(`${locale} Codex viewer shows the shared title, summary, dimensions, finding card, reachable maximum and disclaimer`, async ({ page }) => {
  const es = locale.startsWith('es');
  const root = await mkdtemp(join(tmpdir(), 'spectorque-viewer-'));
  try {
    for (const [id, text] of [['specs/001-a', '- FR-001: The system MUST be fast.\n'], ['specs/002-b', '- FR-001: The system MUST be fast.\n- FR-002: The system MUST respond as needed.\n']]) {
      await mkdir(join(root, id), { recursive: true });
      await writeFile(join(root, id, 'spec.md'), '# Spec\n\n' + text);
    }
    await writeCompleteFeature(root, 'specs/003-c');
    const binding = await bindWorkspace(root);
    const expected = (await binding.assess('specs/002-b')).assessment;
    const complete = (await binding.assess('specs/003-c')).assessment.summary;
    // 003-c totals below its reachable maximum, so the test tells the two numbers apart.
    expect(complete.score).not.toBe(complete.reachable);
    await page.exposeFunction('assessWorktree', async (args: { feature: string | null; changed?: boolean }) =>
      ({ ...await binding.assess(args.feature), changed: Boolean(args.changed) }));
    await page.setContent('<iframe id="viewer" style="width:900px;height:900px"></iframe>');
    await page.evaluate(({ html, locale }) => {
      const frame = document.querySelector('iframe')!;
      addEventListener('message', async event => {
        const message = event.data;
        const reply = (result: unknown) => frame.contentWindow!.postMessage({ jsonrpc: '2.0', id: message.id, result }, '*');
        if (message.method === 'ui/initialize') reply({ protocolVersion: '2026-01-26', hostContext: { locale } });
        if (message.method === 'tools/call' && message.params.name === 'assess_worktree') {
          reply({ _meta: { assessmentView: await (window as unknown as { assessWorktree: (args: unknown) => Promise<unknown> }).assessWorktree(message.params.arguments) } });
        }
      });
      frame.srcdoc = html;
    }, { html: await viewerHtml(), locale });
    const viewer = page.frameLocator('#viewer');
    await expect(viewer.getByRole('heading', { level: 1 })).toHaveText('SpecTorque ' + PRODUCT_VERSION);
    const scope = viewer.getByRole('combobox', { name: es ? 'Selecciona el alcance' : 'Select scope' });
    await expect(scope.locator('option')).toHaveText([es ? 'Todos los documentos' : 'All documents', es ? 'Cambiado en esta rama' : 'Changed on this branch', 'specs/001-a', 'specs/002-b', 'specs/003-c']);
    await scope.selectOption('specs/002-b');
    await expect(scope).toHaveValue('specs/002-b');
    // 98b (#98): the viewer shows the shared presentation text, engine messages included, in its language.
    const { findingCard, summaryLine: localSummary } = presentation(es ? 'es' : 'en');
    await expect(viewer.getByText(localSummary(expected), { exact: true })).toBeVisible();
    // #172: the same segmented bars and legend as every host.
    const local = presentation(es ? 'es' : 'en');
    await expect(viewer.locator('pre').first()).toHaveText([...local.dimensionLines(expected), local.barLegend].join('\n'));
    await expect(viewer.getByRole('img', { name: new RegExp('^' + expected.dimensions[0].id + ' ') }).first()).toBeAttached();
    // #188: the decisions section counts recognized markers, and its empty state matches the workbench's catalog text.
    expect(expected.decisions).toHaveLength(0);
    await expect(viewer.getByText('0 ' + t(es ? 'es' : 'en', 'ui.app.decisionMarkers', { count: 0 }), { exact: true })).toBeAttached();
    await expect(viewer.getByText(t(es ? 'es' : 'en', 'ui.app.noDecisions'), { exact: true })).toBeAttached();
    const [heading, location, message, evidence, fix] = findingCard(expected, 0);
    await expect(viewer.getByText(heading, { exact: true })).toBeVisible();
    await expect(viewer.getByText(location, { exact: true })).toBeVisible();
    await expect(viewer.getByText(evidence, { exact: true })).toBeVisible();
    await expect(viewer.getByText(fix, { exact: true })).toBeVisible();
    await expect(viewer.getByText(message, { exact: true })).toBeVisible();
    if (es) expect(message).not.toBe(expected.findings[0].message);
    // D3: the finding heading names its severity in the view's language.
    expect(heading.endsWith(' · ' + t(es ? 'es' : 'en', `report.severity.${expected.findings[0].severity}`))).toBe(true);
    if (es && expected.findings[0].severity !== 'error') expect(heading.endsWith(' · ' + expected.findings[0].severity)).toBe(false);
    // O2: the dimension names under the assessment details are in the view's language.
    for (const dim of expected.dimensions) {
      const name = local.title('dimension', dim.id, dim.title);
      if (es) expect(name).not.toBe(dim.title);
      await expect(viewer.locator('details li').filter({ hasText: new RegExp('^' + dim.id + ' ' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' · ') })).toHaveCount(1);
    }
    // #134: an incomplete assessment states no reachable maximum in either language. The 002-b finding location
    // above proves this is 002-b's report, not the initial all-documents one.
    await expect(viewer.getByText(es ? /^Evaluación incompleta · / : /^Incomplete assessment · /)).toBeVisible();
    await expect(viewer.getByText(/highest reachable|máximo alcanzable/i)).toHaveCount(0);
    const previous = viewer.getByRole('button', { name: es ? 'Anterior' : 'Previous', exact: true });
    const next = viewer.getByRole('button', { name: es ? 'Siguiente' : 'Next', exact: true });
    await expect(previous).toBeDisabled();
    for (let i = 1; i < expected.findings.length; i++) {
      await next.click();
      await expect(viewer.getByText(findingCard(expected, i)[0], { exact: true })).toBeVisible();
    }
    await expect(next).toBeDisabled();
    await expect(previous).toBeEnabled();
    await expect(viewer.getByText(es ? 'Evidencia heurística, no un certificado de corrección.' : 'Heuristic evidence, not a correctness certificate.', { exact: true })).toBeVisible();
    // #134: a complete assessment states its reachable maximum next to the score, translated in the Spanish view.
    await scope.selectOption('specs/003-c');
    const score = `${complete.score}/${complete.maximum} (${es ? 'máximo alcanzable' : 'highest reachable'} ${complete.reachable}) · `;
    await expect(viewer.getByText(score)).toBeVisible();
    await expect(viewer.getByText(es ? /highest reachable/i : /máximo alcanzable/i)).toHaveCount(0);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('Codex viewer assesses every feature changed on the branch and hands that set to the workbench', async ({ page }) => {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-viewer-changed-'));
  const git = (...args: string[]) => promisify(execFile)('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'init.defaultBranch=main', ...args], { cwd: root });
  try {
    await git('init', '-q');
    for (const id of ['specs/001-a', 'specs/002-b']) {
      await mkdir(join(root, id), { recursive: true });
      await writeFile(join(root, id, 'spec.md'), '# Spec\n\n- FR-001: The system MUST be fast.\n');
    }
    await git('add', '-A'); await git('commit', '-qm', 'base');
    await git('update-ref', 'refs/remotes/origin/main', 'HEAD');
    await git('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');
    // 001-a is edited and 003-c is new; 002-b does not change.
    await writeFile(join(root, 'specs/001-a/spec.md'), '# Spec\n\n- FR-001: The system MUST respond as needed.\n');
    await mkdir(join(root, 'specs/003-c'), { recursive: true });
    await writeFile(join(root, 'specs/003-c/spec.md'), '# Spec\n\n- FR-001: The system MUST refund as needed.\n');
    const binding = await bindWorkspace(root);
    const expected = await analyze(await readScope(await indexWorkspace(root), { changed: true }));
    await page.exposeFunction('callTool', async (name: string, args: { feature: string | null; changed?: boolean; revision: string; findingId: string; replacement: string }) => name === 'assess_worktree'
      ? { _meta: { assessmentView: { ...await binding.assess(args.feature, { changed: args.changed }), changed: Boolean(args.changed) } } }
      : { _meta: { proposal: await binding.propose(args) } });
    await page.setContent('<iframe id="viewer" style="width:900px;height:900px"></iframe>');
    await page.evaluate(html => {
      const frame = document.querySelector('iframe')!;
      addEventListener('message', async event => {
        const message = event.data;
        const reply = (result: unknown) => frame.contentWindow!.postMessage({ jsonrpc: '2.0', id: message.id, result }, '*');
        if (message.method === 'ui/initialize') reply({ protocolVersion: '2026-01-26', hostContext: { locale: 'en-US' } });
        if (message.method === 'tools/call') reply(await (window as unknown as { callTool: (name: string, args: unknown) => Promise<unknown> }).callTool(message.params.name, message.params.arguments));
      });
      frame.srcdoc = html;
    }, await viewerHtml());
    const viewer = page.frameLocator('#viewer');
    const scope = viewer.getByRole('combobox', { name: 'Select scope' });
    await expect(scope.locator('option')).toHaveCount(5);
    await scope.selectOption({ label: 'Changed on this branch' });
    // The selector lists the changed features, and the report covers both of them at once.
    await expect(scope.locator('option')).toHaveText(['All documents', 'Changed on this branch', 'specs/001-a', 'specs/003-c']);
    await expect(scope).toHaveValue(':changed');
    await expect(viewer.getByText(summaryLine(expected), { exact: true })).toBeVisible();
    await viewer.getByText('Export in local workbench').click();
    const exported = JSON.parse(await viewer.getByRole('textbox', { name: 'Export selection' }).inputValue());
    expect(exported).toMatchObject({ feature: null, changed: true, revision: expected.id });
    // A preview reads the same changed set, so the assessment revision still matches.
    await viewer.getByText('Preview a change').first().click();
    const replacement = viewer.getByRole('textbox', { name: /Proposed replacement for line/ });
    await replacement.fill((await replacement.inputValue()).replace('as needed', '[NEEDS CLARIFICATION: define when]'));
    await viewer.getByRole('button', { name: 'Review change' }).click();
    await expect(viewer.getByText('Preview ready. The file is unchanged.')).toBeVisible();
    await viewer.getByText('Review in local workbench').click();
    expect(JSON.parse(await viewer.getByRole('textbox', { name: 'Review data' }).inputValue())).toMatchObject({ feature: null, changed: true, revision: expected.id });
    // Narrowed to one changed feature, the packets name that feature alone, as the workbench requires.
    await scope.selectOption('specs/001-a');
    await expect(scope).toHaveValue('specs/001-a');
    await expect(scope.locator('option')).toHaveText(['All documents', 'Changed on this branch', 'specs/001-a', 'specs/003-c']);
    await viewer.getByText('Export in local workbench').click();
    const narrowed = JSON.parse(await viewer.getByRole('textbox', { name: 'Export selection' }).inputValue());
    expect(narrowed.feature).toBe('specs/001-a');
    expect(narrowed).not.toHaveProperty('changed');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('Codex viewer names why the scope could not be assessed', async ({ page }) => {
  const causes: [string | undefined, RegExp, RegExp][] = [
    ['git', /needs a git work tree/, /necesita un work tree de git/],
    ['base', /missing or unusable.*\$spec-view changed develop/, /falta o no se puede usar.*\$spec-view changed develop/],
    ['limit', /more than 500 documents/, /más de 500 documentos/],
    ['feature', /feature is not in this worktree/, /funcionalidad seleccionada no está/],
    ['config', /\.spectorque\.json is invalid/, /\.spectorque\.json no es válida/],
    ['depth', /folders nested too deeply/, /carpetas anidadas a demasiada profundidad/],
    ['size', /document larger than 1 MB/, /documento de más de 1 MB/],
    [undefined, /Could not load the assessment/, /No se pudo cargar la evaluación/],
    ['constructor', /Could not load the assessment/, /No se pudo cargar la evaluación/],
  ];
  const html = await viewerHtml();
  for (const locale of ['en-US', 'es-ES']) for (const [reason, en, es] of causes) {
    await page.setContent('<iframe id="viewer" style="width:900px;height:600px"></iframe>');
    await page.evaluate(({ html, locale, reason }) => {
      const frame = document.querySelector('iframe')!;
      addEventListener('message', event => {
        const message = event.data;
        const reply = (result: unknown) => frame.contentWindow!.postMessage({ jsonrpc: '2.0', id: message.id, result }, '*');
        if (message.method === 'ui/initialize') reply({ protocolVersion: '2026-01-26', hostContext: { locale } });
        if (message.method === 'tools/call') reply({ isError: true, content: [{ type: 'text', text: 'The requested scope could not be assessed.' }], ...(reason ? { _meta: { scopeError: reason } } : {}) });
      });
      frame.srcdoc = html;
    }, { html, locale, reason });
    await expect(page.frameLocator('#viewer').locator('#status')).toHaveText(locale === 'es-ES' ? es : en);
  }
});

// #146: a preview that fails because the scope can no longer be read says why, instead of a wording hint.
test('Codex viewer names the scope cause when a preview fails', async ({ page }) => {
  const root = await mkdtemp(join(tmpdir(), 'spectorque-viewer-preview-'));
  try {
    await mkdir(join(root, 'specs/001-a'), { recursive: true });
    await writeFile(join(root, 'specs/001-a/spec.md'), '# Spec\n\n- FR-001: The system MUST be fast.\n');
    const binding = await bindWorkspace(root);
    const view = await binding.assess('specs/001-a');
    for (const locale of ['en-US', 'es-ES']) for (const [reason, en, es] of [
      ['feature', /feature is not in this worktree/, /funcionalidad seleccionada no está/],
      [undefined, /Could not preview this wording/, /No se pudo previsualizar el texto/],
    ] as [string | undefined, RegExp, RegExp][]) {
      await page.setContent('<iframe id="viewer" style="width:900px;height:900px"></iframe>');
      await page.evaluate(({ html, locale, reason, view }) => {
        const frame = document.querySelector('iframe')!;
        addEventListener('message', event => {
          const message = event.data;
          const reply = (result: unknown) => frame.contentWindow!.postMessage({ jsonrpc: '2.0', id: message.id, result }, '*');
          if (message.method === 'ui/initialize') reply({ protocolVersion: '2026-01-26', hostContext: { locale } });
          if (message.method === 'tools/call' && message.params.name === 'assess_worktree') reply({ _meta: { assessmentView: { ...view, changed: false } } });
          if (message.method === 'tools/call' && message.params.name === 'preview_refinement') reply({ isError: true, content: [{ type: 'text', text: 'The change could not be previewed.' }], ...(reason ? { _meta: { scopeError: reason } } : {}) });
        });
        frame.srcdoc = html;
      }, { html: await viewerHtml(), locale, reason, view });
      const viewer = page.frameLocator('#viewer');
      await viewer.locator('summary', { hasText: locale === 'es-ES' ? 'Previsualizar un cambio' : 'Preview a change' }).first().click();
      await viewer.locator('textarea').first().fill('- FR-001: The system MUST be [NEEDS CLARIFICATION: define fast].');
      await viewer.getByRole('button', { name: locale === 'es-ES' ? 'Revisar cambio' : 'Review change' }).first().click();
      await expect(viewer.locator('details [role="status"]').first()).toHaveText(locale === 'es-ES' ? es : en);
    }
  } finally { await rm(root, { recursive: true, force: true }); }
});
