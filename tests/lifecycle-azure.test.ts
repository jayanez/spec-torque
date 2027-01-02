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
import { snapshotText, inspectSourceSnapshot } from '../src/core/lifecycle.js';
import { inspectLifecycle, lifecycleInspectionText } from '../src/core/lifecycle-inspection.js';
import { describeMissingAccess } from '../src/node/lifecycle-sync-confirm.js';
import { transport } from '../src/node/lifecycle-transport.js';
import { lifecycleImpact } from '../src/core/lifecycle-impact.js';
import { itemReading, missingFields, summarize } from '../src/web/capture-model.js';
import { azureProcess } from './azure-process.js';

const projectId = 'c9743f14-119f-4f66-95a7-18812c303e18';
const actor = '41186335-61ee-46a1-b5af-6f7a244add04';
const criteria = 'Microsoft.VSTS.Common.AcceptanceCriteria';
const description = 'System.Description';
const azure = { provider: 'azure-devops', tenant: 'sandbox', project: 'Lab', area: 'Lab\\Booking', language: 'en' } as const;
const env = { SPECTORQUE_AZURE_ACCESS_TOKEN: 'mock' };
const preview = '7.2-preview.1';
const markdownRefusal = /Markdown.*not updated/;
const unprovenRefusal = /did not prove the format.*not updated/;
const unproven = (capture: SourceSnapshotV1, id = '4') => capture.items.find(item => item.id === id)!.fields
  .filter(field => field.id.startsWith('format:') && field.coverage === 'unknown').map(field => field.id);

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
    const process = azureProcess(input);
    if (process) return process;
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
const refusal = (typeKey: string, status = 400) => Response.json({ typeKey, message: 'provider text' }, { status });
const refusePreview = (status: number) => (version: string) =>
  version === preview ? refusal('VssVersionOutOfRangeException', status) : undefined;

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

// The levels of the process, which say that only stories and tasks have a kind here.
const levels = { taskBacklog: { workItemTypes: [{ name: 'Task' }] }, requirementBacklog: { workItemTypes: [{ name: 'User Story' }] },
  portfolioBacklogs: [{ workItemTypes: [{ name: 'Epic' }] }] };
function listing(items: [number, string][], omitted: number[] = []) {
  const requests: string[] = [];
  const get = async (url: string, body?: object) => {
    const sent = body as { query?: string; ids?: number[] } | undefined;
    if (url.includes('/processconfiguration')) { requests.push('levels'); return levels; }
    requests.push(url.includes('/wiql') ? 'wiql' : 'batch ' + sent!.ids!.length);
    if (sent!.query) {
      const only = /\[System\.WorkItemType\] IN \((.*?)\) ORDER BY/.exec(sent!.query)?.[1];
      return { workItems: items.filter(([, type]) => !only || only.includes("'" + type + "'"))
        .slice(0, Number(new URL(url).searchParams.get('$top'))).map(([id]) => ({ id })) };
    }
    return { value: sent!.ids!.filter(id => !omitted.includes(id))
      .map(id => ({ id, fields: { 'System.Title': 'Item ' + id, 'System.WorkItemType': items.find(item => item[0] === id)![1] } })) };
  };
  return { requests, list: azureItems(get, 'sandbox', 'Lab', 'Lab') };
}
const many = (count: number, type: (id: number) => string) => Array.from({ length: count }, (_, index) => [index + 1, type(index + 1)] as [number, string]);
const offered = (found: { options: { id: string; disabled?: boolean }[] }) => found.options.filter(option => !option.disabled).map(option => option.id);

test('the item list holds every type and names those without a kind, with their count', async () => {
  const small = listing([[1, 'Bug'], [2, 'User Story'], [3, 'Risk'], [4, 'Bug'], [5, 'Task']]);
  const found = await small.list;
  assert.deepEqual(found.options.map(option => option.id), ['1', '2', '3', '4', '5']);
  assert.deepEqual(offered(found), ['2', '5']);
  assert.deepEqual(found.unread, [{ type: 'Bug', count: 2 }, { type: 'Risk', count: 1 }]);
  assert.deepEqual([found.limited, small.requests], [false, ['wiql', 'batch 5', 'levels']]);
  assert.deepEqual(presentable(found).unread, found.unread);
  assert.deepEqual((await listing([[2, 'Task']]).list).unread, []);
  assert.deepEqual(await listing([]).list, { options: [], limited: false, unread: [] });
});

