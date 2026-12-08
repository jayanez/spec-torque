import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

// Agent Skills specification: https://agentskills.io/specification (checked 8 December 2026).
const SKILLS = ['spec-author', 'spec-review', 'spec-refine'];
const lf = async (path: string) => (await readFile(path, 'utf8')).replace(/\r\n/gu, '\n');

async function frontmatter(path: string): Promise<{ fields: Record<string, string>; body: string }> {
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/u.exec(await lf(path));
  assert.ok(match, path + ' starts with YAML frontmatter');
  const fields: Record<string, string> = {};
  for (const line of match[1].split('\n')) {
    const field = /^([a-z-]+): (.*)$/u.exec(line);
    assert.ok(field, `${path}: frontmatter line "${line}" is a single-line key: value`);
    const quoted = /^"(.*)"$/u.exec(field[2]);
    // An unquoted YAML scalar cannot hold ": " or " #", and hosts parse the block strictly.
    if (!quoted) assert.doesNotMatch(field[2], /: | #/u, `${path}: quote the ${field[1]} value`);
    fields[field[1]] = quoted ? quoted[1] : field[2];
  }
  return { fields, body: match[2] };
}

for (const name of SKILLS) {
  test(`${name} follows the Agent Skills frontmatter limits`, async () => {
    const { fields } = await frontmatter(`skills/${name}/SKILL.md`);
    assert.equal(fields.name, name, 'name matches the directory');
    assert.match(fields.name, /^[a-z0-9]+(?:-[a-z0-9]+)*$/u);
    assert.ok(fields.description.length > 0 && fields.description.length <= 1024, `description is ${fields.description.length} characters`);
    assert.ok(fields.compatibility.length > 0 && fields.compatibility.length <= 500, `compatibility is ${fields.compatibility.length} characters`);
    assert.equal(fields.license, 'Apache-2.0');
  });

  test(`${name} says what works on user-provided text and what needs the installation`, async () => {
    const { fields, body } = await frontmatter(`skills/${name}/SKILL.md`);
    assert.match(fields.compatibility, /user-provided/u);
    assert.match(fields.compatibility, /no installation/u);
    assert.match(fields.compatibility, /SpecTorque installation/u);
    assert.match(fields.compatibility, /Node\.js 22\.20\+/u);
    assert.match(fields.description, /spec-driven development \(SDD\)/u);
    assert.match(fields.description, /English or Spanish/u);
    assert.match(fields.description, /For example “[^”]+” or «[^»]+»/u, 'the description carries one English and one Spanish request');
    assert.match(body, /^Example \(EN\): /mu);
    assert.match(body, /^Example \(ES\): /mu);
  });
}

test('Codex-only skills never shadow a canonical skill', async () => {
  const codexOnly = await readdir('integrations/codex/skill-src');
  for (const name of SKILLS) assert.ok(!codexOnly.includes(name), `${name} would overwrite the shared copy in the Codex package`);
});

test('packaged copies of the canonical skills match the source', async t => {
  let found = 0;
  for (const host of ['claude', 'codex', 'pi']) {
    for (const name of SKILLS) {
      const copy = await readFile(`integrations/${host}/skills/${name}/SKILL.md`, 'utf8').catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return undefined; throw e; });
      if (copy === undefined) continue;
      found++;
      assert.equal(copy, await readFile(`skills/${name}/SKILL.md`, 'utf8'), `integrations/${host}/skills/${name} is stale (run npm run package:integrations)`);
    }
  }
  if (!found) t.diagnostic('no generated copies present; npm run package:integrations compares them');
});
