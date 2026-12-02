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
    install: ['code --install-extension jayanez.spectorque --pre-release'],
    then: 'ui.connect.vscodeThen' },
];

const slug = (name: string) => name.toLowerCase().replace(/[^a-z]+/g, '-');

const mcp = (command: string, args: string[], env?: Record<string, string>) =>
  JSON.stringify({ mcpServers: { spectorque: { command, args, ...(env ? { env } : {}) } } }, null, 2);

export function Connect({ language }: { language: Language }) {
  return <main className="single">
    <h1>{t(language, 'ui.connect.title')}</h1>
    <p>{t(language, 'ui.connect.intro', { version: PRODUCT_VERSION })}</p>
    <div className="integration-grid">{hosts.map(host => <article key={host.name} aria-labelledby={'connect-' + slug(host.name)}>
      <h2 id={'connect-' + slug(host.name)}>{host.name}</h2>
      <p>{t(language, host.surface)}</p>
      <pre>{host.install.join('\n')}</pre>
      <p className="integration-then">{t(language, host.then)}</p>
    </article>)}</div>
    <h2>{t(language, 'ui.connect.mcpTitle')}</h2>
    <p>{t(language, 'ui.connect.fromNpm')}</p>
    <pre>{mcp('npx', ['-y', 'spectorque@' + PRODUCT_VERSION, 'mcp'])}</pre>
    <p>{t(language, 'ui.connect.fromCheckout')}</p>
    <pre>{mcp('node', ['/absolute/path/to/spectorque/dist/mcp.js'], { SPECTORQUE_ROOT: '/absolute/path/to/your/project' })}</pre>
    <p>{t(language, 'ui.connect.noWrites')}</p>
  </main>;
}