test('a list of up to 400 items takes one more batch, to count the types, and keeps its limit of 200 to choose from', async () => {
  const two = listing(many(400, id => id % 8 ? 'Task' : 'Bug'));
  const found = await two.list;
  assert.deepEqual(two.requests, ['wiql', 'batch 200', 'batch 200', 'levels']);
  assert.deepEqual([offered(found).length, found.options.length, found.limited, found.unread], [200, 250, true, [{ type: 'Bug', count: 50 }]]);
  assert.equal(offered(found).at(-1), '228');
});

test('items of a type that is not read do not take the places of those that can be chosen', async () => {
  const found = await listing(many(350, id => id <= 150 ? 'Risk' : 'Task')).list;
  assert.deepEqual([offered(found).length, found.limited, found.unread], [200, false, [{ type: 'Risk', count: 150 }]]);
});

test('in a larger area the items to choose are found by their type, and the types are not counted', async () => {
  const large = listing(many(1000, id => id <= 200 ? 'Risk' : 'Task'));
  const found = await large.list;
  assert.deepEqual(large.requests, ['wiql', 'batch 200', 'levels', 'wiql', 'batch 200']);
  assert.deepEqual([offered(found).length, found.options.length, found.limited, found.uncounted, 'unread' in found],
    [200, 400, true, true, false]);
  assert.equal(presentable(found).uncounted, true);
  // Without one type that is read, there is nothing to ask for again.
  const none = listing(many(401, () => 'Risk'));
  assert.deepEqual([offered(await none.list), none.requests], [[], ['wiql', 'batch 200', 'levels', 'wiql']]);
});

test('the second query of a larger area adds only what the first batch did not hold, in order', async () => {
  const found = await listing(many(401, id => id % 2 ? 'Task' : 'Risk')).list;
  const ids = found.options.map(option => Number(option.id));
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(ids, [...ids].sort((a, b) => a - b));
});

test('only a refusal of the levels is a lack of permission, and any other failure is said apart', async () => {
  const answering = async (levelsAnswer: () => unknown) => {
    const found = await azureItems(async (url, body) => url.includes('/processconfiguration') ? levelsAnswer()
      : url.includes('/wiql') ? { workItems: [{ id: 1 }] }
        : { value: [{ id: 1, fields: { 'System.Title': 'One', 'System.WorkItemType': 'Task' } }] }, 'sandbox', 'Lab', 'Lab');
    const shown = presentable(found);
    return [shown.refused, shown.unreadLevels];
  };
  const failing = (message: string) => () => { throw new Error(message); };
  for (const status of [401, 403]) assert.deepEqual(await answering(failing('Lifecycle provider returned HTTP ' + status + '.')), [true, undefined]);
  for (const answer of [failing('Lifecycle provider returned HTTP 404.'), failing('Lifecycle provider returned HTTP 503.'),
    failing('Lifecycle provider request failed.'), () => ({ nothing: true }), () => undefined]) {
    assert.deepEqual(await answering(answer), [undefined, true]);
  }
  assert.deepEqual(await answering(() => levels), [undefined, undefined]);
});

test('an omitted row is not offered nor counted as a type, and the list is incomplete', async () => {
  const found = await listing([[1, 'Task'], [2, 'Bug']], [2]).list;
  assert.deepEqual([found.options.map(option => option.id), found.limited, found.unread], [['1'], true, []]);
});

