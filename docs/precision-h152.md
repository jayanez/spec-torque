# Pre-registered hypothesis H152: Spanish obligatory modals in E2.1 (#152)

Tracking: [#152](https://github.com/jayanez/spec-torque/issues/152). Method:
[precision replay](precision-replay.md) (#39). Results go to
[precision decisions](precision-decisions.md). Wave plan:
[#154](https://github.com/jayanez/spec-torque/issues/154), W4, after
[#94](https://github.com/jayanez/spec-torque/issues/94): both change the E2.1 rule.

**Status: frozen on 2026-12-01 by [Amendment H152-1](#amendment-h152-1-2026-12-01-frozen-on-baseline-b152),
on baseline B152 and before the candidate. Measured on 2026-12-01: **fails gate 4, reverted**
([decision](precision-decisions.md#h152-spanish-obligatory-modals-in-e21--fails-gate-4-adjudication-reverted-owner-decides)).** The page below is the draft of 2026-11-30 (PR #157)
unchanged except for this status line, the B152 SHA and the links; where the amendment decides an
open point **[Q-n]** or corrects the draft, the amendment governs. [Amendment H152-2](#amendment-h152-2-2026-12-01-gate-3-roots-reconstructed)
records how the gate 3 roots were reconstructed, before gate 3 was run.

## Baseline engine

**B152 = `develop` after #94 merges. SHA: `7c225bd22f2ae43d81d278657222126475e3ebf9`** (engine 0.1.23; set by Amendment H152-1). "#94 merges" means whatever #94 lands: the H94
candidate if it holds its gates, or only its record if it stops and is reverted. The candidate takes
the next patch version after B152. If another engine change is ordered between #94 and #152, B152 is
`develop` after that change too.

Revalidation on B152, before the candidate exists:
1. The E2.1 line rule and status predicate are read as merged. Every rule below is restated against
   them; if #94 changed their shape beyond the H94 exemption, H152 is re-derived, not amended.
2. The scan in [prediction 1](#predictions) is re-run and its result recorded.
3. The H94 twins and `tests/precision-h94.test.ts` are read as merged, and the
   [versioned expectation](#versioned-expectation-for-the-h94-control-unmatched-modal-es) is fixed
   for the H94 outcome that actually landed.
4. An amendment H152-1 records the B152 SHA, the fresh sources, the judge commit and the packet
   seed, all before the candidate.

**Message codes.** After #98 part 98b, E2.1 findings carry `E2.1.compound-obligation`. H152 adds
findings with that code, its English message, its suggestion and its Spanish entry. It adds no code
and no catalog entry.

## The gap

Engine 0.1.21 (`src/core/analyze.ts`) tests E2.1 in two places, with the same modal list and an
ASCII `\b`:
- the line finding (line 280): `/\b(?:and|y)\b.+\b(?:MUST|SHALL|DEBE)\b/i`;
- the status predicate (line 198): the same pattern, or `/;.+\b(?:MUST|SHALL|DEBE)\b/i`.

`DEBEN`, `DEBERÁ` and `DEBERÁN` never match: `DEBE` is followed by a letter, and an ASCII `\b`
cannot close after `Á` (a non-word character to ASCII). So a Spanish line with a plural or future
subject never gets E2.1, even with two obligations (#152):

```md
- REQ-001: Los servicios DEBEN validar el token y DEBEN registrar cada fallo.
- REQ-002: El servicio DEBERÁ validar el token y DEBERÁ registrar cada fallo.
```

The engine's own normative set (`modal`, line 9) already uses Unicode boundaries and includes these
forms, so these lines are admitted as requirements; only E2.1 misses them. The English twin
(`The services MUST … and MUST …`) is flagged. This is an EN/ES parity gap (CONSTITUTION.md §9).

## Policy

One change, in both places where E2.1 matches a modal, nothing else:
1. **Modal set.** `MUST`, `SHALL`, `DEBE` become `MUST`, `SHALL`, `DEBERÁN`, `DEBERÁ`, `DEBEN`,
   `DEBE`, in any case (owner recommendation in #152: only the obligatory Spanish forms).
2. **Boundaries.** The modal is matched with the boundaries of the engine's `modal` regex,
   `(?<![\p{L}\p{N}\p{M}_])` before and `(?![\p{L}\p{N}\p{M}_])` after, with the `u` flag.
   Longer alternatives come first, as in `modal`.
3. **Conjunction unchanged.** The `and`/`y` part keeps its 0.1.21 meaning. **[Q-1]** If the
   candidate puts the whole pattern under `iu`, JavaScript's case-insensitive Unicode `\b` also
   treats `ſ` (U+017F) and `K` (U+212A) as word characters; the candidate either keeps the conjunction
   test under the old flags or lists that difference as a prediction.
4. **Normalization.** **[Q-2]** The test runs on the NFC form of the text, as `hasNormativeModal`
   does, so a decomposed `DEBERA` + U+0301 matches like `DEBERÁ`. Proposed: yes, because E1.4
   already admits the decomposed form. Evidence keeps the original text.
5. **Markers.** As today, `[NEEDS CLARIFICATION: …]` markers are removed before the line test.

If H94 landed, its exemption applies unchanged to every line the widened rule flags **[Q-3]**: its
rule 2 already counts `DEBEN`, `DEBERÁ` and `DEBERÁN` as modals, and its rules 4–6 already read
Spanish noun lists. So `Las credenciales, los tokens y los secretos NO DEBEN entrar …` stays without
a finding (one obligation, H94 Q1), while `El cliente y el servidor DEBEN validar el token.` gets one
(coordinated parties, H94 Q2).

**Out of scope, recorded as limits.**
- `SHOULD`, `MAY`, `DEBERÍA`, `DEBERÍAN`, `PUEDE`, `PUEDEN`: adding them is a separate hypothesis.
- **The Spanish `e`** (the form of `y` before *i*/*hi*) is not a conjunction for E2.1.
  `El servicio DEBE cifrar los datos e inmediatamente DEBE registrar el acceso.` keeps no finding,
  while its English twin with `and` gets one.
- Other conjugations (`DEBERÍAS`, `DEBÉIS`, the subjunctive `DEBA`) and `HA DE`/`TIENE QUE`.

## Derivation

From the H94 derivation (traced at `ea001ef`), to be re-checked on B152:
- **Line finding.** Runs on every admitted requirement line in spec, plan and tasks documents, not
  on checklist or quickstart lines (H7a, H6a).
- **Status.** Counts spec requirement lines only: `unknown` with none, `supported` when every one
  passes, `partial` when some do, `missing` when none does. The status predicate keeps a `;` cue the
  line finding does not have, so a `;` line can change the status without a finding.
- **Scores.** E2 is the mean credit of E2.1–E2.5 and is monotone in each status, so the E2 score and
  the total can only fall. `reachable` does not change.
- **No other consumer** reads E2.1 findings or status (clarifier, decisions, traceability, admission,
  other practices). The corpus report scores E1.2, E1.4, I1.2 duplicates and I2.3 resolution only.
- **Admission does not change**: `hasNormativeModal` already matches these forms.

A *newly failing line* is a line B152 passes for E2.1 and the candidate fails: newly flagged by the
line rule (and not H94-exempt), or newly matched by the `;` cue of the status predicate.

## Predictions

1. **Historical and earlier controls.** The 716 historical predictions do not change. The minimal
   pairs and every earlier twin suite and test do not change, except the H94 control
   `unmatched-modal-es`, which is handled by a
   [versioned expectation](#versioned-expectation-for-the-h94-control-unmatched-modal-es). Checked
   before writing this page on `develop` at `1546266` (before #94), with a scratch scan of the same
   shape as H94's `e21-policy.ts scan`: 267 files in `fixtures/`, `tests/` and `integrations/`,
   **0** lines newly flagged and **0** no longer flagged. The H94 twin file is not on `develop` yet;
   on its branch the only newly matched twin line is `unmatched-modal-es`. The scan is committed
   with the twins and re-run on B152.
2. A feature none of whose active documents has a newly failing line is identical in both engines.
3. Otherwise:
   - **Findings.** Only E2.1 findings are added, each on a newly flagged line. None is removed, and
     every other finding is identical (code, message, suggestion, severity, evidence).
   - **E2.1 status** moves only `supported` → `partial`, `supported` → `missing` or `partial` →
     `missing`, and only when a newly failing line is a spec requirement line. `unknown` stays.
   - **E2.1 evidence and reason** change only together with that line leaving the passing hits.
   - **Scores.** Only the E2 dimension score and the total change, and they only fall.
   - Nothing else changes: other practices, decisions, traceability, artifact sets, `reachable`,
     and the name, schema and rubric versions.
4. **Pilot** (development data, counts only): nothing outside prediction 3. Added findings are
   counted.

## Twins

`fixtures/precision/h152-pairs.json`, in the `verification.ts` layout used by H94: each case pins the
E2.1 status and the complete list of findings. Every pair is an English and a Spanish case of the
same construct, and **under H152 each Spanish case has the same E2.1 outcome as its English twin**,
except the `e` limit. B152 meets every English case and fails exactly the Spanish targets.

| Pair | EN | ES | B152 (ES) | H152 (EN and ES) |
|---|---|---|---|---|
| `plural` | `The services MUST validate the token and MUST log each failure.` | `Los servicios DEBEN validar el token y DEBEN registrar cada fallo.` | no finding, `supported` | finding, `missing` |
| `future` | `The service SHALL validate the token and SHALL log each failure.` | `El servicio DEBERÁ validar el token y DEBERÁ registrar cada fallo.` | as above | as above |
| `future-plural` | `The services SHALL validate … and SHALL log …` | `Los servicios DEBERÁN validar … y DEBERÁN registrar …` | as above | as above |
| `lowercase` | `… must validate … and must log …` | `… deben validar … y deben registrar …` | as above | as above |
| `mixed-status` | the `plural` line next to an atomic requirement | the same in Spanish | `supported` | finding, `partial` |
| `plan-line` | the `plural` line in `plan.md` | the same in Spanish | no finding | finding; status unchanged |
| `semicolon` | `The services MUST validate the token; MUST log each failure.` | `Los servicios DEBEN validar el token; DEBEN registrar cada fallo.` | `supported` | no finding, `missing` (status cue only) |
| `coordinated-parties` | `The client and the server MUST validate the token.` | `El cliente y el servidor DEBEN validar el token.` | no finding | finding (H94 rule 6 keeps it) |
| `single` (control) | `The services MUST validate the token.` | `Los servicios DEBEN validar el token.` | no finding | no finding |
| `object-list` (control) | `The services MUST validate the token and the certificate.` | `Los servicios DEBEN validar el token y el certificado.` | no finding | no finding |
| `out-of-scope-modal` (control) | `The services SHOULD validate … and SHOULD log …` | `Los servicios DEBERÍAN validar … y DEBERÍAN registrar …` | no finding | no finding |
| `word-boundary` (control) | `- REQ-030: Rights and MUSTER points are listed in the runbook.` | `- REQ-030: Los derechos y DEBERES del usuario se publican en la ayuda.` | no finding | no finding |
| `e-limit` (limit) | `The service MUST encrypt the data and immediately MUST log the access.` | `El servicio DEBE cifrar los datos e inmediatamente DEBE registrar el acceso.` | no finding | EN finding, ES **no** finding |
| `nfd` (target, if Q-2 is yes) | the `future` line | the `future` line with `A` + U+0301 | no finding | as `future` |

Rows that depend on H94 (`coordinated-parties`, and the versioned row below) are written for the H94
outcome that landed; if H94 stopped, `coordinated-parties` is a plain target and the H94 rules are
not cited. Every case uses a `- REQ-0nn:` prefix unless the row shows one.

### Versioned expectation for the H94 control `unmatched-modal-es`

H94's control `unmatched-modal-es` (`fixtures/precision/h94-pairs.json`, on the H94 branch) pins
today's behavior: `- REQ-021: Las credenciales, los tokens y los secretos NO DEBEN entrar en ninguna
imagen.` gets no E2.1 finding because `DEBEN` is not matched. H152 changes **why**, and possibly
**what**. H94's file, page and record are **not edited**. Instead `h152-pairs.json` adds one row:

| Field | Value |
|---|---|
| `id` | `h94-unmatched-modal-es@h152` |
| `supersedes` | `{ "fixture": "fixtures/precision/h94-pairs.json", "id": "unmatched-modal-es", "from": "<H152 candidate engine version>" }` |
| text | identical to the H94 row |
| expected, if H94 landed | no finding, E2.1 `supported`: the line is now matched, and H94 exempts it (one modal, one predicate, a noun list `Las credenciales, los tokens y los secretos`, with `NO` before the modal) |
| expected, if H94 stopped | one E2.1 finding, E2.1 `missing` |
| note | from the H152 version on, this row replaces the H94 row; the H94 row stays the expectation for every earlier engine |

The English twin `unmatched-modal-en` (`SHOULD`) is untouched: `SHOULD` stays outside E2.1.

If H94 landed, the outcome of the H94 row does not change, so `tests/precision-h94.test.ts` keeps
passing; only the row's note ("not matched") stops being true for H152 and later, which the versioned
row records. If H94 stopped, its test file is not on `develop` and the versioned row only documents
the flip. **[Q-4]** If the owner prefers the H94 exemption **not** to reach the new modals (Q-3
"no"), the H94 row's outcome flips, and the H94 test needs to read `supersedes` rows (an engine-
session change to the test harness, not to H94's record); that is pre-registered in amendment H152-1
before the candidate.

## Gates (all must hold to proceed)

1. **Twins.** The H152 twins are met by the candidate. B152 meets every English case and every
   control, and fails exactly the Spanish targets, each by one E2.1 finding or by the status alone
   (`semicolon`). Every earlier suite and test is unchanged, except the H94 row superseded above.
   The minimal pairs change 0 rows.
2. **History.** The 716 historical predictions are unchanged
   (`npm run corpus:report -- --baseline <B152>`).
3. **Earlier roots.** On the 137 earlier roots, the 15 H52c and 16 H52c-a fresh roots, and the H94
   fresh roots, a judge frozen before the candidate finds 0 items outside predictions 2 and 3, per
   feature. A feature over the 500-document limit is listed, not dropped.
4. **Fresh set and adjudication.** The same holds on a new fresh public set. The added E2.1 findings
   (all, or 100 drawn with a seed recorded in H152-1, deduplicated by line text) are labeled blind
   by two new agent sessions that read every item in full, with H94's proposition and the owner's
   Q1 rule. **Threshold:** an added finding passes only when both labelers label it `positive` (the
   line states independent obligations). At most 2 may fail, or at most 5% above 40 items.
5. **Evidence.** Every added finding and changed evidence item cites a line the judge found newly
   failing, at its path and line.
6. **Spanish power.** The number of fresh Spanish lines is reported. If gate 4 has fewer than 20
   added findings, the result is reported as low-power **[Q-5]**.

## Fresh sources

Selected after #94 lands and before the candidate, without reading file content, with the H94
procedure (REST code search, in search order, up to 4 repositories per query; public, non-fork, not
archived, MIT or Apache-2.0; every earlier source repository and owner and the pilot owner excluded;
one repository per owner; pinned to the default-branch head SHA; committed in
`fixtures/precision/h152-sources.json`):
- `"y DEBEN" filename:spec.md`
- `"y DEBERÁ" filename:spec.md`
- `"y DEBERÁN" filename:spec.md`
- `"y deben" path:specs`

A query with fewer than 4 eligible repositories is recorded as short and not replaced. Code search
may fold or drop the accent; that is recorded, not worked around.

## Replay

```sh
npx tsx --test tests/precision-h152.test.ts
SPECTORQUE_H152_TESTS=1 npx tsx --test tests/precision-h152.test.ts
node --import tsx scripts/precision/verification.ts synthetic --baseline <B152> --candidate HEAD --fixture fixtures/precision/h152-pairs.json
node --import tsx scripts/precision/replay.ts synthetic --baseline <B152> --candidate HEAD
npm run corpus:report -- --baseline <B152>
node --import tsx scripts/precision/verification.ts scan --baseline <B152> --candidate HEAD --roots <roots.json> --out <operator-dir>
```

The file names follow H94's; the judge, the test and the policy script are written in amendment
H152-1, before the candidate. The candidate is committed before the replay (it reads committed
engine sources with `git archive`).

## Labelers

Two new sessions that did not write the rule and have not seen the twins, the predictions or engine
output. `gpt-6-luna` at effort `high` (selected by the #65 screening) counts as a second-family
labeler only if calibration run 3 of #65 passes; otherwise both labelers are of one model family,
and that limit is declared in the result.

## Stop rule

If a gate fails, H152 stops, is recorded in [precision decisions](precision-decisions.md) and is
reverted; `ENGINE_VERSION` stays at B152. The owner then decides between one pre-registered retry
(a new fresh set and new labelers) and stopping. #52's block admission (W5) does not wait for a
retry: it is measured on whatever E2.1 rule is on `develop`.

## Open points for the owner

- **[Q-1]** Keep the conjunction test byte-for-byte, or accept the `ſ`/`K` difference as predicted.
- **[Q-2]** Match on NFC text (proposed).
- **[Q-3]** H94's exemption applies to the newly matched modals (proposed, for EN/ES parity).
- **[Q-4]** If not, how the H94 test reads the versioned row.
- **[Q-5]** The low-power line for Spanish in gate 4.

## Amendment H152-1 (2026-12-01): frozen on baseline B152

**Status: recorded on 2026-12-01, before the candidate exists.** It fixes the baseline, decides the
open points, records the revalidation and freezes the fresh sources, the reference policy, the
judge, the packet option, the labelers and the seed. Where it differs from the draft above, it
governs; nothing below is changed after the candidate is built.

| Field | Value |
|---|---|
| B152 | `7c225bd22f2ae43d81d278657222126475e3ebf9` (`origin/develop`, merge of #168, 2026-12-01) |
| `ENGINE_VERSION` at B152 | 0.1.23 |
| Candidate `ENGINE_VERSION` | 0.1.24 |
| Twins | `fixtures/precision/h152-pairs.json`, 29 cases (14 EN/ES pairs and one versioned row) |
| Reference policy | `scripts/precision/h152-policy.ts` (B152 and H152 line rule and status predicate; `scan`) |
| Judge | `scripts/precision/h152-judge.ts` |
| Twin test | `tests/precision-h152.test.ts` |
| Fresh sources | `fixtures/precision/h152-sources.json`, 13 repositories |
| Packet option | `subject-packet.ts --practice E2.1 --direction added --sample 100 --seed 42152 --proposition <H152 proposition> --guide docs/precision-h152.md#labeling-guide` |
| Labelers | two new Sonnet agent sessions, one packet each, no other model call |

**What B152 holds.** H94 (#94) was measured and **stopped without a candidate** on `develop`: it
failed gate 4, its candidate was reverted and the owner closed #94 (PR #168,
[decision](precision-decisions.md#h94-coordinated-subjects-are-one-e21-obligation--fails-gate-4-adjudication-reverted-and-stopped-owner-decision)).
B152 is therefore the E2.1 rule of engine 0.1.23 with no H94 exemption. H94's twins, judge, policy
and test stay on `develop` and are not edited.

**Timing.** The draft says no candidate is built before the stable release (2026-12-11). As recorded
in Amendment H94-2 of [docs/precision-h94.md](precision-h94.md), the tracker #154 cut the stable
release and the pilot from `release/v0.3.2` and reopened `develop` for 0.4.0 engine work; #152 is
next in the serial precision lane. The candidate is built on `develop` now; it is not part of 0.3.2.
The maintainer authorized the model calls fixed here (the two labelers of gate 4) and no others.

### Revalidation on B152

1. **Rule as merged: holds, not re-derived.** The line finding is
   `add('E2.1.compound-obligation', …)` when `conjoinedObligation` holds on the text without
   `[NEEDS CLARIFICATION: …]` markers; the status is `ratio(l => !compoundObligation(l.text))` on spec
   requirement lines, on the text as it is. Both are the linear matchers of `src/core/linear-match.ts`
   (#163, #164), which return exactly the 0.1.21 regexes (`tests/linear-match.test.ts`). The draft's
   line numbers (280, 198) refer to 0.1.21; the rules are unchanged in what they match. Admission
   (`hasNormativeModal`, NFC, Unicode boundaries) already admits `DEBEN`, `DEBERÁ` and `DEBERÁN`.
2. **Prediction 1 scan: holds.** `node --import tsx scripts/precision/h152-policy.ts scan` reads the
   279 tracked files of `fixtures/`, `tests/` and `integrations/` (the git-ignored generated runtimes
   are not read) and reports 2 lines on which B152 and H152 differ, both newly failing:
   - the H94 control `unmatched-modal-es` (`fixtures/precision/h94-pairs.json`), handled by the
     versioned row below;
   - `fixtures/golden/98b.json`: a plan template line
     `[NEEDS CLARIFICATION: ¿Qué dependencias y supuestos deben cumplirse?]`. The scan trims the
     leading `[` (JSON quoting), so it reads the line without its marker. In the engine the whole
     line is a marker: it is removed before the line rule, E2.1 skips marker lines, and the line is in
     a plan (the status counts spec lines only). No change is predicted; gate 1 confirms it.
3. **H94 twins and test, as merged.** `tests/precision-h94.test.ts` pins B152 on the H94 twins
   (always-on) and skips the H94 expectations. Its always-on test pins `unmatched-modal-es` to E2.1
   `supported` with no finding, which H152 changes. See the versioned row.
4. **Twins on B152.** `tests/precision-h152.test.ts` passes on B152 (4 tests, the H152 expectations
   skipped). With `SPECTORQUE_H152_TESTS=1` exactly 10 cases are unmet: the 9 Spanish targets and the
   versioned row. `verification.ts synthetic --fixture fixtures/precision/h152-pairs.json` with B152 as
   both arms meets 19 of 29, the unmet IDs being the same 10.

### Versioned expectation for `unmatched-modal-es`, written against the current E2.1

H94 stopped without a candidate, so the versioned row is written against the current E2.1 (B152),
not against an H94 candidate. It is a **new row** in `fixtures/precision/h152-pairs.json`; the H94
rows, page and record are not edited.

| Field | Value |
|---|---|
| `id` | `h94-unmatched-modal-es@h152` |
| `supersedes` | `{ "fixture": "fixtures/precision/h94-pairs.json", "id": "unmatched-modal-es", "from": "0.1.24" }` |
| text | identical to the H94 row: `- REQ-021: Las credenciales, los tokens y los secretos NO DEBEN entrar en ninguna imagen.` |
| expected | one E2.1 finding on line 5, E2.1 `missing` (the line is matched and no H94 exemption exists) |
| note | from engine 0.1.24 on, this row replaces the H94 row; the H94 row stays the expectation for every earlier engine |

Because H94's test file is on `develop`, it reads `supersedes` rows (the draft's [Q-4] path): from the
row's engine version on, the superseding expectation replaces the H94 row in the always-on and the
flagged test, and the superseded row is left out of the H94 reference-policy test, whose `flagged`
describes the 0.1.21 rule. On B152 (0.1.23) nothing is replaced, and the H94 test passes unchanged.
`verification.ts` accepts the optional `supersedes` field. This is a change to the test harness made
before the candidate, not to H94's record.

### Open points decided

- **[Q-1] Conjunction: byte-for-byte.** The `and`/`y` test and the `;` cue keep their B152 regexes and
  flags (`/\b(?:and|y)\b/i`, no `u`). Only the modal search uses the Unicode pattern.
- **[Q-2] Decomposed forms: yes, without normalizing the line.** The modal pattern accepts `A` +
  U+0301 wherever it accepts `Á` (`DEBER(?:Á|Á)N?`). The line is not normalized, so the
  conjunction test is unchanged (Q-1); evidence keeps the original text. Twin `nfd`.
- **[Q-3], [Q-4]: moot.** H94 stopped, so no exemption exists. `coordinated-parties` is a plain
  target; the versioned row is handled as above.
- **[Q-5] Low power: reported, the gate is unchanged.** If gate 4 has fewer than 20 added findings,
  the result is reported as low-power.
- **Gate 4 as drafted (owner, 2026-12-01).** Asked before freezing whether the fresh queries, which
  mostly surface coordinated subjects that the owner's H94 Q1 rule labels as one obligation, should
  change gate 4, the owner chose to keep it as drafted.

### The exact rule

The modal pattern is the engine's `modal` boundaries with the H152 set:
`(?<![\p{L}\p{N}\p{M}_])(?:MUST|SHALL|DEBER(?:Á|Á)N|DEBER(?:Á|Á)|DEBEN|DEBE)(?![\p{L}\p{N}\p{M}_])`,
flags `iu`. The line rule holds when an `and`/`y` match (B152 regex) ends at least one character
before a modal match on the same line (no `\n`, `\r`, U+2028 or U+2029 between them); the status
predicate also accepts a `;` in that place. `h152-policy.ts` states both directly, without the
engine's code.

**Consequences on the existing modals, added to the predictions before the candidate.** The Unicode
boundaries and `iu` change two edge cases of `MUST`, `SHALL` and `DEBE`:
- a modal touching a non-ASCII letter, digit or mark (`éMUST`, `MUSTé`, `MUST` + U+0301) was matched
  by the ASCII `\b` and is no longer matched (a *newly passing* line);
- `ſ` (U+017F) case-folds to `s` under `iu`, so `MUſT` and `ſHALL` are now matched (newly failing
  lines, as in admission). `K` (U+212A) is in no modal.
Prediction 3 already states that no finding is removed and that E2.1 only falls; a newly passing line
that changes an assessment is therefore outside the predictions, and the judge reports it as a
violation. The scan above finds none of either kind.

### Corrections to the draft found at revalidation

- **`word-boundary` control.** The draft's lines (`Rights and MUSTER points are listed …`,
  `Los derechos y DEBERES del usuario …`) carry no normative modal, so they are not requirement lines
  and the control would test nothing. They are replaced by
  `- REQ-014: The service MUST list the rights and MUSTER points in the runbook.` and
  `- REQ-014: El servicio DEBE publicar los derechos y DEBERES del usuario.`: admitted, a conjunction
  before a word that starts with a modal, no finding in either engine.
- **Twin layout.** `construct` is `target`, `control`, `limit` or `versioned`; IDs end in `-en`/`-es`;
  every case pins the E2.1 status and the complete findings. `nfd-en` repeats `future-en`.
- **Scan size.** The draft gave 267 files at `1546266`; on B152 the tracked count is 279.

### Fresh sources

Selected on 2026-12-01 from repository metadata only (no file content was read), with the four
pre-registered queries, in search order, up to 4 repositories per query, one repository per owner
across the set: `"y DEBEN" filename:spec.md` 4, `"y DEBERÁ" filename:spec.md` 4,
`"y DEBERÁN" filename:spec.md` **1 (short: 26 code results, 1 eligible; not replaced)**,
`"y deben" path:specs` 4. 13 repositories, pinned to their default-branch heads. Code search may fold
the accent (`DEBERÁ` and `DEBERA`); that is recorded, not worked around. The pilot repository is not
public, so it cannot be returned; the maintainer's own repositories are excluded.

### Gates 3 and 4, made concrete

- **Gate 3 roots.** The 137 earlier roots, the 15 H52c and 16 H52c-a fresh roots and the 20 H94 fresh
  roots (`fixtures/precision/h94-sources.json`), reconstructed as recorded in Amendment H152-2, judged
  with `h152-judge.ts scan --baseline <B152> --candidate <candidate>`.
- **Gate 4.** The 13 fresh roots, judged the same way (0 violations, features over the limit listed).
  The packet is built from the `h152-judge.ts scan` detail (every feature with a spec, OpenSpec
  included) with `--direction added`: every added E2.1 finding, deduplicated by line text, or 100 drawn
  with seed 42152 when there are more, four lines of context on each side. `key.json` is never shown to
  the labelers.
- **Gate 6.** "Fresh Spanish lines" is the number of distinct added lines in the packet population
  and the number of newly flagged lines the judge counts (`flaggedLines`).

### Labeling guide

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

**Labelers.** Two new, independent Sonnet agent sessions. Each reads every item in full and quotes
each target line. They do not see engine output, the key, this page's predictions, implementation
diffs or each other's labels. No other model call is made for H152.

**Threshold** (as drafted). An added finding passes only when both labelers label it `positive`. A
`negative`, any disagreement or an `unknown` fails it. At most 2 may fail, or at most 5% when there
are more than 40 items.

## Amendment H152-2 (2026-12-01): gate 3 roots reconstructed

**Status: recorded before the candidate exists and before gate 3 is run or any of its output is
read.** It does not change the policy, the predictions, the gates or the judge.

**Why.** Gate 3 names the 137 earlier roots, the 15 H52c and 16 H52c-a fresh roots, and the H94 fresh
roots. No roots file for them is committed, so they are reconstructed from the committed sources
files exactly as [Amendment H94-3](precision-h94.md#amendment-h94-3-2026-12-01-gate-3-roots-reconstructed)
did. **The set is a reconstruction and is not guaranteed identical to the original measurements.**

**How.** Each root is the repository and commit pinned in a `fixtures/precision/*-sources.json` file,
shallow-fetched (`git fetch --depth 1 <repository> <commit>`) into the git-ignored folder
`.spec-torque/precision/roots-h94/` with H94-3's script, which first checks whether the pinned commit
is already present (the 167 roots H94-3 fetched were found at their pinned commits and not fetched
again). A root that cannot be fetched at its pinned commit is excluded and listed; no other commit is
substituted. The 13 H152 fresh roots of gate 4 were fetched the same way.

| Group | Sources files | Roots | Fetched |
|---|---|---|---|
| 137 earlier roots | as in H94-3 (`h3a` … `h92a`) | 137 | 136 |
| H52c fresh roots | `h52c` | 15 | 15 |
| H52c-a fresh roots | `h52ca` | 16 | 16 |
| H94 fresh roots | `h94` | 20 | 20 |
| H152 fresh roots (gate 4) | `h152` | 13 | 13 |

**Not fetched.** `github.com/umyunsang/UMMAYA` at `72ed9b5bbcc4fbfb018e55559cfa20fbd2c1903e`
(`h8-sources.json`): the repository no longer exists (GitHub answers "repository not found"), as in
H94-3. It is excluded.

**Run.** `h152-judge.ts scan --baseline 7c225bd22f2ae43d81d278657222126475e3ebf9 --candidate <candidate>`
over the 187 gate 3 roots, and separately over the 13 fresh roots for gate 4.

## Amendment H152-3 (2026-12-01): judge defect found after the gates

**Status: recorded after gates 1–6 were run and gate 4 had failed.** It changes no policy, prediction,
gate, threshold or label, and no gate result: the gate results are the frozen judge's (`bb77e00`).

The branch review found that the frozen judge (`h152-judge.ts`) did not enforce part of
prediction 3 that its own comment states: once E2.1 evidence lost a line, the lines it gained were
not checked. The fix only adds violations: at most as many lines may be gained as lost, each an
existing spec line that is not newly failing, and kept lines must be unchanged. In the same pass the
synthetic mode refuses engines that classify the twins differently (the scan mode already did), the
added-finding count in the report became a multiset, and `h152-policy.ts scan` reads from the
repository root and fails unless it finds exactly the two lines recorded in H152-1.

Both runs, baseline B152 against the candidate `55b6dc7`:

| Run | Frozen judge (`bb77e00`) | Hardened judge |
|---|---|---|
| Twins | 10 changed, 9 findings added, 0 violations | 10 changed, 9 findings added, 0 violations |
| Fresh roots (gate 4) | 1372 features, 169 findings added, 0 violations, 1 over the limit | 1372 features, 169 findings added, 0 violations, 1 over the limit |
| Gate 3 roots | 9526 features, 377 findings added, 0 violations, 1 over the limit | 9526 features, 377 findings added, 0 violations, 1 over the limit |
