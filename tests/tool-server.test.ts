import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// One envelope for both MCP servers (#356): a server that registers or wraps a tool itself can drift from the other.
for (const file of ['src/mcp.ts', 'src/remote/tools.ts']) {
  test(`${file} registers its tools through the shared envelope`, async () => {
    const source = await readFile(file, 'utf8');
    assert.match(source, /from '(?:\.\/|\.\.\/)tool-server\.js'/u);
    assert.doesNotMatch(source, /\.registerTool\(|structuredContent|isError|readOnlyHint/u);
  });
}
