// The Azure DevOps reader on mocked answers: the preview version of the batch read and its fallback, the format of rich
// fields, fields that a type does not have and what the item list leaves out. No request reaches a provider.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { SourceSnapshotV1 } from '../src/core/lifecycle.js';
import { planFieldUpdates } from '../src/core/lifecycle-sync-plan.js';
import { presentable } from '../src/core/lifecycle-provider.js';
import { azureItems } from '../src/node/lifecycle-discover.js';
import { connectLifecycleUpdates, readLifecycleProvider } from '../src/node/lifecycle-read.js';
import { makeRoundTrip } from '../src/node/lifecycle-round-trip.js';

const projectId = 'c9743f14-119f-4f66-95a7-18812c303e18';
const actor = '41186335-61ee-46a1-b5af-6f7a244add04';
const criteria = 'Microsoft.VSTS.Common.AcceptanceCriteria';
const description = 'System.Description';
const azure = { provider: 'azure-devops', tenant: 'sandbox', project: 'Lab', area: 'Lab\\Booking', language: 'en' } as const;
const env = { SPECTORQUE_AZURE_ACCESS_TOKEN: 'mock' };
const preview = '7.2-preview.1';
const markdownRefusal = /Markdown.*not updated/;
const unprovenRefusal = /format.*7\.1.*not updated/;

const row = (id: number, fields: object = {}, more: object = {}) => ({ id, rev: 3, fields: {
  'System.TeamProject': 'Lab', 'System.AreaPath': azure.area, 'System.WorkItemType': 'User Story', 'System.Title': 'Booking',
  'System.State': 'New', [description]: '<p>Text</p>', [criteria]: '<p>30 minutes</p>', ...fields }, ...more });
const marked = (...names: string[]) => ({ multilineFieldsFormat: Object.fromEntries(names.map(name => [name, 'Markdown'])) });

interface Options {
  rows?: (ids: number[], version: string) => unknown[];
  /** The answer to a batch read instead of its rows. */
  batch?: (version: string, ids: number[]) => Response | undefined;
  definition?: (path: string) => Response;
}
function provider({ rows = ids => ids.map(id => row(id)), batch, definition }: Options = {}) {
  const batches: string[] = [];
  const definitions: string[] = [];
  const writes: string[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname.includes('/_apis/projects/')) return Response.json({ id: projectId, name: 'Lab' });
    if (url.pathname.endsWith('/connectionData')) return Response.json({ authenticatedUser: { id: actor } });
    if (url.pathname.includes('/workitemtypes/')) {
      definitions.push(url.pathname.split('/workitemtypes/')[1] + url.search);
      return definition?.(url.pathname) ?? new Response(null, { status: 404 });
    }
    if (init?.method === 'PATCH') {
      writes.push(url.search);
      return Response.json({ id: 4, fields: { [criteria]: (JSON.parse(String(init.body)) as { value: string }[])[1].value } });
    }
    const version = url.searchParams.get('api-version')!;
    const { ids } = JSON.parse(String(init?.body)) as { ids: number[] };
    batches.push(version);
    return batch?.(version, ids) ?? Response.json({ value: rows(ids, version) });
  };
  return { fetcher, batches, definitions, writes };
}
const read = (options: Options = {}, ids = ['4']) => {
  const mock = provider(options);
  return { ...mock, capture: readLifecycleProvider({ ...azure, ids }, env, mock.fetcher) };
};
const evidence = (capture: SourceSnapshotV1, field: string, id = '4') => {
  const found = capture.items.find(item => item.id === id)!.fields.find(entry => entry.id === field)!;
  assert.ok(found.coverage === 'observed', field + ' is observed');
  return found.evidence;
};
const refusePreview = (status: number, headers: Record<string, string> = {}) => (version: string) =>
  version === preview ? new Response('{"typeKey":"VssVersionOutOfRangeException"}', { status, headers }) : undefined;

test('criteria are Markdown when Azure marks them, and HTML when it does not', async () => {
  const text = '- a\n- b';
  const marks = read({ rows: () => [row(4, { [criteria]: text }, marked(criteria))] });
  const capture = await marks.capture;
  assert.deepEqual(marks.batches, [preview]);
  assert.deepEqual([evidence(capture, criteria).format, evidence(capture, criteria).original], ['markdown', text]);
  assert.equal(evidence(capture, 'body').format, 'html');
  const plain = await read({ rows: () => [row(4, { [criteria]: text })] }).capture;
  assert.equal(evidence(plain, criteria).format, 'html');
  assert.equal(plain.items[0].coverage, 'observed');
});