test('on 7.2 only no mark or html is HTML, and only markdown is Markdown; anything else is unproven and never written', async () => {
  const proven: [unknown, string][] = [[undefined, 'html'], [null, 'html'], [{}, 'html'], [{ 'Custom.Other': 'Plaintext' }, 'html'],
    [{ [criteria]: ' HTML ' }, 'html'], [{ [criteria]: ' MarkDown ' }, 'markdown'], [{ [criteria.toLowerCase()]: 'markdown' }, 'markdown']];
  for (const [map, format] of proven) {
    const capture = await read({ rows: () => [row(4, {}, { multilineFieldsFormat: map })] }).capture;
    assert.deepEqual([evidence(capture, criteria).format, unproven(capture), capture.coverage], [format, [], 'complete'], JSON.stringify(map));
  }
  const doubtful: unknown[] = [[], 'markdown', 7, true, { format: 'Markdown' }, { [criteria]: 0 }, { [criteria]: null },
    { [criteria]: 'Plaintext' }, { [criteria]: '' }, { [criteria]: { format: 'Markdown' } }, { [criteria]: ['html'] },
    { [criteria]: 'html', [criteria.toUpperCase()]: 'markdown' }];
  for (const map of doubtful) {
    const name = JSON.stringify(map);
    const { session, operation, writes } = await connect(() => [row(4, {}, { multilineFieldsFormat: map })]);
    assert.equal(evidence(session.snapshot, criteria).format, 'html', name);
    assert.ok(unproven(session.snapshot).includes('format:' + criteria), name);
    assert.deepEqual([session.snapshot.items[0].coverage, session.snapshot.coverage], ['partial', 'partial'], name);
    await assert.rejects(session.capability(operation), unprovenRefusal, name);
    await assert.rejects(session.apply(operation), unprovenRefusal, name);
    assert.deepEqual(writes, [], name);
  }
});

test('a text of unproven format is named in the capture and in its text, and the Workbench gives that reason', async () => {
  const capture = await read({ batch: refusePreview(400), rows: () => [row(4, {}, marked())] }).capture;
  assert.deepEqual(unproven(capture), ['format:body', 'format:' + criteria]);
  // The list of items has no fields, and the view of one item has them: both give the reason, once.
  for (const view of [inspectSourceSnapshot(capture), inspectSourceSnapshot(capture, '4')]) {
    assert.equal(snapshotText(view, 'en').match(/format of "body" could not be proven/g)?.length, 1);
    assert.match(snapshotText(view, 'es'), /no se pudo probar el formato de "body"/i);
    assert.doesNotMatch(snapshotText(view, 'en'), /format:body/);
  }
  const status = inspectLifecycle(capture, undefined, undefined, undefined, 'status');
  assert.match(lifecycleInspectionText(status, 'en', capture), /"4" The format of "body" could not be proven/);
  assert.deepEqual([missingFields(capture.items[0]), itemReading(capture.items[0])], [[], 'format']);
});

test('on 7.1 the criteria that are marked html are written, though the description is not proven', async () => {
  const { session, operation } = await connect(() => [row(4, {}, { multilineFieldsFormat: { [criteria]: 'html' } })], refusePreview(400));
  assert.deepEqual(unproven(session.snapshot), ['format:body']);
  assert.equal(session.snapshot.items[0].coverage, 'partial');
  assert.equal(await session.capability(operation), 'direct');
});

test('only a version error, or a 400 without a readable type, falls back', async () => {
  const versions = ['VssVersionOutOfRangeException', 'VssVersionNotSupportedException', 'VssInvalidPreviewVersionException'];
  const fallBack: (() => Response)[] = [...versions.map(key => () => refusal(key)), () => new Response(null, { status: 400 }),
    () => new Response('<html>', { status: 400 }), () => Response.json({}, { status: 400 }), () => Response.json(null, { status: 400 }),
    () => refusal('not a type name'), () => Response.json({ typeKey: 'VssServiceException', padding: 'x'.repeat(70_000) }, { status: 400 })];
  for (const [index, answer] of fallBack.entries()) {
    const mock = read({ batch: version => version === preview ? answer() : undefined });
    await mock.capture;
    assert.deepEqual(mock.batches, [preview, '7.1'], 'fallback ' + index);
  }
  const other = read({ batch: () => refusal('WorkItemFieldInvalidException') });
  await assert.rejects(other.capture, { message: 'Lifecycle provider returned HTTP 400.' });
  assert.deepEqual(other.batches, [preview]);
});

