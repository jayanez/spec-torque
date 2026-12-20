import { fileURLToPath } from 'node:url';

export const origin = 'https://jayanez.github.io';
export const basePath = '/spec-torque/';
export const repository = 'https://github.com/jayanez/spec-torque';
export const stableFiles = repository + '/blob/main/';
export const outputDirectory = fileURLToPath(new URL('dist', import.meta.url));

export const languages = ['en', 'es'] as const;
export type SiteLanguage = typeof languages[number];
export const languagePath = { en: basePath, es: basePath + 'es/' };
export const bookingReportPath = (language: SiteLanguage, format: 'md' | 'json') =>
  'assets/examples/booking-' + language + '.' + format;
export const planningReportPath = (language: SiteLanguage) => 'assets/examples/planning-' + language + '.json';
/** The canonical page for connecting an assistant to the hosted MCP server, in each language: the documentation URL of every directory listing. */
export const connectPath = { en: basePath + 'connect/', es: basePath + 'es/connect/' };
/** The page's earlier address; it now only redirects to connectPath and stays out of the sitemap. */
export const legacyHostedPath = { en: basePath + 'hosted-mcp/', es: basePath + 'es/hosted-mcp/' };
/** The terms of use of the hosted MCP server, in each language. */
export const termsPath = { en: basePath + 'terms/', es: basePath + 'es/terms/' };
export const hostedServerUrl = 'https://mcp.spectorque.dev/mcp';
/** Adds the hosted server to Claude Code. */
export const claudeCodeCommand = 'claude mcp add --transport http spectorque ' + hostedServerUrl;

/** The hosted server's demo video and its poster, copied from docs/assets/demo into assets/demo. */
export const demoVideo = { webm: 'connect.webm', mp4: 'connect.mp4', poster: 'connect-poster.jpg', width: 1280, height: 720 };

type Localized = Record<SiteLanguage, string>;
/** The groups of the Integrations section (hostGroups in copy.ts), in their order; the channels band reuses them. */
export const hostGroupIds = ['local', 'agents', 'editors', 'protocols'] as const;
export type HostGroupId = typeof hostGroupIds[number];
/** Where SpecTorque is published, in display order within each Integrations group. Only a `published` channel has
 * `href`, its public listing; `coming-soon` (not yet submitted) and `in-review` (submitted) have none. To change a
 * channel's state, edit its line. `connector` marks the assistant directories that list the hosted MCP server, shown on
 * the connection page. What each listing gives is in copy.ts (`channels.descriptions`, by `id`). */
export const channelIds = ['npm', 'claude', 'chatgpt', 'pi', 'vscode', 'open-vsx', 'mcp-registry'] as const;
export type ChannelId = typeof channelIds[number];
export type ChannelStatus = 'published' | 'coming-soon' | 'in-review';
/** `logo` is a file in site/logos (see its README for sources); a channel without one shows its name alone. */
export type Channel = { id: ChannelId; group: HostGroupId; name: Localized; logo?: string; connector?: true } &
  ({ status: 'published'; href: string; /** The listing is an API answer (JSON), not a page. */ json?: true } | { status: Exclude<ChannelStatus, 'published'>; href?: never });
const same = (name: string): Localized => ({ en: name, es: name });
export const channels: Channel[] = [
  { id: 'npm', group: 'local', logo: 'npm.svg', name: same('npm'), status: 'published', href: 'https://www.npmjs.com/package/spectorque' },
  { id: 'claude', group: 'agents', connector: true, logo: 'claude.png', name: { en: 'Claude directory', es: 'Directorio de Claude' }, status: 'published', href: 'https://claude.ai/directory/spectorque' },
  { id: 'chatgpt', group: 'agents', connector: true, logo: 'codex.png', name: { en: 'ChatGPT plugins', es: 'Plugins de ChatGPT' }, status: 'coming-soon' },
  { id: 'pi', group: 'agents', logo: 'pi.svg', name: { en: 'Pi packages', es: 'Paquetes de Pi' }, status: 'published', href: 'https://pi.dev/packages/pi-spectorque' },
  { id: 'vscode', group: 'editors', logo: 'vscode.png', name: same('VS Code Marketplace'), status: 'published', href: 'https://marketplace.visualstudio.com/items?itemName=jayanez.spectorque' },
  { id: 'open-vsx', group: 'editors', logo: 'openvsx.svg', name: same('Open VSX'), status: 'published', href: 'https://open-vsx.org/extension/jayanez/spectorque' },
  { id: 'mcp-registry', group: 'protocols', logo: 'modelcontextprotocol.svg', name: same('MCP Registry'), status: 'published', json: true, href: 'https://registry.modelcontextprotocol.io/v0/servers?search=io.github.jayanez/spectorque' },
];
