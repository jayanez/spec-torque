# Pre-registered hypothesis H94: coordinated subjects in E2.1 (#94)

Tracking: [#94](https://github.com/jayanez/spec-torque/issues/94). Method:
[precision replay](precision-replay.md) (#39). Results will go to
[precision decisions](precision-decisions.md).

**Status: pre-registered on 2026-11-29; revalidation scheduled by [Amendment H94-1](#amendment-h94-1-2026-11-30-revalidation-on-baseline-b94) (2026-11-30) and executed on baseline B94 by [Amendment H94-2](#amendment-h94-2-2026-12-01-baseline-b94-fixed-and-revalidated) (2026-12-01), before the candidate. Measured on 2026-12-01: **fails gate 4, reverted and stopped by the owner** ([decision](precision-decisions.md#h94-coordinated-subjects-are-one-e21-obligation--fails-gate-4-adjudication-reverted-and-stopped-owner-decision)).** The
owner answered the adjudication question and the other open questions the same day (see
[owner decisions](#owner-decisions-2026-11-29)). The candidate is not built until two more things
have happened: the stable release (2026-12-11) is out, and this page is revalidated on the baseline
below.
This page lives in its own file because #63 is pre-registered at the same time. When the
hypothesis is measured, this section moves into [precision replay](precision-replay.md) unchanged,
and its outcome goes into [precision decisions](precision-decisions.md).

## Baseline engine

The comparator is **`develop` after #98 part 98b (message codes) is merged**. The design is
`docs/design/98b-message-codes.md` on branch `claude/design-98b-message-codes-d97b52`. Under its
Q1 proposal, 98b keeps `ENGINE_VERSION` at 0.1.21 and changes `schemaVersion` to `'1.1'`. If
another change that touches the engine is ordered before #94 (#130 is next in the queue), the
comparator is `develop` after that change too. The SHA is recorded in Amendment H94-1. The
candidate takes the next patch version: 0.1.22 if the baseline is still 0.1.21.

This page was written against engine 0.1.21 at `ea001ef` (before 98b). After the rebase onto the
baseline, and before the candidate exists, it is revalidated:
1. `npx tsx --test tests/precision-h94.test.ts` still passes. The baseline meets every
   counterexample and control, and fails each target by exactly one E2.1 finding.
2. `node --import tsx scripts/precision/e21-policy.ts scan` still reports 0 lines (prediction 1).
3. The E2.1 line rule and the status predicate are byte-identical to 0.1.21. 98b changes no rule;
   if anything did change, H94 is re-derived from scratch rather than amended.
4. Amendment H94-1 records the comparator SHA, the fresh sources, the judge commit and the packet
   option (see the [labeling guide](#labeling-guide)), all before the candidate.

**Message codes.** After 98b every finding carries a code. H94 only narrows when the existing
`E2.1.compound-obligation` fires. It keeps that code, its English message
(`This statement may contain independent obligations.`), its suggestion and its Spanish entry. It
adds no code and no catalog entry. A candidate that needs a different diagnosis is not H94: it needs
a new code with EN and ES entries (98b design, "Order with #94 and #63") and a new pre-registration.

## Adjudication question (owner, before anything else)

> **Q1. Is a coordinated subject with one modal verb and one predicate a single obligation?**
> Example: `Credentials, tokens and secrets MUST NOT enter any image or exported config.`

**Owner decision (2026-11-29): yes.** It is one obligation, so H94 runs as written.

- **If yes:** H94 runs as written. The answer goes into the labeling guide (below), so labelers
  judge the lines the policy exempts against that answer, not against a fresh reading of the
  practice.
- **If no:** each listed item is its own obligation, so the 0.1.21 finding is right. H94 is not
  run and nothing is built. #94 is closed with this reason. A wording change that tells writers they
  do not have to use the singular form would be a separate change to the message code.

The engine's own framing points both ways. The E2.1 fix text says to split independent obligations
"while keeping conditions of the same obligation together". The labeling proposition for E2.1
(`scripts/precision/verification-packet.ts`) asks whether the obligations "could fail separately",
and one listed item can fail while the others hold. That is why the owner decides this before
labels are drawn.

## Development data

- The #8 pilot probe in #94, engine 0.1.9 at `4a05951`: the plural form is flagged and the singular
  `A credential, token or secret …` is not. The repository holds no instance, because the plural
  form was rejected during the refinement. It is a probe, not a measured count.
- Probes on 0.1.21 at `ea001ef` made while writing this page, which became the twins below. Two of
  them are worth stating here:
  - **Spanish plural.** The E2.1 rule matches `MUST`, `SHALL` and `DEBE` only, through an ASCII
    `\b`. `DEBEN`, `DEBERÁ` and `DEBERÁN` never match, so the natural Spanish plural
    (`Las credenciales, los tokens y los secretos NO DEBEN …`) is never flagged by 0.1.21, and
    neither is a Spanish plural line with two obligations. Spanish targets therefore use the
    distributive `cada …`, which agrees with the singular `DEBE`. Closing this recall gap would add
    findings, so it is outside H94
    ([#152](https://github.com/jayanez/spec-torque/issues/152)).
  - **Actions after one modal.** `The service MUST validate, store and forward the order.` is not
    flagged by 0.1.21, because no `and` comes before the modal.
- Nothing from the 137 earlier roots, the 15 H52c fresh roots, the 16 H52c-a fresh roots or the
  pilot repository was read for this page.

## Policy

One change to E2.1, nothing else. A line that 0.1.21 flags (`and` or `y` before `MUST`, `SHALL` or
`DEBE`, in any case, on the text with `[NEEDS CLARIFICATION: …]` markers removed) is no longer
reported, and counts as atomic for the E2.1 status, when all seven rules hold. The rules read that
same text without markers.
1. **No semicolon.** The line has no `;`.
2. **One modal.** The line has exactly one token from the engine's normative modal set (`MUST`,
   `SHALL`, `SHOULD`, `MAY`, `DEBE`, `DEBEN`, `DEBERÁ`, `DEBERÁN`, `DEBERÍA`, `DEBERÍAN`, `PUEDE`,
   `PUEDEN`), counted over every occurrence and in any case. `MUST NOT` and `NO DEBE` count once.
3. **One predicate.** No `and` or `y` word follows the modal. `or`, `o`, `ni` and commas may follow,
   because an alternative or a list of objects is still one predicate
   (`MUST NOT enter any image or exported config`).
4. **The subject is the whole statement before the modal, and it is a noun list.** The statement
   starts after any blockquote markers, a list marker, a checkbox, an opening `**` or `__`, and an
   optional `FR`/`NFR`/`REQ`/`R` ID with an optional closing `**` or `__` and one optional `:`, `.`,
   em dash, en dash or hyphen on either side of it (`**REQ-001:**`, `**FR-001**:`, `REQ-001 —`).
   A Spanish `no` or `nunca` right before the modal belongs to the
   modal. What remains must be two or more items joined by `,`, `and`, `or`, `y`, `o`, `e` or `u`
   (a comma may precede the conjunction). Each item has an optional determiner (closed list: `the a an
   any all every each no our its their el la los las un una unos unas cada todo toda todos todas
   cualquier ningún ninguna su sus`) and then one to three words. A word is a letter or digit
   followed by letters, digits, marks, apostrophes or hyphens, or a backtick code span without
   spaces. A two-item subject must not contain a comma: in `A, and B` the comma signals two
   clauses, not a list.
5. **No clause word.** No word of an item is a connective, pronoun, auxiliary or clause opener
   (closed list: `and or nor y o e u ni when if while after before unless once until then where
   which that who whose given it they them we you he she this these those there here is are was were
   has have be been esto eso ello él ella ellos ellas nosotros se cuando si mientras después antes
   salvo hasta entonces donde que quien cuyo cuya dado es son está están fue ha han`). Scenario
   keywords (`THEN`, `ENTONCES`, `AND`, `Y`) are therefore never part of a list.
6. **No responsible party.** No word of an item is an actor or component noun (closed list,
   singular and plural, in any case: EN `user visitor actor customer client server service system
   application backend frontend worker gateway module component operator administrator admin
   developer maintainer reviewer owner engineer author contributor approver auditor analyst team`;
   ES `usuario/a visitante actor cliente servidor servicio sistema aplicación módulo componente
   operador/a administrador/a desarrollador/a mantenedor/a revisor/a propietario/a dueño/a
   ingeniero/a autor/a colaborador/a aprobador/a auditor/a analista equipo`). Parties that act each
   carry their own obligation, and each can be assigned and verified on its own. This is the
   "mixed subjects" case.
7. **Not a continuation.** The line is not a hard-wrapped continuation (the engine's H5a
   `continuation` flag). The subject of a continuation starts on an earlier line.

Every rule only keeps findings: when a rule fails, 0.1.21 behavior stands. The status predicate
keeps its `;` cue. A line now passes it when 0.1.21 passes it or the line is exempt, so status and
findings stay consistent. `scripts/precision/e21-policy.ts` holds rules 1–6 as a reference
predicate. It is not engine code: the judge and the twin test use it to check the candidate
independently. The candidate implements the rules in `src/core/analyze.ts`.

## Derivation

Before writing the predictions, every use of E2.1 in `src/core/` was traced at `ea001ef`:
- **The line finding** (`analyze.ts`, the `add('E2.1', …)` call) runs on every admitted
  requirement line, in spec, plan and tasks documents, but not on checklist or quickstart lines
  (H7a, H6a).
- **The status** (`evaluateSpecial`, `ratio`) counts spec requirement lines only: `unknown` with
  none, `supported` when every one passes, `partial` when some do, `missing` when none does. The
  evidence is the first four passing lines. The reason follows the status and the hits.
- **Scores.** E2 is the mean credit of E2.1–E2.5 and is monotone in each status, so the E2 score and
  the total can only rise. `reachable` depends on applicability, not on status, and does not change.
- **No other consumer.** Neither the clarifier (`clarify.ts`), the decisions, traceability,
  admission nor any other practice reads E2.1 findings or status. The corpus report scores E1.2,
  E1.4, I1.2 duplicates and I2.3 resolution only.

## Predictions

An *exempt line* is a line that 0.1.21 flags for E2.1 and that the policy exempts.
1. **Historical and earlier controls.** The 716 historical predictions do not change, because no
   corpus rule reads E2.1. The minimal pairs and every earlier twin suite and test do not change.
   This was checked with a scan made before the candidate (`e21-policy.ts scan`: 296 files in
   `fixtures/`, `tests/` and `integrations/`, 0 lines). Two near-misses in the H5 and H5a twins
   (`an episode, and it MUST stop recording …`, `un episodio, y DEBE dejar de grabar …`) are wrapped
   continuation lines. They are excluded three times over: by rule 7, by `it` and `y` in rule 5, and
   by the two-item comma rule.
2. A feature none of whose active documents has an exempt line is identical in both engines.
3. Otherwise:
   - **Findings.** Only E2.1 findings are removed, each on an exempt line. Nothing is added, and
     every other finding stays identical (code, message, suggestion, severity, evidence).
   - **E2.1 status** moves only `missing` → `partial`, `missing` → `supported` or `partial` →
     `supported`, and only when an exempt line is a spec requirement line. `unknown` stays.
   - **E2.1 evidence and reason** change only together with a passing exempt spec line. The reason
     and its code stay the ones the engine derives from status and hits.
   - **Scores.** Only the E2 dimension score and the total change, and they only rise.
   - Nothing else changes: other practices, decisions, traceability, artifact sets, `reachable`,
     and the name, schema and rubric versions.
4. **Pilot** (development data, counts only): nothing outside prediction 3. The removed findings
   are counted. The issue suggests few or none, since the plural form was rejected there.

## Gates (all must hold to proceed)

1. **Twins.** The H94 twins in `fixtures/precision/h94-pairs.json` (44 EN/ES, committed with this
   page) are met by the candidate. The baseline meets the 30 counterexamples and controls and
   fails exactly the 14 targets, each by one E2.1 finding. Every earlier suite (H3 and later, with
   its own replay, as listed in the H52c-a gate 1 row) and every test is unchanged. The minimal
   pairs change 0 rows.
2. **History.** The 716 historical predictions are unchanged
   (`npm run corpus:report -- --baseline <baseline>`).
3. **Earlier roots.** On the 137 earlier roots, the 15 H52c fresh roots and the 16 H52c-a fresh
   roots, a judge frozen before the candidate (`scripts/precision/e21-judge.ts`) finds 0 items
   outside predictions 2 and 3, per feature. The judge uses `e21-policy.ts` for rules 1–6 and the
   H5a continuation rule for rule 7. A feature over the 500-document limit is listed, not dropped
   silently.
4. **Fresh set and adjudication.** The same holds on a new fresh public set. The removed E2.1
   findings (all of them, or 100 drawn with seed 42094, deduplicated by line text) are labeled
   blind by two new agent sessions that read every item in full. **Threshold:** a removed finding
   passes only when both labelers agree the finding was wrong (`negative`). A `positive`, any
   disagreement or an `unknown` fails it. At most 2 may fail, or at most 5% when there are more than
   40 items. The owner may change the threshold only before labels are drawn. No finding is
   predicted to be added; if any is, every one is labeled and judged in the same way.
5. **Evidence.** No evidence becomes invalid: every changed E2.1 evidence item and every removed
   finding cites a line the judge found exempt, at its path and line.

## Adjudication proposition

"This line states two or more independent obligations of this feature: different actions,
different modal verbs, different responsible parties, or a second statement." The labeling guide
adds the owner's answer to Q1: one action under one modal, applied to a list of things, is **one**
obligation, even though each listed thing could be checked on its own. Labels are `positive` (the
removed finding was right), `negative` and `unknown`. The full protocol is in the
[labeling guide](#labeling-guide) below.

## Stop rule

If a gate fails, H94 stops, is recorded and is reverted. `ENGINE_VERSION` stays at the baseline.
The owner then decides between a narrowed, pre-registered H94a (new fresh set, new labelers) and
stopping. If the owner answers Q1 "no", H94 does not start.

## Fresh sources

They are selected after the 98b rebase and before the candidate, without reading any file content.
The selection uses the REST code search API, in search order, up to 4 repositories per query:
- `"tokens and secrets MUST" filename:spec.md`
- `"and backups MUST" filename:spec.md`
- `"and logs MUST NOT" filename:spec.md`
- `"and keys SHALL" path:openspec`
- `"y cada" "DEBE" filename:spec.md`

Every query is a phrase with its conjunction inside it, because code search does not handle a
quoted single letter or a lone common word reliably. A query that returns fewer than 4 eligible
repositories is recorded as short and is not replaced (as for H52b), so the Spanish power is
reported as measured.

Each repository is public, non-fork, not archived, and MIT or Apache-2.0. Excluded: every
repository and owner in `fixtures/precision/*-sources.json`, every one of the earlier roots (gate 3),
and the pilot repository owner. One repository per owner, each pinned to its default-branch head
SHA. The list is committed in `fixtures/precision/h94-sources.json`.

## Replay

`<baseline>` is the comparator SHA from Amendment H94-1. The replay reads committed engine sources
of both revisions (`git archive`), so the candidate is committed first.

```sh
npx tsx --test tests/precision-h94.test.ts
SPECTORQUE_H94_TESTS=1 npx tsx --test tests/precision-h94.test.ts
node --import tsx scripts/precision/e21-policy.ts scan
node --import tsx scripts/precision/verification.ts synthetic --baseline <baseline> --candidate HEAD --fixture fixtures/precision/h94-pairs.json
node --import tsx scripts/precision/replay.ts synthetic --baseline <baseline> --candidate HEAD
npm run corpus:report -- --baseline <baseline>
node --import tsx scripts/precision/verification.ts scan --baseline <baseline> --candidate HEAD --roots <roots.json> --out <operator-dir>
node --import tsx scripts/precision/e21-judge.ts --baseline <baseline> --candidate HEAD --roots <roots.json> --out <operator-dir>
```

On `ea001ef` the first command passes (3 tests, the H94 expectations skipped). The flagged run fails
on exactly the 14 targets. `verification.ts synthetic` with `ea001ef` as both arms meets 30 of 44,
the unmet IDs being the 14 targets. The verification replay keys findings by
`practice|path|line`, so the 98b message codes do not affect it. Both arms are at or after 98b, so
the 98b boundary notes for `scenario-judge.ts` do not apply. When the candidate lands, the flagged
test replaces the baseline pin and the skip is removed.

## Twins

`fixtures/precision/h94-pairs.json`: 44 cases, 22 EN/ES pairs of the same construct, in the
`verification.ts` layout. Each pins the E2.1 status and the complete list of findings.
Most counterexamples reuse a target's subject (`Credentials and tokens`, `Exports and backups`,
`cada … y cada …`) and break one rule.

| Construct | Cases (EN and ES each) | Baseline | H94 |
|---|---|---|---|
| Targets | issue case; the Spec Kit form `**FR-008**:`; lowercase modal; multi-word items; `or` in the predicate; plan line (finding only); one target next to a two-modal line (E2.1 `missing` → `partial`) | E2.1 finding on the target line | no finding; E2.1 `supported` (or `partial`) |
| Counterexamples | several modals (coordinated and singular subject); several predicates; list of actions; mixed subjects (component and thing); coordinated actors; two conditions; semicolon; bold label before the subject; hard-wrapped continuation; scenario keyword; comma before the only conjunction | E2.1 finding | unchanged |
| Controls | the singular form from #94; a modal E2.1 does not match (`SHOULD`; Spanish `DEBEN`); list of actions with a singular subject | no finding | unchanged |

## Known limits (counterfactual)

- **Clauses without a marker word** can pass as a list. Example: `Uploads fail and retries MUST be
  logged.` ("uploads fail" is two words, with no word from rule 5 or 6). Gate 4 measures the
  natural rate.
- **Errs towards keeping the finding.** These all keep the 0.1.21 finding:
  - items of more than three words after the determiner
    (`Personal access tokens for CI and deploy keys MUST …`);
  - lists that name a party word used as a modifier (`Client secrets and tokens …`);
  - `and` in an object list after the modal (`MUST encrypt names and addresses`);
  - scenario steps;
  - bold labels;
  - continuations;
  - two conditions (`When … and …, the service MUST …`), although the practice's own fix keeps
    conditions with their obligation.
- **Asymmetry.** A list of actions is flagged with a coordinated subject and not with a singular
  one, because 0.1.21 never flags a one-modal action list. H94 does not change that (owner
  decision Q3).
- **Recall gaps H94 does not touch.** The Spanish `DEBEN`, `DEBERÁ` and `DEBERÁN`, the modals
  `SHOULD` and `MAY`, and the Spanish `e` (before *i*/*hi*) as the only conjunction
  ([#152](https://github.com/jayanez/spec-torque/issues/152)).
- **The responsible-party list is closed.** A party it lacks (`the scheduler and the queue MUST …`)
  reads as a list of things.

## Labeling guide

This section moves into [the adjudication guide](precision-adjudication.md) as `H94: coordinated
subjects (#94)` together with the rest of this page. Until then it lives here, so that it does not
conflict with the #63 pre-registration.

H94 removes E2.1 findings and adds none.

**Packet.** It is built from the H94 fresh-set scan (`verification.ts scan` detail). It holds every
removed E2.1 finding, deduplicated by line text, or 100 of them drawn with seed 42094 when there
are more. Each item has four lines of context on each side. `key.json` holds the engine output and
is not opened by reviewers. `scripts/precision/subject-packet.ts` reads only E1.3 today. Before the
candidate it gets a practice option, a proposition option and a guide option, and its H85 output
must stay byte-identical. This change is part of Amendment H94-1.

**Proposition.** "This line states two or more independent obligations of this feature: different
actions, different modal verbs, different responsible parties, or a second statement." The
reviewers also read the owner's rule (Q1, 2026-11-29):
- One action under one modal verb, applied to a list of things, is **one** obligation, even though
  each listed thing could be checked on its own. `Credentials, tokens and secrets MUST NOT enter any
  image` is one obligation.
- Different actors or components that each must act are separate obligations (Q2). So are two
  actions, two modal verbs, a condition clause or a second sentence.

**Labels.** `positive` (the finding was right: the line holds independent obligations), `negative`
(one obligation) and `unknown`, each with a one-line reason grounded in the supplied text.

**Reviewers.** Two new, independent Sonnet sessions, as in H52c-a. They read every item in full.
They do not see engine output, the key, this page's predictions, implementation diffs or each
other's labels.

**Threshold** (Q5, confirmed 2026-11-29). A removed finding passes only when both reviewers label
it `negative`. At most 2 items may fail, or at most 5% when there are more than 40.

## Owner decisions (2026-11-29)

1. **Q1, adjudication: yes.** A coordinated subject with one modal and one predicate is one
   obligation. H94 runs.
2. **Q2, mixed subjects: kept flagged, with the closed list.** Coordinated actors or components
   (`The client and the server MUST …`, `Users and administrators MUST …`) keep their finding.
   Rule 6 uses the closed list above, not only the engine's actor words.
3. **Q3, action lists: accepted as a known limit.** The asymmetry stays documented, and no
   hypothesis is opened for it.
4. **Q4, recall gap: a separate issue, after H94.**
   [#152](https://github.com/jayanez/spec-torque/issues/152) covers the Spanish modals `DEBEN`,
   `DEBERÁ` and `DEBERÁN`, and the Spanish `e`. It adds findings, so it is queued after H94 with its
   own pre-registration.
5. **Q5, gate 4: as pre-registered.** Two new Sonnet sessions, seed 42094, at most 2 failures or 5%
   above 40 items. The single model family remains a known limit.

## Amendment H94-1 (2026-11-30): revalidation on baseline B94

**Status: dated, not yet executed.** This amendment fixes what is revalidated and when. It does not
change the policy, the predictions, the gates, the threshold or the labeling guide above. The
comparator SHA is filled in only when the baseline exists, and the candidate is not built before
then.

**Baseline B94.** B94 is `develop` after the serial precision chain ahead of #94 has merged, in the
order of tracker [#154](https://github.com/jayanez/spec-torque/issues/154): #153 (H153, engine
0.1.22), then #98 part 98b (message codes, [#159](https://github.com/jayanez/spec-torque/pull/159)),
then #130. This replaces "98b keeps `ENGINE_VERSION` at 0.1.21" in [Baseline engine](#baseline-engine):
on the 98b branch the engine is already 0.1.22 because H153 lands first. The candidate takes the
next patch after the `ENGINE_VERSION` at B94 (0.1.23 if #130 does not move it). Nothing merges
before 2026-12-12 (stable freeze, #154).

| Field | Value |
|---|---|
| Comparator SHA (B94) | `TBD`: the `develop` merge commit after 98b (#159) and #130 have both merged |
| `ENGINE_VERSION` at B94 | `TBD` (0.1.22 on the 98b branch; #130 may move it) |
| Candidate `ENGINE_VERSION` | next patch after B94 |
| Fresh sources, judge commit, packet option | `TBD`, recorded here before the candidate, as listed in [Baseline engine](#baseline-engine) step 4 |

**Pre-check on 2026-11-30 (development data, not the revalidation).** This page and its three
files were rebased onto `develop` at `1546266` (engine 0.1.21) without conflicts. They were also run
unchanged on the 98b branch tip `0f2c5eb` (engine 0.1.22, schema 1.1), which includes #153:
- `npx tsx --test tests/precision-h94.test.ts` passes on both (3 tests, the H94 expectations
  skipped). With `SPECTORQUE_H94_TESTS=1` exactly the 14 targets are unmet on both.
- `e21-policy.ts scan` reports 0 lines on both (267 files at `ea001ef`, 268 at `1546266`, 273 at
  `0f2c5eb`). Prediction 1 gave the count at `ea001ef` as 296 files; the scan reports 267 there.
  The 0-line result, which is what prediction 1 states, is unaffected.
- The E2.1 line pattern and the status predicate are byte-identical on `0f2c5eb`. 98b only moves the
  message and suggestion into the `E2.1.compound-obligation` catalog entry (`src/locales/en.json`,
  `src/locales/es.json`). The English text is unchanged, and `Finding.practiceId` is still `E2.1`,
  so the `practice|path|line` keys of the twin test and of `verification.ts` are unaffected.

**What is revalidated on B94, before the candidate.** All of it is run on the B94 SHA and recorded
in this section. If any item fails, H94 is re-derived from scratch (step 3 of
[Baseline engine](#baseline-engine)), not amended again.
1. **Fixture pairs.** `tests/precision-h94.test.ts` passes as is: the 44 twins keep unique IDs and an
   EN/ES twin of the same construct, the baseline fails each of the 14 targets by exactly one E2.1
   finding, and the reference policy exempts exactly the target lines. The flagged run is unmet on
   exactly the 14 targets, and `verification.ts synthetic` with B94 as both arms meets 30 of 44.
2. **Controls, including `unmatched-modal-es`.** The six controls (`singular-form`, `unmatched-modal`,
   `action-list-singular`, EN and ES) and the 24 counterexamples meet their pinned E2.1 status and
   complete findings at B94. `unmatched-modal-es` (`… NO DEBEN …`, E2.1 `supported`, no finding)
   holds only while the E2.1 pattern matches `MUST`, `SHALL` and `DEBE` alone, so this step also
   confirms that nothing ahead of #94 widened the pattern. The removed finding keeps the code
   `E2.1.compound-obligation` and its EN and ES catalog entries.
3. **Predicted changes.** The derivation is re-traced at B94: every use of E2.1 in `src/core/`
   (line finding, status, scores) and every consumer of E2.1 findings or status, including any that
   #130 adds when it matches findings by code. If #130 or any other change before B94 reads E2.1
   findings or status, predictions 2 and 3 are re-derived from scratch. `e21-policy.ts scan` reports
   0 lines on B94 (prediction 1).
4. **Gate 4.** Unchanged from [Gates](#gates-all-must-hold-to-proceed) and the
   [labeling guide](#labeling-guide): two new, independent Sonnet sessions, seed 42094, both must
   label a removed finding `negative`, at most 2 failures or 5% above 40 items. The fresh sources are
   selected after B94 is fixed. The packet option for `subject-packet.ts`, the judge
   (`e21-judge.ts`) and the source list are committed and recorded here before the candidate. No
   labeling session is started before B94 is fixed.

**Later #152 expectation.** #152 (Spanish `DEBEN`, `DEBERÁ`, `DEBERÁN`, and the Spanish `e`) is
queued after H94 and will make `unmatched-modal-es` flag. It does not edit this page, the H94 twins
or this amendment. It adds a version-scoped expectation for `unmatched-modal-es` in a new row of its
own pre-registration, so the H94 control keeps recording the baseline it was measured on.

## Amendment H94-2 (2026-12-01): baseline B94 fixed and revalidated

**Status: executed on 2026-12-01, before the candidate.** It fills in the `TBD` fields of
[Amendment H94-1](#amendment-h94-1-2026-11-30-revalidation-on-baseline-b94) and records the
revalidation. It does not change the policy, the predictions, the gates, the threshold or the
labeling guide.

| Field | Value |
|---|---|
| Comparator SHA (B94) | `5fd7fba76af117ec87fa9ccad88982797aa8a3c8` (`origin/develop`, merge of #164, 2026-12-01) |
| `ENGINE_VERSION` at B94 | 0.1.23 |
| Candidate `ENGINE_VERSION` | 0.1.24 |
| Fresh sources | `fixtures/precision/h94-sources.json`, 20 repositories, committed with this amendment |
| Judge | `scripts/precision/e21-judge.ts`, committed with this amendment |
| Packet option | `scripts/precision/subject-packet.ts --practice E2.1 --proposition <H94 proposition> --guide docs/precision-h94.md#labeling-guide`, committed with this amendment |

**What B94 holds.** After H94-1 was written, `develop` took, in order: #153 (H153, engine 0.1.22),
98b (#159, schema 1.1), #130 (#161, change report, engine unchanged), the fixes from the
independent Codex review of 0.4.0 (#162, engine 0.1.23) and the forward port of the linear-time
matchers of `release/v0.3.2` (#163, #164, engine unchanged). B94 is the tip after all of them.

**Timing.** The status line above says the candidate waits for the stable release (2026-12-11).
The tracker [#154](https://github.com/jayanez/spec-torque/issues/154) decided on 2026-11-30 that
the stable release and the pilot are cut from `release/v0.3.2`, and reopened `develop` for the
0.4.0 engine work, with H94 first in the serial precision lane. The candidate is therefore built on
`develop` now; it is not part of 0.3.2 and nothing here changes the pilot. The maintainer
authorized gate 4 on 2026-12-01.

**Revalidation on B94** (the four items of H94-1):
1. **Fixture pairs: holds.** `npx tsx --test tests/precision-h94.test.ts` passes (3 tests, the H94
   expectations skipped). With `SPECTORQUE_H94_TESTS=1` exactly the 14 targets are unmet.
   `verification.ts synthetic` with B94 as both arms meets 30 of 44, the unmet IDs being the 14
   targets.
2. **Controls, including `unmatched-modal-es`: hold.** The 24 counterexamples and the 6 controls
   meet their pinned E2.1 status and complete findings; `unmatched-modal-es` is E2.1 `supported` with
   no finding, so nothing ahead of #94 widened the pattern. The finding H94 removes carries the code
   `E2.1.compound-obligation`, with its EN and ES catalog entries unchanged.
3. **Predicted changes: hold, not re-derived.** Every use of E2.1 in `src/core/` at B94: the line
   finding (`analyze.ts`, `add('E2.1.compound-obligation', …)` when `conjoinedObligation` holds on the
   text without markers) and the status (`evaluateSpecial`, `ratio(l => !compoundObligation(l.text))`).
   The two checks are not byte-identical to 0.1.21: #163 and #164 replaced the two regexes with
   linear matchers in `src/core/linear-match.ts` that return exactly the regex results; the old
   regexes are kept verbatim in `tests/linear-match.test.ts`, which compares both on generated lines.
   The line rule and the status predicate are therefore unchanged in what they match, which is what
   step 3 of [Baseline engine](#baseline-engine) protects, and H94 is not re-derived. Consumers: the
   #130 change report (`src/core/changes.ts`) matches every finding generically by code, parameters,
   path and text and compares two assessments by one engine; it reads no E2.1 status or score and has
   no E2.1-specific rule, so a removed finding is absent from both sides of a report. No other
   consumer reads E2.1. `e21-policy.ts scan` reports 0 lines (305 files; prediction 1).
4. **Gate 4 inputs: recorded.** The fresh sources were selected on 2026-12-01 from repository
   metadata only (no file content was read): the five pre-registered queries, search order, up to 4
   repositories per query, public, non-fork, not archived, MIT or Apache-2.0, every repository and
   owner in the earlier `fixtures/precision/*-sources.json` files and the pilot repository owner
   excluded, one repository per owner, pinned to the default-branch head. All five queries filled 4
   repositories, so no query is short; the Spanish power is one query (4 repositories).

**Judge.** `e21-judge.ts` finds the exempt lines itself: the baseline's E2.1 finding lines whose
document text `e21-policy.ts` exempts (rules 1–6) and that are not H5a continuations (rule 7, the
engine's 0.1.21 `linesOf` continuation flag, copied). It then checks predictions 2 and 3 per
feature: an identical assessment without an exempt line; otherwise no finding added, only E2.1
findings with the code `E2.1.compound-obligation` removed and only on exempt lines, every E2.1
finding on an exempt line removed, E2.1 moving only `missing` → `partial`, `missing` → `supported`
or `partial` → `supported` and only with an exempt spec line, new E2.1 evidence only on exempt
spec lines (gate 5), the reason the one derived from status and hits, only the E2 score and the
total changing and only upwards, and every other practice, dimension, summary field, artifact,
decision, traceability edge, name, schema and rubric version identical. Features over the
500-document limit are listed and fail the run unless `--allow-over-limit` records them. On B94 as
both arms the judge finds exactly the 14 target lines exempt and reports each as a kept finding.

**Packet source.** The pre-registration builds the gate 4 packet from the `verification.ts scan`
detail. That scan reads Spec Kit features only, and two of the five queries target OpenSpec, so the
packet is built from the `e21-judge.ts scan` detail instead, which has the same layout and covers
every feature with a spec. The packet still holds every removed E2.1 finding of the fresh set,
deduplicated by line text, or 100 drawn with seed 42094 when there are more.

## Amendment H94-3 (2026-12-01): gate 3 roots reconstructed

**Status: recorded before gate 3 was run or any of its output was read** (gate 4 had already failed
and the owner had stopped H94; gate 3 is run to complete the record, by the maintainer's decision of
2026-12-01). It does not change the policy, the predictions, the gates or the judge.

**Why.** Gate 3 names 137 earlier roots, the 15 H52c fresh roots and the 16 H52c-a fresh roots. No
roots file for them exists in this environment, so they were reconstructed from the committed
sources files. **The set is a reconstruction and is not guaranteed identical to the original
measurements.**

**How.** Each root is the repository and commit pinned in a `fixtures/precision/*-sources.json` file,
shallow-fetched (`git fetch --depth 1 <repository> <commit>`) into a git-ignored folder outside the
tracked tree (`.spec-torque/precision/roots-h94/`). A root that cannot be fetched at its pinned
commit is excluded and listed here; no other commit is substituted.

| Group | Sources files | Roots | Fetched |
|---|---|---|---|
| 137 earlier roots | `h3a`, `h5a`, `h6`, `h6a`, `h6a-2`, `h8`, `h85`, `h9`, `h9-2` (75 roots: the earlier sets of H106 and H104a), `h104` (16), `h104a` (14), `h106` (5): the 110 H92 earlier roots; `h92` (12); `h92a` (15) | 137 | 136 |
| H52c fresh roots | `h52c` | 15 | 15 |
| H52c-a fresh roots | `h52ca` | 16 | 16 |

The 168 roots are 168 distinct repositories with one commit each. The group counts match the
documented 110 + 12 + 15 = 137, 15 and 16.

**Not fetched.** `github.com/umyunsang/UMMAYA` at `72ed9b5bbcc4fbfb018e55559cfa20fbd2c1903e`
(`h8-sources.json`): the repository no longer exists (GitHub answers 404). It is excluded.

**Run.** `e21-judge.ts scan --baseline 5fd7fba76af117ec87fa9ccad88982797aa8a3c8 --candidate 8049b8b`
over the 167 roots. The candidate is named by its commit because it was reverted on the branch. The
judge is the one hardened after review (`6247ad0`); on the twins it reproduces the frozen judge's
result.
