import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import test from 'node:test';
import { lifecycleTextBlocks } from '../src/core/lifecycle-text.js';
import { reviewLifecycleItem } from '../src/core/lifecycle-review.js';
import type { SourceEvidenceV1, SourceSnapshotV1 } from '../src/core/lifecycle.js';
import type { SourceProfileV1 } from '../src/core/lifecycle-profile.js';
import { readSourceSnapshot } from '../src/node/lifecycle-snapshot.js';

const evidence = (format: SourceEvidenceV1['format'], original: string): SourceEvidenceV1 => ({
  original, format, revision: { kind: 'provider', value: 'r2' }, firstLine: 10,
});
const shape = (snapshot: SourceSnapshotV1, fieldId: string): SourceProfileV1 => ({
  schemaVersion: '1.0', source: snapshot.source, mode: snapshot.mode, scope: snapshot.scope, bindings: [],
  fields: [{ itemKind: 'requirement', fieldId, role: 'criteria' }],
});
const textNode = (text: string) => ({ type: 'text', text });
const para = (...content: object[]) => ({ type: 'paragraph', content });
const doc = (...content: object[]) => JSON.stringify({ type: 'doc', version: 1, content }, null, 2);

test('all provider fixtures review only mapped author text and cite exact original field revisions', async () => {
  for (const [provider, fieldId] of [
    ['azure-devops', 'Microsoft.VSTS.Common.AcceptanceCriteria'],
    ['jira-cloud', 'customfield_10032'],
    ['github-projects', 'body'],
  ]) for (const language of ['en', 'es']) {
    const snapshot = await readSourceSnapshot(`fixtures/lifecycle/${provider}-${language}.json`);
    const report = await reviewLifecycleItem(snapshot, shape(snapshot, fieldId), snapshot.items[0].id);
    assert.deepEqual(report.coverage, [{ fieldId, state: 'reviewed' }]);
    // The scenario's negated second obligation has no requirement number written by the author.
    const missing = report.findings.find(finding => finding.code === 'I1.2.missing-identifier');
    const citation = missing?.evidence[0];
    assert.ok(citation, `${provider}-${language}`);
    assert.equal(citation.revision.value, '2');
    assert.equal(citation.fieldId, fieldId);
    assert.match(citation.text, language === 'en' ? /MUST NOT charge/ : /NO DEBE cobrar/);
    const field = snapshot.items[0].fields.find(field => field.id === fieldId);
    assert.equal(field?.coverage, 'observed');
    if (provider === 'azure-devops') {
      assert.ok(field.evidence.original.slice(citation.startOffset, citation.endOffset).includes(citation.text));
    } else if (provider === 'jira-cloud') {
      const parsed = JSON.parse(field.evidence.original);
      const paragraph = citation.pointer!.slice(1).split('/').reduce((value, part) => value[part], parsed);
      assert.equal(paragraph.content[0].text, citation.text);
    } else assert.equal(field.evidence.original.split('\n')[citation.firstLine - field.evidence.firstLine], citation.text);
    assert.ok(!('summary' in report) && !('score' in report));
  }
});

test('ADF preserves table cells and inline negation and skips uncertain paragraphs and quoted code', () => {
  const adf = evidence('adf-json', doc(
    { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [
      para(textNode('The system MUST '), textNode('NOT charge & report.')),
    ] }] }] },
    para(textNode('The system MUST'), { type: 'mention' }, textNode('charge.')),
    { type: 'codeBlock', content: [textNode('FR-123: The system MUST emit example text.')] },
  ));
  const got = lifecycleTextBlocks(adf);
  assert.equal(got.partial, true);
  assert.deepEqual(got.blocks, [{
    text: 'The system MUST NOT charge & report.',
    location: { kind: 'adf', pointer: '/content/0/content/0/content/0/content/0' },
  }]);
  assert.deepEqual(lifecycleTextBlocks(evidence('adf-json', '{"version":2,"type":"doc","content":[]}')), { partial: true, blocks: [] });
});

test('HTML extraction preserves nested list and entity boundaries with original source offsets', () => {
  const html = evidence('html', '<ul><li>FR-001 The system MUST <strong>NOT</strong> bill &amp; charge.\r\n'
    + '<ul><li>Bill 30 minutes later.</li></ul></li></ul><pre>Example MUST run.</pre>'
    + '<p>The system MUST <img alt="secret"> charge.</p><script>doNotExecute()</script>');
  const got = lifecycleTextBlocks(html);
  assert.equal(got.partial, true);
  assert.deepEqual(got.blocks.map(block => block.text.trim()), [
    'FR-001 The system MUST NOT bill & charge.', 'Bill 30 minutes later.',
  ]);
  const loc = got.blocks[0].location;
  assert.equal(loc.kind, 'html');
  assert.match(html.original.slice(loc.startOffset, loc.endOffset), /<strong>NOT<\/strong> bill &amp; charge/);
  assert.equal(loc.firstLine, 10);
});

test('unknown content, metadata and scope boundaries never become reviewed prose', async () => {
  const snapshot = await readSourceSnapshot('fixtures/lifecycle/github-projects-es.json');
  const profile = shape(snapshot, 'body');
  const selected = snapshot.items[0];
  const duplicate = structuredClone(selected);
  duplicate.id = 'separate-item';
  snapshot.items.push(duplicate);
  profile.fields.push({ itemKind: 'requirement', fieldId: 'title', role: 'state' });
  assert.equal((await reviewLifecycleItem(snapshot, profile, selected.id)).findings.length, 1);
  selected.coverage = 'partial';
  selected.fields[1] = { id: 'body', coverage: 'unsupported' };
  const reviewed = await reviewLifecycleItem(snapshot, profile, selected.id);
  assert.deepEqual(reviewed.coverage, [{ fieldId: 'body', state: 'unsupported' }]);
  assert.deepEqual(reviewed.findings, []);
  await assert.rejects(reviewLifecycleItem(snapshot, profile, 'elsewhere'), /item-unknown/);
});

test('CLI review requires exact selection and a source profile, then prints a localized cited diagnostic', async () => {
  const exec = promisify(execFile);
  const baseArgs = ['--import', 'tsx', 'src/cli.ts', 'lifecycle-snapshot', 'fixtures/lifecycle/jira-cloud-en.json', '--review-fields'];
  await assert.rejects(exec(process.execPath, baseArgs), /requires an exact --item/);
  const args = [...baseArgs, '--profile', 'fixtures/lifecycle/jira-profile.json', '--item', '10042'];
  const { stdout } = await exec(process.execPath, [...args, '--json']);
  assert.match(JSON.parse(stdout).review.findings[0].evidence[0].pointer, /\/content\/1/);
  const spanish = await exec(process.execPath, [...args, '--language', 'es']);
  assert.match(spanish.stdout, /Revisión de redacción/);
});

test('struck HTML obligations and negations never become active reviewed prose', () => {
  for (const tag of ['s', 'del', 'strike']) for (const phrase of ['The system MUST charge.', 'El sistema DEBE cobrar.']) {
    const removed = lifecycleTextBlocks(evidence('html', `<p><${tag}>${phrase}</${tag}></p>`));
    assert.deepEqual(removed, { blocks: [], partial: true });
    const negation = lifecycleTextBlocks(evidence('html', `<p>The system MUST <${tag}>NOT</${tag}> charge.</p><p>FR-002: Keep evidence.</p>`));
    assert.equal(negation.partial, true);
    assert.deepEqual(negation.blocks.map(block => block.text), ['FR-002: Keep evidence.']);
  }
});
