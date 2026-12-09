/**
 * H218 (#218) twins, frozen with docs/precision-h218.md: the outcome-observability predicate (an outcome names a state, an
 * artifact, a refusal or an exit code, EN and ES) and the extraction of scenario outcomes. The twins are read from
 * fixtures/precision/h218-twins.json, written before the predicate.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cohenKappa, drawSample, outcomesOf, observability } from '../scripts/precision/h218-predicate.js';

const twins = JSON.parse(readFileSync(new URL('../fixtures/precision/h218-twins.json', import.meta.url), 'utf8')) as {
  cases: { id: string; construct: string; language: 'en' | 'es'; outcome: string; observable: boolean; kinds: string[] }[];
};

test('the twin file has the frozen shape: 48 cases, both languages in every construct', () => {
  assert.equal(twins.cases.length, 48);
  for (const construct of ['state', 'artifact', 'refusal', 'exit-code']) assert.equal(twins.cases.filter(c => c.construct === construct).length, 6);
  for (const construct of ['quantified-unobservable', 'observable-unquantified', 'unobservable']) assert.equal(twins.cases.filter(c => c.construct === construct).length, 8);
  for (const language of ['en', 'es']) assert.ok(twins.cases.some(c => c.language === language && c.construct === 'quantified-unobservable'));
});

for (const twin of twins.cases) {
  test(`twin ${twin.id}`, () => {
    const result = observability(twin.outcome);
    assert.equal(result.observable, twin.observable, twin.outcome);
    assert.deepEqual(result.kinds, twin.kinds, twin.outcome);
  });
}

test('extraction: Gherkin lines, with And/But continuation, in English and Spanish', () => {
  const found = outcomesOf([
    'Scenario: lock', 'Given a user', 'When the password fails 3 times', 'Then the account is locked', 'And an email is sent', '', 'But nothing else', 'When it ends', 'Entonces la cuenta queda bloqueada', 'Y se envía un correo',
  ].join('\n'));
  assert.deepEqual(found.map(o => [o.line, o.text]), [
    [4, 'the account is locked'], [5, 'an email is sent'], [9, 'la cuenta queda bloqueada'], [10, 'se envía un correo'],
  ]);
});

test('extraction: Spec Kit one-line scenarios and OpenSpec bold steps', () => {
  const found = outcomesOf([
    '1. **Given** a cart, **When** the user pays, **Then** the order status becomes `paid`',
    '2. **Dado** un carrito, **Cuando** se paga, **Entonces** se genera una factura',
    '- **WHEN** the file is missing', '- **THEN** the command exits with code 2', '- **AND** an error message is shown',
    '- When x happens, then the request is rejected',
  ].join('\n'));
  assert.deepEqual(found.map(o => o.text), ['the order status becomes `paid`', 'se genera una factura', 'the command exits with code 2', 'an error message is shown', 'the request is rejected']);
});

test('extraction: prose "then", a heading or a Given/When step ends a continuation, and an And with no Then is not an outcome', () => {
  assert.deepEqual(outcomesOf('Open the file and then the system saves it.\nAnd the user waits.'), []);
  const found = outcomesOf(['Then the order is saved', '## Next', 'And the page closes', 'Then it ships', 'Given a cart', 'And it is empty'].join('\n'));
  assert.deepEqual(found.map(o => o.text), ['the order is saved', 'it ships']);
});

test('verbs that are also nouns count only as verbs', () => {
  assert.deepEqual(observability('the system logs an entry for each login').kinds, ['artifact']);
  assert.equal(observability('the operation completes for 10,000 records').observable, false);
  assert.deepEqual(observability('se envía un correo').kinds, ['artifact']);
});

test('extraction: a Then line keeps its whole text, even when it says "then" again', () => {
  assert.deepEqual(outcomesOf('Then the order is saved, and then the email is sent.').map(o => o.text), ['the order is saved, and then the email is sent']);
  assert.deepEqual(outcomesOf('Given a cart, When it is paid, Then the stock drops, then the page closes').map(o => o.text), ['the page closes']);
});

test('kappa of no items is not a number', () => {
  assert.throws(() => cohenKappa([]));
});

test('sample: a pool too small for a stratum is refused, not silently shortened', () => {
  assert.throws(() => drawSample([{ id: 'a', text: 'x', kinds: ['state'] }], 10, 1), /fewer/);
});

test('robust: a long adversarial outcome is bounded and fast', () => {
  const started = performance.now();
  const result = observability('is '.repeat(5000) + 'x');
  assert.equal(result.observable, false);
  assert.ok(performance.now() - started < 50);
  assert.deepEqual(observability('the account is locked ' + 'a'.repeat(2000)).kinds, ['state']);
});

test('sample: deterministic for a seed, stratified, shuffled, and the key stays out of the packet', () => {
  const pool = Array.from({ length: 300 }, (_, i) => ({ id: `o${i}`, text: `outcome ${i}`, kinds: i % 2 ? ['state'] : [] as string[] }));
  const a = drawSample(pool, 20, 218218), b = drawSample(pool, 20, 218218), c = drawSample(pool, 20, 1);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.packet.map(p => p.id), c.packet.map(p => p.id));
  assert.equal(a.packet.length, 20);
  assert.equal(a.key.filter(k => k.accepted).length, 10);
  assert.ok(a.packet.every(p => !('accepted' in p) && !('kinds' in p)));
});

test('kappa: perfect, chance and degenerate agreement', () => {
  assert.equal(cohenKappa([[true, true], [false, false], [true, true], [false, false]]), 1);
  assert.equal(cohenKappa([[true, false], [false, true], [true, false], [false, true]]), -1);
  assert.equal(cohenKappa([[true, true], [true, true]]), 1);
});