test('a synchronization plan does not offer a text of unproven format, in either direction', async () => {
  const booking = 'FR-001: The system MUST hold a booking for 30 minutes. The system MUST NOT charge an expired booking.';
  const html = '<p>' + booking + '</p>';
  const capture = (rows: string, batch?: Options['batch']) => read({ rows: () => [row(4, { [criteria]: rows })], batch }).capture;
  const proven = await capture(html);
  const { profile, desired } = await makeRoundTrip(proven, ['4']);
  const context = { accountId: 'operator', workspace: '/lab' };
  const base = await capture(html, refusePreview(400));
  const changed = await capture(html.replace('30', '45'), refusePreview(400));
  // A local file that still holds the text as the capture recorded it.
  const local = { ...desired, items: structuredClone(base.items) };
  // Both sides unproven, only the capture, and only the local file.
  const provenChange = await capture(html.replace('30', '45'));
  for (const [mine, theirs, common] of [[local, changed, base], [desired, base, proven], [local, provenChange, proven]]) {
    const plan = await planFieldUpdates(profile, mine, theirs, common, context);
    assert.deepEqual(plan.operations, []);
    assert.ok(plan.blockers.some(blocker => blocker.reason === 'unproven-format' && blocker.fieldId === criteria));
    // The command says why on the error stream, as it does for a permission that is missing.
    assert.match(describeMissingAccess(plan.blockers, 'en'), /"4" · .*format of "Microsoft\.VSTS\.Common\.AcceptanceCriteria" could not be proven/);
  }
  await assert.rejects(makeRoundTrip(base, ['4']), unprovenRefusal);
  await assert.rejects(makeRoundTrip(proven, ['4'], base), unprovenRefusal);
});

test('the types of a list are cut for display', () => {
  const found = presentable({ options: [], limited: false, unread: [{ type: 'x'.repeat(300), count: 2 }] });
  assert.deepEqual(found.unread, [{ type: 'x'.repeat(199) + '…', count: 2 }]);
});

test('a failure that is not a 400 surfaces as it is and is not retried', async () => {
  for (const status of [401, 403, 429, 500, 503]) {
    const mock = read({ batch: () => refusal('VssVersionOutOfRangeException', status) });
    await assert.rejects(mock.capture, new RegExp('HTTP ' + status));
    assert.ok(mock.batches.every(version => version === preview), 'status ' + status);
  }
});

test('a field named like a format mark is one only when its text is observed', async () => {
  const capture = await read({ batch: refusePreview(400), rows: () => [row(4, {}, marked())] }).capture;
  const seen = capture.items[0].fields.find(field => field.id === 'body')!;
  for (const other of [[], [{ id: 'notes', coverage: 'unknown' as const }], [{ id: 'notes', coverage: 'absent' as const }]]) {
    const imported = structuredClone(capture);
    imported.items[0].fields = [seen, { id: 'format:notes', coverage: 'unknown' }, ...other];
    const view = inspectSourceSnapshot(imported, '4');
    assert.match(snapshotText(view, 'en'), /"format:notes"/);
    assert.doesNotMatch(snapshotText(view, 'en'), /could not be proven/);
    assert.equal(inspectSourceSnapshot(imported).items[0].hasOwnProperty('unprovenFormats'), false);
    assert.ok(lifecycleImpact(imported, imported).fields.some(field => field.fieldId === 'format:notes'));
  }
  const paired = structuredClone(capture);
  paired.items[0].fields = [{ ...seen, id: 'notes' }, { id: 'format:notes', coverage: 'unknown' }];
  assert.match(snapshotText(inspectSourceSnapshot(paired, '4'), 'en'), /format of "notes" could not be proven/);
});

test('the impact between captures does not list a format mark', async () => {
  const unprovenRead = await read({ batch: refusePreview(400), rows: () => [row(4, {}, marked())] }).capture;
  const provenRead = await read({ rows: () => [row(4)] }).capture;
  for (const [current, base] of [[unprovenRead, unprovenRead], [unprovenRead, provenRead], [provenRead, unprovenRead]]) {
    assert.deepEqual(lifecycleImpact(current, base).fields.filter(field => field.fieldId.startsWith('format:')), []);
  }
});

