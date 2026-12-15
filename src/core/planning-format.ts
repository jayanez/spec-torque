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
export function parseYaml(text: string, offset = 0): unknown {
  try {
    return yaml(text, { maxAliasCount: 0, logLevel: 'error', prettyErrors: false });
  } catch (e) {
    const pos = (e as { pos?: unknown }).pos;
    throw new FormatError(offset + (Array.isArray(pos) && typeof pos[0] === 'number' ? lineAt(text, pos[0]) : 1));
  }
}
// A delimiter line is `---` alone; `\s*` would also swallow the blank lines after it and shift every line number.
const delimiter = /^---[ \t]*\r?$/;
/** The front matter of a document that starts with `---`: its text and the 1-based line it starts on. */
function frontMatterText(content: string) {
  const lines = content.split('\n');
  const end = lines.findIndex((l, i) => i > 0 && delimiter.test(l));
  return { text: lines.slice(1, end < 0 ? lines.length : end).join('\n'), start: 2, end: end < 0 ? lines.length : end };
}
/** Parsed front matter, with errors counted from the document's first line. */
export function frontMatter(content: string): unknown {
  const { text, start } = frontMatterText(content);
  return parseYaml(text, start - 1);
}
/**
 * The line of each top-level front matter key, in one pass. Indented (nested) keys are not top-level, so
 * `meta:\n  status: x` never stands for `status`.
 */
export function frontMatterKeys(content: string): (key: string) => number {
  const { start, end } = frontMatterText(content);
  const lines = content.split('\n');
  const found = new Map<string, number>();
  for (let i = start - 1; i < end; i++) {
    const key = /^([A-Za-z_][\w-]*)[ \t]*:/.exec(lines[i])?.[1];
    if (key && !found.has(key)) found.set(key, i + 1);
  }
  return (key) => found.get(key) ?? 1;
}
export function parseToml(text: string): Record<string, unknown> {
  try {
    return toml(text, { maxDepth: 32 });
  } catch (e) {
    const line = (e as { line?: unknown }).line;
    throw new FormatError(typeof line === 'number' && line > 0 ? line : 1);
  }
}
/** JSON, never echoing the document's text in the error: a message names a position only when the parser gives one. */
export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new FormatError(Number(/\bline (\d+)/.exec(e instanceof Error ? e.message : '')?.[1] ?? 1));
  }
}
/**
 * The line where each JSON member and array element starts, by path (`work_packages/WP01`, `#0`, `#0/number`), in one
 * linear pass over valid JSON. A key at another depth never stands for the one asked for.
 */
export function jsonLines(text: string): Map<string, number> {
  const out = new Map<string, number>();
  const stack: { path: string; array: boolean; index: number }[] = [];
  let line = 1;
  let key: string | undefined;
  const child = () => {
    const parent = stack[stack.length - 1];
    if (!parent) return '';
    return parent.array ? parent.path + '#' + parent.index : parent.path + (parent.path ? '/' : '') + key;
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\n') line++;
    else if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === '\\' ? 2 : 1;
      const raw = text.slice(i + 1, j);
      let k = j + 1;
      while (k < text.length && /\s/.test(text[k])) k++;
      const parent = stack[stack.length - 1];
      if (text[k] === ':' && parent && !parent.array) {
        key = JSON.parse('"' + raw + '"') as string;
        const path = parent.path + (parent.path ? '/' : '') + key;
        if (!out.has(path)) out.set(path, line);
      } else if (parent?.array && !out.has(child())) out.set(child(), line);
      i = j;
    } else if (c === '{' || c === '[') {
      const path = child();
      const parent = stack[stack.length - 1];
      if (parent?.array && !out.has(path)) out.set(path, line);
      stack.push({ path, array: c === '[', index: 0 });
    } else if (c === '}' || c === ']') stack.pop();
    else if (c === ',' && stack[stack.length - 1]?.array) stack[stack.length - 1].index++;
    else if (!/\s|:/.test(c) && stack[stack.length - 1]?.array && !out.has(child())) out.set(child(), line);
  }
  return out;
}
/** The line of a problem a reader reported, or 1 when the error carries none. */
export const errorLine = (e: unknown) => (e instanceof FormatError ? e.line : 1);
