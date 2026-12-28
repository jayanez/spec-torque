import * as vscode from 'vscode';
import assert from 'node:assert/strict';
import { appendFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { connect } from 'node:net';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium, type Browser, type Frame } from 'playwright';
import { unzipSync } from 'fflate';
import { presentation } from '../../../src/core/presentation.js';
import { indexWorkspace } from '../../../src/node/scope.js';
import { readScope } from '../../../src/node/workspace.js';

/** The webview's loopback workbench frame, other than one already seen. */
async function workbenchFrame(browser: Browser, except = ''): Promise<Frame | undefined> {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    for (const context of browser.contexts()) for (const page of context.pages()) {
      const frame = page.frames().find(f => /^http:\/\/127\.0\.0\.1:\d+\//.test(f.url()) && new URL(f.url()).origin !== except);
      if (frame) return frame;
    }
    await new Promise(done => setTimeout(done, 100));
  }
  return undefined;
}

/** The documents listed below the open features, once they match `expected` or after 15 s. */
async function listedFiles(frame: Frame, expected: string[]): Promise<(string | null)[]> {
  const listed = () => frame.locator('.document-list .nested').evaluateAll(rows => rows.map(row => row.getAttribute('title')));
  const deadline = Date.now() + 15_000;
  while (JSON.stringify(await listed()) !== JSON.stringify(expected) && Date.now() < deadline) await new Promise(done => setTimeout(done, 100));
  return listed();
}

/** The workbench's own text per display language; the English column is what #10 first exercised. */
const WORKBENCH = {
  en: { artifacts: 'Documents', second: 'Unbounded wording: “as needed”', staleReplacement: 'FR-003: It MUST send notifications [NEEDS CLARIFICATION: define as needed].', finding: 'Unbounded wording: “fast”', editor: 'Document text editor', replacementLabel: 'Proposed replacement', review: 'Review difference', reject: 'Reject', write: 'Write this change to the local workspace', accept: 'Accept change', accepted: 'Change accepted.', close: /Close/, replacementText: 'FR-001: The system MUST be [NEEDS CLARIFICATION: define fast].' },
  es: { artifacts: 'Documentos', second: 'Expresión sin límite: «cuando sea necesario»', staleReplacement: 'FR-003: Esto DEBE enviar notificaciones [NEEDS CLARIFICATION: definir cuando sea necesario].', finding: 'Expresión sin límite: «rápido»', editor: 'Editor del texto del documento', replacementLabel: 'Texto propuesto', review: 'Revisar diferencia', reject: 'Rechazar', write: 'Escribir este cambio en el proyecto local', accept: 'Aceptar cambio', accepted: 'Cambio aceptado', close: /Cerrar/, replacementText: 'FR-001: El sistema DEBE ser [NEEDS CLARIFICATION: definir rápido].' },
} as const;

