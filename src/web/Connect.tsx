import { useEffect, useState } from 'react';
import { t, type MessageKey } from '../core/i18n.js';
import type { Language } from '../core/types.js';

type Host = { name: string; surface: MessageKey; install: string[]; then: MessageKey };

// Install routes documented in README.md#install and docs/integrations.md. The version comes from the
// package manifest so the cards never drift from the release they ship in.
const PRODUCT_VERSION = __PRODUCT_VERSION__;
const hosts: Host[] = [
  { name: 'Claude Code', surface: 'ui.connect.claudeSurface',
    install: ['claude plugin marketplace add jayanez/spec-torque', 'claude plugin install spectorque@spectorque'],
    then: 'ui.connect.claudeThen' },
  { name: 'Codex', surface: 'ui.connect.codexSurface',
    install: ['codex plugin marketplace add jayanez/spec-torque', 'codex plugin add spectorque@spectorque'],
    then: 'ui.connect.codexThen' },
  { name: 'OpenCode', surface: 'ui.connect.opencodeSurface',
    install: [JSON.stringify({ plugins: ['opencode-spectorque@' + PRODUCT_VERSION] })],
    then: 'ui.connect.opencodeThen' },
  { name: 'Pi / ThinkRail', surface: 'ui.connect.piSurface',
    install: ['pi install npm:pi-spectorque@' + PRODUCT_VERSION],
    then: 'ui.connect.piThen' },
  { name: 'VS Code', surface: 'ui.connect.vscodeSurface',
    install: ['code --install-extension jayanez.spectorque'],
    then: 'ui.connect.vscodeThen' },
];

const slug = (name: string) => name.toLowerCase().replace(/[^a-z]+/g, '-');

const mcp = (command: string, args: string[], env?: Record<string, string>) =>
  JSON.stringify({ mcpServers: { spectorque: { command, args, ...(env ? { env } : {}) } } }, null, 2);

/** A block a person pastes into a terminal or a configuration file. `label` says what the button copies. */
function CopyBlock({ text, label, language }: { text: string; label: string; language: Language }) {
  const [result, setResult] = useState<'ui.connect.copied' | 'ui.connect.copyFailed'>();
  useEffect(() => {
    if (!result) return;
    const timer = window.setTimeout(() => setResult(undefined), 2000);
    return () => window.clearTimeout(timer);
  }, [result]);
  // An embedded page or a denied permission has no clipboard: say so, and the text can still be selected.
  async function copy() {
    try { await navigator.clipboard.writeText(text); setResult('ui.connect.copied'); }
    catch { setResult('ui.connect.copyFailed'); }
  }
  const feedback = result && t(language, result);
  return <div className="copy-block">
    <pre>{text}</pre>
    <button type="button" aria-label={feedback ?? t(language, 'ui.connect.copyFor', { name: label })} onClick={() => void copy()}>
      {feedback ?? t(language, 'ui.connect.copy')}
    </button>
    <span className="sr-only" role="status">{feedback ?? ''}</span>
  </div>;
}

export function Connect({ language }: { language: Language }) {
  return <main className="single">
    <h1>{t(language, 'ui.connect.title')}</h1>
    <p>{t(language, 'ui.connect.intro', { version: PRODUCT_VERSION })}</p>
    <div className="integration-grid">{hosts.map(host => <article key={host.name} aria-labelledby={'connect-' + slug(host.name)}>
      <h2 id={'connect-' + slug(host.name)}>{host.name}</h2>
      <p>{t(language, host.surface)}</p>
      <CopyBlock text={host.install.join('\n')} label={host.name} language={language}/>
      <p className="integration-then">{t(language, host.then)}</p>
    </article>)}</div>
    <h2>{t(language, 'ui.connect.mcpTitle')}</h2>
    <p>{t(language, 'ui.connect.fromNpm')}</p>
    <CopyBlock text={mcp('npx', ['-y', 'spectorque@' + PRODUCT_VERSION, 'mcp'])} label="npm" language={language}/>
    <p>{t(language, 'ui.connect.fromCheckout')}</p>
    <CopyBlock text={mcp('node', ['/absolute/path/to/spectorque/dist/mcp.js'], { SPECTORQUE_ROOT: '/absolute/path/to/your/project' })} label="checkout" language={language}/>
    <p>{t(language, 'ui.connect.noWrites')}</p>
  </main>;
}
