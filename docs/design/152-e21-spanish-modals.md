# Pre-registration draft H152: Spanish obligatory modals in E2.1 (#152)

Tracking: [#152](https://github.com/jayanez/spec-torque/issues/152). Method:
[precision replay](../precision-replay.md) (#39). Wave plan:
[#154](https://github.com/jayanez/spec-torque/issues/154), W4, after
[#94](https://github.com/jayanez/spec-torque/issues/94): both change the E2.1 rule.

**Status: draft, 2026-11-30. Not frozen; nothing built or measured on natural sources.** This page
is frozen only after #94 lands on `develop`, when the baseline below exists and the page has been
revalidated against it. Until then it may change without amendment. Open points for the owner are
marked **[Q-n]**. No candidate is built before the stable release (2026-12-11), and nothing merges
before 2026-12-12.

## Baseline engine

**B152 = `develop` after #94 merges. SHA: `TBD`.** "#94 merges" means whatever #94 lands: the H94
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

If a gate fails, H152 stops, is recorded in [precision decisions](../precision-decisions.md) and is
reverted; `ENGINE_VERSION` stays at B152. The owner then decides between one pre-registered retry
(a new fresh set and new labelers) and stopping. #52's block admission (W5) does not wait for a
retry: it is measured on whatever E2.1 rule is on `develop`.

## Open points for the owner

- **[Q-1]** Keep the conjunction test byte-for-byte, or accept the `ſ`/`K` difference as predicted.
- **[Q-2]** Match on NFC text (proposed).
- **[Q-3]** H94's exemption applies to the newly matched modals (proposed, for EN/ES parity).
- **[Q-4]** If not, how the H94 test reads the versioned row.
- **[Q-5]** The low-power line for Spanish in gate 4.