test('HTML with a nested list, a table and code is kept byte for byte', async () => {
  const html = '<h2>Booking</h2>\r\n<ul><li>a<ul><li>b &amp; c&nbsp;</li></ul></li></ul>\n<table><tbody><tr><td>30</td></tr></tbody></table>' +
    '<pre><code>if (x &lt; 1) {\n\treturn;\n}</code></pre>  ';
  const capture = await read({ rows: () => [row(4, { [description]: html, [criteria]: html })] }).capture;
  for (const name of ['body', criteria]) assert.equal(evidence(capture, name).original, html);
});

test('a refused preview version is read again once with 7.1, and a field without a mark is not proven', async () => {
  const mock = read({ batch: refusePreview(400), rows: () => [row(4)] });
  const capture = await mock.capture;
  assert.deepEqual(mock.batches, [preview, '7.1']);
  assert.equal(evidence(capture, criteria).format, 'html');
  assert.deepEqual([capture.items[0].coverage, capture.coverage], ['partial', 'partial']);
  const proven = await read({ batch: refusePreview(400),
    rows: () => [row(4, {}, { multilineFieldsFormat: { [description]: 'html', [criteria]: 'Markdown' } })] }).capture;
  assert.deepEqual([evidence(proven, criteria).format, proven.coverage], ['markdown', 'complete']);
  const empty = await read({ batch: refusePreview(400), rows: () => [row(4, { [description]: '', [criteria]: '' })] }).capture;
  assert.equal(empty.coverage, 'complete');
});

test('a refusal in the second batch moves it and the rest of the capture to 7.1', async () => {
  const ids = Array.from({ length: 401 }, (_, index) => String(index + 1));
  const mock = read({ batch: (version, asked) => asked[0] > 1 && version === preview ? new Response(null, { status: 400 }) : undefined }, ids);
  const capture = await mock.capture;
  assert.deepEqual(mock.batches, [preview, preview, '7.1', '7.1']);
  const coverage = (id: string) => capture.items.find(item => item.id === id)!.coverage;
  assert.deepEqual(['1', '201', '401'].map(coverage), ['observed', 'partial', 'partial']);
  // The next capture asks for the preview version again.
  const again = provider();
  await readLifecycleProvider({ ...azure, ids: ['4'] }, env, again.fetcher);
  assert.deepEqual(again.batches, [preview]);
});

test('a 7.1 read that is refused too is an error, asked once', async () => {
  const mock = read({ batch: () => new Response(null, { status: 400 }) });
  await assert.rejects(mock.capture, { message: 'Lifecycle provider returned HTTP 400.' });
  assert.deepEqual(mock.batches, [preview, '7.1']);
  // Once the read is on 7.1, a refused batch is not repeated.
  const later = read({ batch: (version, asked) => version === preview || asked[0] > 1 ? new Response(null, { status: 400 }) : undefined },
    Array.from({ length: 201 }, (_, index) => String(index + 1)));
  await assert.rejects(later.capture, { message: 'Lifecycle provider returned HTTP 400.' });
  assert.deepEqual(later.batches, [preview, '7.1', '7.1']);
});

test('authentication, permission, throttling, not found, server and network failures never fall back', async () => {
  const failures: [string, () => Response][] = [...[203, 302, 401, 403, 404, 409, 429, 500, 502, 503]
    .map(status => [String(status), () => new Response(status === 203 ? '<html>' : null, { status })] as [string, () => Response]),
  ['429 with a wait', () => new Response(null, { status: 429, headers: { 'retry-after': '0' } })],
  ['long wait', () => new Response(null, { status: 503, headers: { 'retry-after': '3600' } })],
  ['network', () => { throw new Error('offline'); }]];
  for (const [name, answer] of failures) {
    const mock = read({ batch: answer });
    await assert.rejects(mock.capture, name);
    assert.ok(mock.batches.length && mock.batches.every(version => version === preview), name);
  }
});

