import { parse as yaml } from 'yaml';
import { parse as toml } from 'smol-toml';

/** A planning document that does not follow its format, with the line that shows it (1 for the whole document). */
export class FormatError extends Error {
  constructor(readonly line = 1) {
    super('Unsupported planning format.');
  }
}
export const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const lineAt = (text: string, index: number) => text.slice(0, index).split('\n').length;

/** YAML without aliases. A syntax error is reported at its line; the silent log level would drop it. */
export function parseYaml(text: string): unknown {
  try {
    return yaml(text, { maxAliasCount: 0, logLevel: 'error', prettyErrors: false });
  } catch (e) {
    const pos = (e as { pos?: unknown }).pos;
    throw new FormatError(Array.isArray(pos) && typeof pos[0] === 'number' ? lineAt(text, pos[0]) : 1);
  }
}
/** The front matter of a document that starts with `---`, with errors counted from the document's first line. */
export const frontMatter = (content: string) => parseYaml(content.split(/^---\s*$/m)[1] ?? '');
export function parseToml(text: string): Record<string, unknown> {
  try {
    return toml(text, { maxDepth: 32 });
  } catch (e) {
    const line = (e as { line?: unknown }).line;
    throw new FormatError(typeof line === 'number' && line > 0 ? line : 1);
  }
}
export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new FormatError(Number(/\bline (\d+)/.exec(e instanceof Error ? e.message : '')?.[1] ?? 1));
  }
}
/** The 1-based line where a YAML or JSON key is declared, or 1 when it cannot be found. */
export const keyLine = (content: string, key: string) =>
  content.split('\n').findIndex((l) => {
    const t = l.trimStart();
    return new RegExp('^' + key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*:').test(t) || t.startsWith(JSON.stringify(key));
  }) + 1 || 1;
/** The line of the problem a reader reported, or 1 when the error carries none. */
export const errorLine = (e: unknown) => (e instanceof FormatError ? e.line : 1);