export async function run() {
  // SPECTORQUE_LANGUAGE names the display language this run was launched with (--locale); the editor must report it.
  const requested = process.env.SPECTORQUE_LANGUAGE;
  assert.ok(requested === 'en' || requested === 'es', 'SPECTORQUE_LANGUAGE must be en or es.');
  const language: 'en' | 'es' = requested;
  const words = WORKBENCH[language];
  const { LABELS } = presentation(language);
  const extension = vscode.extensions.getExtension('jayanez.spectorque');
  if (process.env.SPECTORQUE_RESTRICTED === '1') {
    assert.equal(vscode.workspace.isTrusted, false);
    // The editor does not list an extension that cannot run in an untrusted workspace, so the install is checked
    // on disk: a missing VSIX must not pass as "blocked by Workspace Trust".
    const installed = (await readdir(join(process.env.SPECTORQUE_EVIDENCE_DIR!, 'extensions'))).filter(name => name.startsWith('jayanez.spectorque-'));
    assert.equal(installed.length, 1, 'The VSIX must be installed in the Restricted Mode run.');
    const manifest = JSON.parse(await readFile(join(process.env.SPECTORQUE_EVIDENCE_DIR!, 'extensions', installed[0], 'package.json'), 'utf8'));
    assert.equal(manifest.capabilities?.untrustedWorkspaces?.supported, false, 'The installed extension must declare that it does not run in an untrusted workspace.');
    assert.equal(vscode.env.language, language, 'The editor must run in the display language the harness asked for.');
    assert.ok(!extension?.isActive);
    await assert.rejects(async () => { await vscode.commands.executeCommand('spectorque.review'); }, /not found|trust/i);
    assert.equal(vscode.window.tabGroups.all.flatMap(g => g.tabs).some(tab => tab.label.startsWith('SpecTorque')), false);
    await writeFile(join(process.env.SPECTORQUE_EVIDENCE_DIR!, 'evidence.json'), JSON.stringify({ vscode: vscode.version, platform: process.platform, restrictedMode: true, installedVsix: true, commandBlocked: true, noPanel: true }, null, 2));
    return;
  }
  assert.ok(extension);
  assert.match(extension.extensionPath, /extensions[\\/]jayanez\.spectorque-/);
  await extension.activate();
  assert.equal(vscode.workspace.isTrusted, true);
  assert.equal(vscode.env.language, language, 'The editor must run in the display language the harness asked for.');
  let codexVersion: string | undefined;
  if (process.env.SPECTORQUE_WITH_CODEX === '1') {
    const codex = vscode.extensions.getExtension('openai.chatgpt');
    assert.ok(codex);
    await codex.activate();
    await vscode.commands.executeCommand('chatgpt.openSidebar');
    codexVersion = codex.packageJSON.version;
  }
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${process.env.SPECTORQUE_CDP_PORT}`);
  for (const context of browser.contexts()) for (const page of context.pages()) page.setDefaultTimeout(15_000);
  let url = '';
  try {
    // The documentation image (docs/assets/panels/vscode.png) shows the panel at full editor width.
    await vscode.commands.executeCommand('workbench.action.closeSidebar');
    await vscode.commands.executeCommand('workbench.action.closeAuxiliaryBar');
    await vscode.commands.executeCommand('spectorque.review');
    const frame = await workbenchFrame(browser);
    await writeFile(join(process.env.SPECTORQUE_EVIDENCE_DIR!, 'frames.json'), JSON.stringify(browser.contexts().flatMap(c => c.pages().flatMap(p => p.frames().map(f => f.url()))), null, 2));
    assert.ok(frame, 'The actual webview must load its loopback workbench (including CSP).');
    url = new URL(frame.url()).origin;
    // The workbench loads the workspace it was started for on connect; no click is needed.
    assert.equal(new URL(frame.url()).searchParams.get('lang'), language, 'The workbench opens in the editor language.');
    assert.equal(await frame.locator('html').getAttribute('lang'), language);
    // VS Code pads the body of a webview; the workbench must still fit the panel instead of being cut at its right edge.
    const edges = await (await frame.frameElement()).evaluate(node => { const { left, right } = (node as Element).getBoundingClientRect(); return { left, right, width: node.ownerDocument!.documentElement.clientWidth }; });
    assert.deepEqual([edges.left, edges.right], [0, edges.width], 'The workbench fills the panel from edge to edge.');
    const finding = frame.getByRole('button').filter({ hasText: words.finding });
    await finding.click();
    await vscode.commands.executeCommand('notifications.clearAll');
    await new Promise(done => setTimeout(done, 500));
    await frame.page().screenshot({ path: join(process.env.SPECTORQUE_EVIDENCE_DIR!, 'webview-docs.png') });
    const editor = frame.getByRole('textbox', { name: words.editor });
    const original = await editor.inputValue();
    const replacement = words.replacementText;
    await frame.getByRole('textbox', { name: words.replacementLabel }).fill(replacement);
    await frame.getByRole('button', { name: words.review, exact: true }).click();
    await frame.getByRole('button', { name: words.reject, exact: true }).click();
    assert.equal(await editor.inputValue(), original);
    await frame.getByRole('button', { name: words.review, exact: true }).click();
    await frame.getByRole('checkbox', { name: words.write }).check();
    await frame.getByRole('button', { name: words.accept, exact: true }).click();
    await frame.getByRole('status').filter({ hasText: words.accepted }).waitFor({ state: 'attached' });
    const root = vscode.workspace.workspaceFolders![0].uri.fsPath;
    assert.ok((await readFile(join(root, 'specs/booking/spec.md'), 'utf8')).includes(replacement));
    const download = frame.page().waitForEvent('download');
    await frame.getByRole('button', { name: '↓ JSON', exact: true }).click();
    const saved = await download;
    await saved.saveAs(join(process.env.SPECTORQUE_EVIDENCE_DIR!, 'assessment.json'));
    // The ZIP holds the exact bytes of the applied work tree (#34).
    const zipDownload = frame.page().waitForEvent('download');
    await frame.getByRole('button', { name: `↓ ${words.artifacts}`, exact: true }).click();
    await (await zipDownload).saveAs(join(process.env.SPECTORQUE_EVIDENCE_DIR!, 'artifacts.zip'));
    const archived = unzipSync(await readFile(join(process.env.SPECTORQUE_EVIDENCE_DIR!, 'artifacts.zip')));
    assert.ok(archived['specs/booking/spec.md'], 'The ZIP lists the booking specification.');
    assert.deepEqual(Buffer.from(archived['specs/booking/spec.md']), await readFile(join(root, 'specs/booking/spec.md')));
    // An external edit made while a proposal waits for approval is refused and kept (#34).
    const spec = join(root, 'specs/booking/spec.md');
    await frame.getByRole('button').filter({ hasText: words.second }).click();
    await frame.getByRole('textbox', { name: words.replacementLabel }).fill(words.staleReplacement);
    await frame.getByRole('button', { name: words.review, exact: true }).click();
    await frame.getByRole('checkbox', { name: words.write }).check();
    const reviewed = await readFile(spec, 'utf8');
    await appendFile(spec, '\nExternal edit during review.\n');
    await frame.getByRole('button', { name: words.accept, exact: true }).click();
    await frame.getByRole('alert').filter({ hasText: 'Source changed' }).waitFor();
    assert.equal(await readFile(spec, 'utf8'), reviewed + '\nExternal edit during review.\n', 'A stale proposal must not overwrite the external edit.');
    await frame.page().screenshot({ path: join(process.env.SPECTORQUE_EVIDENCE_DIR!, 'webview.png') });
    const countPanels = () => vscode.window.tabGroups.all.flatMap(group => group.tabs).filter(tab => tab.label.startsWith('SpecTorque')).length;
    assert.equal(countPanels(), 1);
    await vscode.commands.executeCommand('spectorque.review');
    assert.equal(countPanels(), 1, 'Repeated commands reuse the existing panel and server.');
    // reveal() crosses the extension-host/UI boundary asynchronously. Close
    // through the actual tab action rather than racing the tab inventory.
    await frame.page().getByRole('tab', { name: /^SpecTorque/ }).getByRole('button', { name: words.close }).click();
    const stopDeadline = Date.now() + 5000;
    let stopped = false;
    while (!stopped && Date.now() < stopDeadline) {
      stopped = await new Promise<boolean>(done => {
        const socket = connect(Number(new URL(url).port), '127.0.0.1');
        socket.once('connect', () => { socket.destroy(); done(false); });
        socket.once('error', (error: NodeJS.ErrnoException) => done(error.code === 'ECONNREFUSED'));
        socket.setTimeout(500, () => { socket.destroy(); done(false); });
      });
      if (!stopped) await new Promise(done => setTimeout(done, 50));
    }
    assert.equal(stopped, true, 'Disposing the panel stops the actual loopback server.');
    // "Changed on this branch" opens the workbench on every changed feature together, as --changed
    // does in the other hosts, instead of asking for one of them.
    const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'init.defaultBranch=main', ...args], { cwd: root });
    git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'base');
    git('update-ref', 'refs/remotes/origin/main', 'HEAD');
    git('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');
    for (const id of ['payments', 'refunds']) {
      await mkdir(join(root, 'specs', id), { recursive: true });
      await writeFile(join(root, 'specs', id, 'spec.md'), `# ${id}\n\n- FR-001: The system MUST be fast.\n`);
    }
    const expected = (await readScope(await indexWorkspace(root), { changed: true })).artifacts.map(a => a.path);
    assert.deepEqual(expected, ['specs/payments/spec.md', 'specs/refunds/spec.md']);
    const workbench = frame.page();
    const review = vscode.commands.executeCommand('spectorque.review');
    const pick = workbench.locator('.quick-input-widget input');
    await pick.fill(LABELS.changed);
    await workbench.locator('.quick-input-widget .monaco-list-row', { hasText: LABELS.changed }).first().waitFor();
    await pick.press('Enter');
    // Before #93 a second QuickPick asked for one of the changed features; nothing may ask now.
    await Promise.race([review, new Promise((_, fail) => setTimeout(() => fail(new Error('"Changed on this branch" asked for one feature instead of opening the changed set.')), 10_000))]);
    const changed = await workbenchFrame(browser, url);
    assert.ok(changed, 'The changed set opens in a new workbench.');
    assert.deepEqual(await listedFiles(changed, expected), expected, 'VS Code reads the same documents as --changed.');
    assert.ok(vscode.window.tabGroups.all.flatMap(g => g.tabs).some(tab => tab.label === 'SpecTorque · ' + LABELS.changed));
    await changed.page().screenshot({ path: join(process.env.SPECTORQUE_EVIDENCE_DIR!, 'webview-changed.png') });
    // #146: the changed set against a named base, as --changed <base> does in the other hosts.
    const based = vscode.commands.executeCommand('spectorque.review');
    await pick.fill('another base');
    await workbench.locator('.quick-input-widget .monaco-list-row', { hasText: 'against another base' }).first().waitFor();
    await pick.press('Enter');
    await workbench.locator('.quick-input-widget', { hasText: 'Base branch or revision' }).waitFor();
    await pick.fill('main');
    await pick.press('Enter');
    await Promise.race([based, new Promise((_, fail) => setTimeout(() => fail(new Error('The named base did not open the changed set.')), 10_000))]);
    const basedFrame = await workbenchFrame(browser, new URL(changed.url()).origin);
    assert.ok(basedFrame, 'The changed set against the named base opens in a new workbench.');
    assert.deepEqual(await listedFiles(basedFrame, expected), expected, 'VS Code reads the same documents as --changed --base main.');
    assert.ok(vscode.window.tabGroups.all.flatMap(g => g.tabs).some(tab => tab.label === 'SpecTorque · ' + LABELS.changed + ' (vs main)'));
    await writeFile(join(process.env.SPECTORQUE_EVIDENCE_DIR!, 'evidence.json'), JSON.stringify({ vscode: vscode.version, node: process.version, platform: process.platform, arch: process.arch, language, languagePackVersion: vscode.extensions.getExtension(`ms-ceintl.vscode-language-pack-${language}`)?.packageJSON.version ?? null, installedVsix: extension.extensionPath.includes('extensions'), codexSidebarVersion: codexVersion ?? null, panelRendered: true, changedSet: true, changedBase: true, rejected: true, applied: true, staleRejected: true, exported: true, zipExported: true, singletonPanel: true, serverStopped: true, limits: 'Installed VSIX in an isolated trusted extension test host. Optional Codex coexistence activates its isolated sidebar without submitting a turn; it establishes no authenticated workflow. Any editor other than the stock VS Code build remains a separate record.' }, null, 2));
  } finally { await browser.close(); }
}
