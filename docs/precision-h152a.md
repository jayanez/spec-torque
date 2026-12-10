# Pre-registered hypothesis H152a: Spanish plural and future modals in E2.1, on lines with two or more obligatory modals (#152)

Tracking: [#152](https://github.com/jayanez/spec-torque/issues/152). Method:
[precision replay](precision-replay.md) (#39). Results go to
[precision decisions](precision-decisions.md). Wave plan:
[#154](https://github.com/jayanez/spec-torque/issues/154), W4. Retry of
[H152](precision-h152.md), which failed gate 4 and was reverted; the owner chose this narrowed retry on
2026-12-01 ([decision](precision-decisions.md#h152-spanish-obligatory-modals-in-e21--fails-gate-4-adjudication-reverted-owner-decides)).

**Status: frozen on 2026-12-01, on baseline B152a and before the candidate exists.** Measured on 2026-12-01: **holds; lands in engine 0.1.24** ([decision](precision-decisions.md#h152a-spanish-plural-and-future-modals-in-e21-on-lines-with-two-or-more-obligatory-modals--holds-lands-in-engine-0124)). Nothing in the
sections before [Amendments](#amendments) is changed after the candidate is built. Later facts go in
dated amendments; a gate's row keeps the result of the frozen harness.

## Baseline engine

**B152a = `develop` at the merge of PR #169 (the H152 record). SHA: `6e6cd028174d73055e15325cb29a66ab2915c970`** (engine 0.1.23). The
candidate takes the next patch version, 0.1.24, and keeps it only if every gate holds.

## What motivated H152a, and why it is not evidence

H152 widened E2.1 to `DEBEN`, `DEBERÁ` and `DEBERÁN` on every line. It failed gate 4: of 100 sampled
added findings, 36 were not agreed independent obligations (threshold 5). Read after the labels, 35 of
the 36 failing lines carry one obligatory modal (coordinated subjects and lists under one predicate),
while 32 of the 33 sampled lines with two or more modals passed.

Those counts are **exploratory**. They were seen after the H152 labels and they motivated this rule;
they are **not evidence for H152a** and are not counted in any H152a gate. The H152 fresh roots that
produced them are earlier roots here (gate 3), never gate 4 roots. H152a is judged only on its own fresh
set, labeled by new sessions.

## The gap

Engine 0.1.23 matches E2.1's modals with `\b(?:MUST|SHALL|DEBE)\b` (ASCII boundaries). `DEBEN`, `DEBERÁ`
and `DEBERÁN` never match, so a Spanish line with two plural or future obligations gets no E2.1
finding, while its English twin does:

```md
- REQ-001: El sistema DEBERÁ registrar el pedido y DEBERÁ enviar un correo.   <- no finding (0.1.23)
- REQ-001: The system SHALL record the order and SHALL send an email.           <- E2.1 finding
```

## Policy

**H152a.** E2.1 counts `DEBEN`, `DEBERÁ` and `DEBERÁN` as obligatory modals **only on a line that
carries two or more obligatory modals**, counting `MUST`, `SHALL`, `DEBE`, `DEBEN`, `DEBERÁ` and
`DEBERÁN`.

Exactly, for the line rule and for the status predicate, per line (a segment between `\n`, `\r`,
U+2028 and U+2029, as `.` reads them):

1. **B152a's answer is kept.** A line B152a flags (or counts for the status) stays so. `MUST`, `SHALL`
   and `DEBE` keep the B152a rule byte for byte: their regexes, ASCII `\b` and flags do not change, and
   no line becomes newly passing.
2. **The added forms.** Otherwise, the line rule also holds when (a) the line carries two or more
   obligatory modals and (b) an `and`/`y` match (B152a regex, `/\b(?:and|y)\b/i`) ends at least one
   character before a `DEBEN`, `DEBERÁ` or `DEBERÁN` match on that line. The status predicate also
   accepts a `;` in place of the `and`/`y`, as B152a's does.
3. **Matching the modals for (a) and (b).** Any case, between the boundaries of the engine's normative
   `modal` regex (`(?<![\p{L}\p{N}\p{M}_])` and `(?![\p{L}\p{N}\p{M}_])`, flag `iu`), with the
   decomposed `A` + U+0301 accepted as `Á`, longer forms first:
   - obligatory: `MUST|SHALL|DEBER(?:Á|A\u0301)N|DEBER(?:Á|A\u0301)|DEBEN|DEBE`;
   - added: `DEBER(?:Á|A\u0301)N|DEBER(?:Á|A\u0301)|DEBEN`.
   The count uses non-overlapping matches. The line is not normalized; evidence keeps the original text.
4. **Markers.** As today, `[NEEDS CLARIFICATION: …]` markers are removed before the line rule (so a
   modal inside a marker is not counted there); the status predicate reads the line as it is.

`scripts/precision/h152a-policy.ts` states this directly (it reuses H152's frozen B152 rule) and is the
reference the judge and the twin test use.

**Message codes.** Findings carry the existing 98b code `E2.1.compound-obligation` with its English and
Spanish messages and suggestion. No code, catalog entry or message is added.

**Recorded limits (EN/ES parity, CONSTITUTION §9).** These are stated, not silent:
- **One-modal Spanish lines with an added form stay unflagged**, while their English twins keep the
  finding: `Los administradores y los auditores DEBEN poder consultar el historial.` gets none;
  `The administrators and the auditors MUST be able to view the history.` keeps one. The English rule's
  known imprecision on one-modal lines (H94) is not carried into Spanish, and English is not changed.
- **`DEBE` keeps its B152a rule**, so a one-modal singular line (`El cliente y el servidor DEBE validar
  el token.`) keeps its finding while the plural one does not.
- Out of scope, as in H152: `SHOULD`, `MAY`, `DEBERÍA`, `DEBERÍAN`, `PUEDE`, `PUEDEN`; other
  conjugations; `HA DE`/`TIENE QUE`; the Spanish `e` (twin `e-limit`).

## Derivation

As in [H152](precision-h152.md#derivation), re-checked on B152a: the line finding runs on every
admitted requirement line of spec, plan and tasks documents; the status counts spec requirement lines;
E2 is monotone in each status, so E2 and the total can only fall; no other consumer reads E2.1;
admission does not change. A *newly failing line* is a line B152a passes for E2.1 and the candidate
fails. Under rule 1 no line is newly passing.

## Predictions

1. **Historical and earlier controls.** The 716 historical predictions do not change. The minimal pairs
   change 0 rows. `node --import tsx scripts/precision/h152a-policy.ts scan` over the 279 tracked files
   of `fixtures/`, `tests/` and `integrations/` (the H152 and H152a twins excepted) finds **0** lines on
   which the two rules differ (run before freezing). So every earlier twin suite and test is unchanged,
   with one exception, the H152 twins themselves:
   - exactly **8** H152 twins flip to H152's expectation: `plural-es`, `future-es`, `future-plural-es`,
     `lowercase-es`, `mixed-status-es`, `plan-line-es`, `semicolon-es`, `nfd-es` (two modals each);
   - `coordinated-parties-es` and the versioned row `h94-unmatched-modal-es@h152` (one modal each) keep
     the B152a outcome, so the H94 control `unmatched-modal-es` keeps its expectation and the H152
     versioned row is not met.
   The always-on H152 test pins B152 on those 8 twins; the candidate commit hands them to
   `tests/precision-h152a.test.ts`, which asserts they meet H152's expectation. The H152 record, twins,
   policy and judge are not edited.
2. A feature none of whose active documents has a newly failing line is identical in both engines.
3. Otherwise, as H152's prediction 3: only E2.1 findings are added, each on a newly flagged line, none is
   removed and every other finding is identical; E2.1 moves only `supported` → `partial`, `supported` →
   `missing` or `partial` → `missing`, only when a newly failing line is a spec requirement line;
   evidence and reason change only with that line leaving the passing hits; only E2 and the total change,
   and they only fall; nothing else changes.
4. **Pilot** (development data, counts only): nothing outside prediction 3. Not run if the pilot
   repository is not in the environment; that is recorded.

## Twins

`fixtures/precision/h152a-pairs.json`, 44 cases (22 EN/ES pairs) in the H152 layout; each pins the E2.1
status and the complete findings. Several rows are copied from `h152-pairs.json`.

| Pair | EN | ES | B152a (ES) | H152a (ES) |
|---|---|---|---|---|
| `two-modals` (owner's example) | `The system SHALL record the order and SHALL send an email.` | `El sistema DEBERÁ registrar el pedido y DEBERÁ enviar un correo.` | no finding | finding, `missing` |
| `plural`, `future`, `future-plural`, `lowercase`, `nfd` | H152's rows (two modals) | | no finding | finding, `missing` |
| `mixed-forms` | `The service MUST validate the token and the clients MUST log each failure.` | `El servicio DEBE validar el token y los clientes DEBEN registrar cada fallo.` | no finding | finding, `missing` |
| `mixed-status` | H152's row | | `supported` | finding, `partial` |
| `plan-line` | H152's row | | no finding | finding, status unchanged |
| `semicolon` | H152's row | | `supported` | no finding, `missing` (status cue) |
| `single`, `object-list`, `out-of-scope-modal`, `word-boundary` (controls) | H152's rows | | no finding | no finding |
| `comma` (control) | `The services MUST validate the token, MUST log each failure.` | `Los servicios DEBEN validar el token, DEBEN registrar cada fallo.` | no finding | no finding |
| `optional-second` (control) | `… MUST validate the token and SHOULD log …` | `… DEBEN validar el token y DEBERÍAN registrar …` | no finding | no finding |
| `debe-unchanged` (control) | `The service MUST validate … and MUST log …` | `El servicio DEBE validar … y DEBE registrar …` | finding | finding |
| `debe-one-modal` (control) | `The client and the server MUST validate the token.` | `El cliente y el servidor DEBE validar el token.` | finding | finding |
| `one-modal-subject` (limit, owner's counter-example) | `The administrators and the auditors MUST be able to view the history.` | `Los administradores y los auditores DEBEN poder consultar el historial.` | no finding | **no** finding (EN keeps one) |
| `coordinated-parties` (limit) | `The client and the server MUST validate the token.` | `El cliente y el servidor DEBEN validar el token.` | no finding | **no** finding (EN keeps one) |
| `one-modal-list` (limit) | `The credentials, the tokens and the secrets MUST NOT enter any image.` | `Las credenciales, los tokens y los secretos NO DEBEN entrar en ninguna imagen.` | no finding | **no** finding (EN keeps one) |
| `e-limit` (limit) | H152's row | | no finding | no finding (EN keeps one) |

Checked before freezing: on B152a `tests/precision-h152a.test.ts` passes (4 tests, the H152a
expectations skipped); with `SPECTORQUE_H152A_TESTS=1` exactly the 10 Spanish targets are unmet.

## Gates (all must hold to land)

1. **Twins.** The candidate meets all 44 H152a twins. B152a meets every English case, control and limit
   and fails exactly the 10 Spanish targets. The 8 H152 twins of prediction 1 meet H152's expectation;
   every other earlier suite and test is unchanged. The minimal pairs change 0 rows. The judge on the
   twins (`h152a-judge.ts synthetic`) finds 0 violations.
2. **History.** The 716 historical predictions are unchanged (`npm run corpus:report -- --baseline
   <B152a>`: 0 of 36 observations, 0 of 220 metric groups) and `replay.ts synthetic` changes 0 rows.
3. **Earlier roots.** On H152's 187 gate 3 roots and H152's 13 fresh roots (200 roots, reconstructed as
   in Amendments H94-3 and H152-2 and recorded in an amendment before this gate is run), the frozen judge
   finds 0 items outside predictions 2 and 3, per feature. A feature over the 500-document limit is
   listed, not dropped.
4. **Fresh set and adjudication.** The same on the [H152a fresh set](#fresh-sources): 0 items outside the
   predictions. Then every added E2.1 finding, deduplicated by line text, or 100 drawn with **seed
   52152** when there are more, is labeled blind by the two [labelers](#labelers). **Threshold:** an item
   passes only when both label it `positive`; a `negative`, an `unknown` or a disagreement fails it. At
   most 2 may fail, or at most 5% of the items when there are more than 40.
5. **Evidence.** Every added finding and every E2.1 evidence item that leaves cites a line the judge
   found newly failing, at its path and line.
6. **Power.** Gate 4 needs at least **20** items. With fewer, the result is low-power: H152a does not
   land (inconclusive), it is reverted and the owner decides. The number of fresh newly flagged lines is
   reported.

## Fresh sources

**Never used before:** every repository and every owner in any `fixtures/precision/*-sources.json`
(the 137 earlier roots, H52c, H52c-a, H94 and H152 sets included) and the maintainer are excluded; one
repository per owner. Selected **before the candidate and before any candidate output**, from repository
metadata and code-search hits only (no file content read), by `scripts/precision/h152a-sources.ts`
as frozen here:
- GitHub REST code search, in search order, up to **5** eligible repositories per query: public,
  non-fork, not archived, MIT or Apache-2.0; pinned to the default-branch head SHA;
- queries, in order: `"y DEBERÁ" path:specs`, `"y DEBEN" path:specs`, `"y DEBERÁN" path:specs`,
  `"y deberá" filename:spec.md`;
- reserve queries, used only by the power check, in order: `"y DEBEN" filename:requirements.md`,
  `"y DEBERÁ" filename:requirements.md`, `"y DEBERÁN" extension:md`.

A short query is recorded and not replaced. Code search may fold the accent or the case; that is
recorded, not worked around. The result is committed as `fixtures/precision/h152a-sources.json`.

**Power check, before the candidate.** The roots are fetched (shallow, pinned, into the git-ignored
`.spec-torque/precision/roots-h94/`; a root that cannot be fetched is listed, never substituted) and
`h152a-judge.ts power --baseline <B152a> --roots <fresh-roots.json>` counts, with the reference policy
and the baseline's classification only, the distinct newly flagged line texts in features with a spec.
It prints counts, no text. If the total is below 30 (a margin over gate 6's 20, since not every policy
line is an admitted requirement line), reserve query 1 is appended (`--reserve 1`), its roots fetched
and the check repeated, then reserve 2 and 3. The set is frozen when the count reaches 30 or the
reserves run out, before the candidate is built. Counts and appended queries are recorded in an
amendment.

## Labelers

Two **new** Sonnet agent sessions, started for H152a, one packet each, with no other model call. They
did not write the rule and see neither the twins, the predictions, engine output, the key, this page,
nor each other's labels. Each reads every item in full, quotes each target line and gives one label with
a one-line reason grounded in the supplied text. The maintainer authorized these two calls and no
others.

**Packet.** `subject-packet.ts --detail <h152a-scan.json> --roots <fresh-roots.json> --out <dir>
--practice E2.1 --direction added --sample 100 --seed 52152 --proposition <proposition> --guide
docs/precision-h152a.md#labeling-guide`, four lines of context on each side. `key.json` is never shown.

### Labeling guide

Unchanged from H152, so that only the rule changes.

**Proposition** (H94's): "This line states two or more independent obligations of this feature:
different actions, different modal verbs, different responsible parties, or a second statement."
The labelers also read the owner's rule (H94 Q1 and Q2, 2026-11-29):
- One action under one modal verb, applied to a list of things, is **one** obligation, even though
  each listed thing could be checked on its own. `Las credenciales, los tokens y los secretos NO DEBEN
  entrar en ninguna imagen` is one obligation.
- Different actors or components that each must act are separate obligations. So are two actions,
  two modal verbs, a condition clause or a second sentence.

**Labels.** `positive` (the line holds independent obligations: the added finding is right),
`negative` (one obligation) and `unknown`, each with a one-line reason grounded in the supplied text.

## Candidate

Linear, in `src/core/linear-match.ts`: one search of each pattern per line, from a fixed start, with
one look-behind character, plus a count of obligatory modals that stops at two; timing cases for long
Spanish runs. `ENGINE_VERSION` 0.1.23 → 0.1.24 only if H152a lands; otherwise the candidate is reverted
and the engine stays 0.1.23.

## Replay

```sh
npx tsx --test tests/precision-h152a.test.ts
SPECTORQUE_H152A_TESTS=1 npx tsx --test tests/precision-h152a.test.ts
node --import tsx scripts/precision/h152a-policy.ts scan
node --import tsx scripts/precision/h152a-judge.ts synthetic --baseline <B152a> --candidate <candidate>
node --import tsx scripts/precision/replay.ts synthetic --baseline <B152a> --candidate <candidate>
npm run corpus:report -- --baseline <B152a>
node --import tsx scripts/precision/h152a-judge.ts scan --baseline <B152a> --candidate <candidate> --roots <roots.json> --out <operator-dir>
npm run check
npm run package:integrations
```

## Stop rules

- A gate that fails stops H152a: it is recorded in [precision decisions](precision-decisions.md), the
  candidate is reverted, `ENGINE_VERSION` stays 0.1.23 and #152 stays open for the owner.
- Gate 6 below 20 items: inconclusive, handled as a failure.
- No rule, threshold, query, seed or label is changed after the candidate exists. A harness defect found
  after a gate has run is fixed in a dated amendment that reports both runs; the gate row keeps the
  frozen harness's result (as in [H152-3](precision-h152.md#amendment-h152-3-2026-12-01-judge-defect-found-after-the-gates)).
- If H152a lands, #152 closes.

## Amendments

### Amendment H152a-1 (2026-12-01): fresh set, power check and gate 3 roots, before the candidate

**Status: recorded before the candidate exists and before any gate is run.** It changes no rule,
prediction, gate, threshold, query, seed or label.

**Fresh set** (`fixtures/precision/h152a-sources.json`, commit `3074153`, selected with the script frozen
in `88364ff`): 10 repositories. `"y DEBERÁ" path:specs` 4 (short: 182 code results), `"y DEBEN"
path:specs` 5, `"y DEBERÁN" path:specs` **0** (short: 26 code results, none eligible after the
exclusions), `"y deberá" filename:spec.md` 1 (short: code search ignores case, so this query mostly
returns the first query's files). Short queries are recorded, not replaced. All 10 roots were
shallow-fetched at their pinned commits into `.spec-torque/precision/roots-h94/` (git-ignored); none
failed.

**Power check** (`h152a-judge.ts power --baseline 6e6cd02`, counts only): **30** distinct newly flagged
line texts in features with a spec (per root: 8, 9, 8, 0, 0, 3, 2, 0, 0, 0). That reaches the frozen
margin of 30, so no reserve query is appended and the set is frozen as selected. Five roots contribute
no line; gate 4's size is known only after the candidate (gate 6 still requires 20 items).

**Gate 3 roots.** The 187 roots H152 reconstructed for its gate 3 (Amendment H152-2: 136 of the 137
earlier roots, UMMAYA no longer existing; the 15 H52c, 16 H52c-a and 20 H94 fresh roots) and H152's 13
fresh roots: **200 roots**, every one present at its pinned commit in the same git-ignored folder. No
other commit is substituted. The set is a reconstruction and is not guaranteed identical to the original
measurements.