test('201 IDs with the 200th omitted name it and keep the rest', async () => {
  const ids = Array.from({ length: 201 }, (_, index) => String(index + 1));
  const mock = read({ rows: asked => asked.map(id => id === 200 ? null : row(id)) }, ids);
  const capture = await mock.capture;
  assert.deepEqual(mock.batches, [preview, preview]);
  assert.equal(capture.items.length, 200);
  assert.ok(capture.items.some(item => item.id === '201'));
  assert.deepEqual(capture.unread, [{ reason: 'not-received', count: 1, itemIds: ['200'] }]);
});

test('a field that the type does not have does not apply, and a type that could not be read leaves it unknown', async () => {
  const rows = () => [row(4, { [description]: undefined, [criteria]: undefined }), row(5, { [criteria]: undefined })];
  const coverage = async (definition: Options['definition']) => {
    const mock = read({ rows, definition }, ['4', '5']);
    const capture = await mock.capture;
    assert.deepEqual(mock.definitions, ['User%20Story/fields?api-version=7.1']);
    return [capture.coverage, capture.items[0].fields.slice(2).map(field => field.coverage)];
  };
  assert.deepEqual(await coverage(() => Response.json({ count: 2, value: [{ referenceName: 'System.Title' }, { referenceName: description }] })),
    ['complete', ['absent', 'not-applicable']]);
  for (const failed of [() => new Response(null, { status: 404 }), () => new Response(null, { status: 403 }),
    () => new Response(null, { status: 500 }), () => Response.json({ value: [] }), () => Response.json({ referenceName: criteria })]) {
    assert.deepEqual(await coverage(failed), ['partial', ['unknown', 'unknown']]);
  }
});

test('Test Plans artifacts are other links, and a test case stays a test link', async () => {
  const relations = [{ rel: 'ArtifactLink', url: 'vstfs:///TestManagement/TcmResult/1.2', attributes: { name: 'Test Result' } },
    { rel: 'Microsoft.VSTS.Common.TestedBy-Forward', url: 'https://dev.azure.com/sandbox/_apis/wit/workItems/9' }];
  const mock = read({ rows: () => [row(4, {}, { relations })] });
  const capture = await mock.capture;
  assert.deepEqual(capture.items[0].links?.entries.map(link => [link.kind, link.name]),
    [['other', 'Test Result'], ['test', 'Microsoft.VSTS.Common.TestedBy-Forward']]);
  assert.deepEqual(mock.batches, [preview]);
});

async function connect(rows: Options['rows'], batch?: Options['batch']) {
  const mock = provider({ rows, batch });
  const session = await connectLifecycleUpdates({ ...azure, ids: ['4'] }, env, mock.fetcher);
  const before = evidence(session.snapshot, criteria);
  const operation = { target: { itemId: '4', fieldId: criteria, destination: 'external' as const },
    before, after: { ...before, original: '<p>60 minutes</p>' } };
  return { ...mock, session, operation };
}

test('a direct update of Markdown criteria is refused with its reason', async () => {
  const { session, operation, writes } = await connect(() => [row(4, { [criteria]: '- a' }, marked(criteria))]);
  await assert.rejects(session.capability(operation), markdownRefusal);
  await assert.rejects(session.apply(operation), markdownRefusal);
  // Neither side of an update may be Markdown.
  const html = { ...operation.before, format: 'html' as const };
  for (const change of [{ ...operation, before: html }, { ...operation, after: { ...operation.after, format: 'html' as const } }]) {
    await assert.rejects(session.capability(change), markdownRefusal);
    await assert.rejects(session.apply(change), markdownRefusal);
  }
  assert.deepEqual(writes, []);
});

test('criteria whose format 7.1 does not prove are not updated', async () => {
  const { session, operation, writes } = await connect(() => [row(4)], refusePreview(400));
  await assert.rejects(session.capability(operation), unprovenRefusal);
  await assert.rejects(session.apply(operation), unprovenRefusal);
  assert.deepEqual(writes, []);
});

test('a write that was made can be verified when the preview version is refused afterwards', async () => {
  let refused = false;
  let written = false;
  const { session, operation, writes } = await connect(
    () => [{ ...row(4, { [criteria]: written ? '<p>60 minutes</p>' : '<p>30 minutes</p>', 'System.ChangedBy': { id: actor } }), rev: written ? 4 : 3 }],
    version => refused && version === preview ? new Response(null, { status: 400 }) : undefined);
  assert.equal(await session.capability(operation), 'direct');
  await session.apply(operation);
  assert.equal(writes.at(-1), '?api-version=7.1');
  written = refused = true;
  assert.equal(await session.verify(operation, true), true);
});

