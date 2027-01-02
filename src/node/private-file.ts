import { writeFile } from 'node:fs/promises';

/** Writes a new file that holds private provider text: it never replaces one, and only its owner can read it. */
export const writePrivateFile = (path: string, content: string) => writeFile(path, content, { flag: 'wx', mode: 0o600 });