test('the report of one item names the formats of that item only', async () => {
  const capture = await read({ batch: refusePreview(400), rows: () => [row(4, {}, marked()), row(5, {}, marked())] }, ['4', '5']).capture;
  const text = lifecycleInspectionText(inspectLifecycle(capture, '4', undefined, undefined, 'status'), 'en', capture);
  assert.match(text, /"4" The format of "body"/);
  assert.doesNotMatch(text, /"5" The format/);
});

test('the body of a refused request that is not read is cancelled', async () => {
  const answers: [number, Record<string, string>][] = [[403, {}], [500, {}], [400, { 'content-length': '70000' }]];
  for (const [status, headers] of answers) {
    let cancelled = false;
    const body = new ReadableStream({ cancel: () => { cancelled = true; } });
    const get = transport('Basic x', async () => new Response(body, { status, headers }));
    await assert.rejects(get('https://dev.azure.com/org/x'), new RegExp('HTTP ' + status));
    assert.equal(cancelled, true, 'status ' + status);
  }
});

test('the Workbench counts an unproven format apart, and keeps the other reasons of an item', async () => {
  const capture = await read({ batch: refusePreview(400), rows: () => [row(4, {}, marked()), row(5, {}, marked())] }, ['4', '5']).capture;
  const [only, both] = structuredClone(capture.items);
  both.fields.push({ id: 'dependencies', coverage: 'unknown' });
  // Dependencies that were not read are named, so they add no other reason to an item with an unproven format.
  assert.deepEqual([itemReading(only), itemReading(both)], ['format', 'format']);
  const summary = summarize({ ...capture, items: [only, both] });
  assert.deepEqual([summary.format, summary.extra, summary.status], [2, 0, 'content']);
  assert.equal(summarize({ ...capture, items: [only] }).status, 'content');
  const unpaired = structuredClone(only);
  unpaired.fields.push({ id: 'format:notes', coverage: 'unknown' });
  assert.deepEqual(missingFields(unpaired).map(field => field.id), ['format:notes']);
});

const remoteBlocker = { relations: [{ rel: 'System.LinkTypes.Remote.Dependency-Reverse', url: 'https://dev.azure.com/other/_apis/wit/workItems/9' }] };
const twoParents = { relations: [1, 2].map(id => ({ rel: 'System.LinkTypes.Hierarchy-Reverse', url: 'https://dev.azure.com/org/_apis/wit/workItems/' + id })) };

test('dependencies that are not read are recorded, so that an unproven format does not hide them', async () => {
  for (const relations of [remoteBlocker, { relations: [{ rel: 'System.LinkTypes.Dependency-Reverse', url: 'vstfs:///unreadable' }] }]) {
    const capture = await read({ batch: refusePreview(400), rows: () => [row(4, {}, { ...marked(), ...relations })] }).capture;
    assert.ok(capture.items[0].fields.some(field => field.id === 'dependencies' && field.coverage === 'unknown'));
    assert.equal(itemReading(capture.items[0]), 'format');
    const summary = summarize(capture);
    assert.deepEqual([summary.extra, summary.format, summary.status], [0, 1, 'content']);
    const [item] = inspectLifecycle(capture, '4', undefined, undefined, 'status').status!.items;
    assert.deepEqual([item.dependenciesRead, item.review], [false, 'unknown']);
  }
  const read4 = await read({ rows: () => [row(4)] }).capture;
  assert.ok(!read4.items[0].fields.some(field => field.id === 'dependencies'));
});

test('every item with an unproven format is counted, also one with another gap', async () => {
  const capture = await read({ batch: refusePreview(400), rows: () => [row(4, {}, marked()), row(5, {}, { ...marked(), ...twoParents })] },
    ['4', '5']).capture;
  assert.deepEqual(capture.items.map(itemReading), ['format', 'format']);
  assert.deepEqual([summarize(capture).format, summarize(capture).extra], [2, 0]);
});