test('the round trip names Markdown criteria as the reason', async () => {
  const booking = 'FR-001: The system MUST hold a booking for 30 minutes. The system MUST NOT charge an expired booking.';
  const markdown = await read({ rows: () => [row(4, { [criteria]: booking }, marked(criteria))] }).capture;
  await assert.rejects(makeRoundTrip(markdown, ['4']), markdownRefusal);
  const html = await read({ rows: () => [row(4, { [criteria]: '<p>' + booking + '</p>' })] }).capture;
  await assert.rejects(makeRoundTrip(html, ['4'], markdown), markdownRefusal);
  const { profile, desired } = await makeRoundTrip(html, ['4']);
  const plan = await planFieldUpdates(profile, desired, markdown, html, { accountId: 'operator', workspace: '/lab' });
  assert.ok(plan.operations.every(operation => operation.mode === 'unknown'));
});

function listing(items: [number, string][], omitted: number[] = []) {
  const requests: string[] = [];
  const get = async (url: string, body?: object) => {
    const sent = body as { query?: string; ids?: number[] };
    requests.push(url.includes('/wiql') ? 'wiql' : 'batch ' + sent.ids!.length);
    if (sent.query) {
      const top = Number(new URL(url).searchParams.get('$top'));
      const filtered = sent.query.includes('[System.WorkItemType] IN');
      return { workItems: items.filter(([, type]) => !filtered || ['User Story', 'Task'].includes(type)).slice(0, top).map(([id]) => ({ id })) };
    }
    return { value: sent.ids!.filter(id => !omitted.includes(id))
      .map(id => ({ id, fields: { 'System.Title': 'Item ' + id, 'System.WorkItemType': items.find(item => item[0] === id)![1] } })) };
  };
  return { requests, list: azureItems(get, 'sandbox', 'Lab', 'Lab') };
}
const many = (count: number, type: (id: number) => string) => Array.from({ length: count }, (_, index) => [index + 1, type(index + 1)] as [number, string]);

test('the item list names the types that its filter left out, with their count', async () => {
  const small = listing([[1, 'Bug'], [2, 'User Story'], [3, 'Feature'], [4, 'Bug'], [5, 'Task']]);
  const found = await small.list;
  assert.deepEqual(found.options.map(option => option.id), ['2', '5']);
  assert.deepEqual(found.unread, [{ type: 'Bug', count: 2 }, { type: 'Feature', count: 1 }]);
  assert.deepEqual([found.limited, small.requests], [false, ['wiql', 'batch 5']]);
  assert.deepEqual(presentable(found).unread, found.unread);
  assert.deepEqual((await listing([[2, 'Task']]).list).unread, []);
  assert.deepEqual(await listing([]).list, { options: [], limited: false, unread: [] });
});

test('a list of up to 400 items takes one more batch and keeps its limit of 200', async () => {
  const two = listing(many(400, id => id % 8 ? 'Task' : 'Bug'));
  const found = await two.list;
  assert.deepEqual(two.requests, ['wiql', 'batch 200', 'batch 200']);
  assert.deepEqual([found.options.length, found.limited, found.unread], [200, true, [{ type: 'Bug', count: 50 }]]);
  assert.equal(found.options.at(-1)!.id, '228');
});

test('a larger area is listed by the filter, and what it left out stays unknown', async () => {
  const large = listing(many(401, id => id > 400 || id % 2 ? 'Task' : 'Bug'));
  const found = await large.list;
  assert.deepEqual(large.requests, ['wiql', 'wiql', 'batch 200']);
  assert.deepEqual([found.options.length, found.limited, 'unread' in found], [200, true, false]);
  assert.equal(presentable(found).unread, undefined);
});

test('an omitted row is not offered nor counted as a type, and the list is incomplete', async () => {
  const found = await listing([[1, 'Task'], [2, 'Bug']], [2]).list;
  assert.deepEqual([found.options.map(option => option.id), found.limited, found.unread], [['1'], true, []]);
});
