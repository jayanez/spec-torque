import * as vscode from 'vscode';
import { execFile, spawn } from 'node:child_process';
import { join } from 'node:path';
import { fitsReadLimit } from '../../../src/core/artifacts.js';
import { LABELS, workbenchLine, workbenchUrl } from '../../../src/core/presentation.js';
import { choiceScope, scopeLabel, scopeValue } from '../../../src/node/host-scope.js';
import { featureArgs, OTHER_BASE, scopeItems, serveArgs } from './scope-items.js';

let active: { root: string; scope: string; panel: vscode.WebviewPanel } | undefined;
interface FeatureList { total: number; features: { id: string; layout: boolean }[] }

/** Lists the features of a choice value (all of them, or a changed set) through the shared index, without reading document content. */
function listFeatures(cli: string, root: string, value?: string): Promise<FeatureList> {
  return new Promise((done, fail) => execFile(process.execPath, [cli, ...featureArgs(root, value)],
    { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, windowsHide: true, timeout: 60_000, maxBuffer: 64 * 1024 * 1024 },
    (error, stdout, stderr) => {
      if (error) return fail(new Error(String(stderr).trim() || error.message));
      // A throw inside this callback would leave the promise, and the scope picker, waiting forever.
      try { done(JSON.parse(stdout)); } catch (cause) { fail(new Error('The feature list could not be read.', { cause })); }
    }));
}

type Pick = vscode.QuickPickItem & { value: string };
/**
 * Asks for a scope and returns its choice value: `all` when everything fits, `f:<feature>`, or
 * `changed` (or `c:<base>`, against a named base) for every feature changed on this branch, read
 * together as `--changed [base]` does.
 */
async function chooseScope(context: vscode.ExtensionContext, cli: string, root: string): Promise<string | undefined> {
  const index = await listFeatures(cli, root);
  if (index.features.length < 2 && fitsReadLimit(index)) return 'all';
  const key = 'spectorque.scope:' + root;
  // The shared choices, remembered scope first, with a separator wherever the category changes.
  const items: Pick[] = scopeItems(index, context.workspaceState.get<string>(key)).flatMap(({ category, ...item }, at, all) =>
    at > 0 && all[at - 1].category !== category ? [{ label: category, kind: vscode.QuickPickItemKind.Separator, value: '' }, item] : [item]);
  const picked = await vscode.window.showQuickPick(items, { title: 'SpecTorque · ' + LABELS.selectScope, placeHolder: 'Filter ' + index.features.length + ' features', matchOnDescription: true });
  if (!picked) return undefined;
  let value = picked.value;
  if (value === OTHER_BASE) {
    // The CLI validates the revision, so an unusable base is reported like any other listing error.
    const base = (await vscode.window.showInputBox({ title: 'SpecTorque · ' + LABELS.changed, prompt: 'Base branch or revision to compare this branch with', placeHolder: 'develop', ignoreFocusOut: true }))?.trim();
    if (!base) return undefined;
    value = scopeValue({ kind: 'changed', base });
  }
  if (choiceScope(value).kind === 'changed' && !(await listFeatures(cli, root, value)).features.length) {
    void vscode.window.showInformationMessage('No feature changed on this branch.');
    return undefined;
  }
  await context.workspaceState.update(key, value);
  return value;
}

export function activate(context: vscode.ExtensionContext) {
  context.subscriptions.push(vscode.commands.registerCommand('spectorque.review', async (requestedFeature?: unknown) => {
    if (!vscode.workspace.isTrusted) {
      void vscode.window.showWarningMessage('Trust this workspace before starting the SpecTorque workbench.');
      return;
    }
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!folder || folder.uri.scheme !== 'file') {
      void vscode.window.showInformationMessage('Open a local workspace to review specifications.');
      return;
    }
    const root = folder.uri.fsPath;
    const cli = join(context.extensionPath, 'runtime', 'cli.js');
    let scope: string | undefined;
    try {
      scope = typeof requestedFeature === 'string' && requestedFeature ? 'f:' + requestedFeature : await chooseScope(context, cli, root);
    } catch (error) {
      void vscode.window.showErrorMessage('SpecTorque could not list features: ' + (error as Error).message);
      return;
    }
    if (scope === undefined) return;
    if (active?.root === root && active.scope === scope) { active.panel.reveal(vscode.ViewColumn.Beside); return; }
    const label = scopeLabel(choiceScope(scope));
    active?.panel.dispose();
    const output = vscode.window.createOutputChannel('SpecTorque');
    const panel = vscode.window.createWebviewPanel('spectorque', 'SpecTorque · ' + label, vscode.ViewColumn.Beside, { enableScripts: true, retainContextWhenHidden: true });
    active = { root, scope, panel };
    panel.webview.html = '<p role="status">Starting the local specification workbench…</p>';
    const child = spawn(process.execPath, [cli, ...serveArgs(root, scope)], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, shell: false, windowsHide: true });
    function stopChild() {
      if (child.exitCode !== null || child.signalCode !== null) return;
      child.kill();
      // Bound cleanup time if graceful termination is ignored. Escalate
      // only for this owned child, never for an unrelated server.
      const forceStop = setTimeout(() => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); }, 1500);
      forceStop.unref();
      child.once('exit', () => clearTimeout(forceStop));
    }
    let disposed = false;
    let started = false;
    let text = '';
    const fail = () => {
      if (disposed) return;
      panel.webview.html = '<p role="alert">Could not start SpecTorque. Close this panel and reopen it to retry. Check the SpecTorque output for details.</p>';
      output.show();
    };
    const timeout = setTimeout(() => { if (!started) { fail(); stopChild(); } }, 15_000);
    child.stdout.on('data', chunk => {
      if (disposed || started) return;
      text = (text + String(chunk)).slice(-8192);
      const match = text.match(/SpecTorque workbench: (http:\/\/127\.0\.0\.1:\d+)/);
      if (!match) return;
      started = true;
      clearTimeout(timeout);
      void vscode.env.asExternalUri(vscode.Uri.parse(match[1])).then(uri => {
        if (disposed) return;
        const origin = new URL(uri.toString()).origin;
        const src = uri.toString().replaceAll('&', '&amp;').replaceAll('"', '&quot;');
        // Offer the same loopback workbench outside the editor; the browser opens the address shown.
        void vscode.window.showInformationMessage(workbenchLine(uri.toString(), scope === 'all' ? null : label), 'Open in browser').then(choice => {
          if (choice === 'Open in browser' && !disposed) void vscode.env.openExternal(vscode.Uri.parse(workbenchUrl(uri.toString())));
        });
        panel.webview.html = '<!doctype html><html lang="en"><head><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; frame-src ' + origin + '; style-src \'unsafe-inline\'"><style>html,body,iframe{width:100%;height:100%;margin:0;border:0}body{overflow:hidden}</style></head><body><iframe title="SpecTorque workbench" src="' + src + '"></iframe></body></html>';
      }, () => { fail(); stopChild(); });
    });
    child.stderr.on('data', chunk => { if (!disposed) output.append(String(chunk)); });
    child.on('error', () => { clearTimeout(timeout); fail(); });
    child.on('exit', code => {
      clearTimeout(timeout);
      if (!disposed) { output.appendLine('Workbench stopped (exit ' + code + ').'); fail(); }
    });
    panel.onDidDispose(() => {
      disposed = true;
      clearTimeout(timeout);
      stopChild();
      output.dispose();
      if (active?.panel === panel) active = undefined;
    });
    context.subscriptions.push(panel);
  }));
}

export function deactivate() { active?.panel.dispose(); active = undefined; }
