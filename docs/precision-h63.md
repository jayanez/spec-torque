# Pre-registered hypothesis H63: exceptional scenarios for E3.3 (#63)

Tracking: [#63](https://github.com/jayanez/spec-torque/issues/63), follow-up to #58. Process: the
[requirement classification](requirement-classification.md) gate and stop rules and the
[precision replay](precision-replay.md) method. Format: the H52 and H52c-a entries in
[precision decisions](precision-decisions.md).

**Status (2026-11-29).** Frozen before sources are chosen or any candidate is built. Revalidated on
B63 by [Amendment H63-0](#amendment-h63-0-2026-12-03-revalidation-on-b63-before-the-selection-and-the-candidate)
(2026-12-03). **Stopped on 2026-12-03 before the candidate: the Spanish selection keeps 34
repositories, so B-ES cannot reach 100 lineages** ([Amendment H63-1](#amendment-h63-1-2026-12-03-stop-the-spanish-selection-cannot-reach-100-lineages);
[decision](precision-decisions.md#h63-exceptional-scenarios-for-e33--stops-before-the-candidate-spanish-power-below-the-floor)).
No candidate was built, no file content of the fresh set was fetched, and no label was drawn. No
engine code, rule, score or `ENGINE_VERSION` changes.

This page is its own file. The outcome is recorded in [precision decisions](precision-decisions.md) as its own section.

## Baseline engine

The comparator is **B63**: `develop` after 98b, #130 and #94 have merged. Its commit SHA and
`ENGINE_VERSION` are recorded in Amendment H63-0 (below) before any candidate exists. The candidate
is B63 plus the H63 rule, with the next engine patch version.

The pre-registration was written against engine 0.1.21 at `ea001ef`. Neither 98b nor #94 is meant to
change E3.3:
- 98b adds message codes and changes no rule ([design](https://github.com/jayanez/spec-torque/blob/claude/design-98b-message-codes-d97b52/docs/design/98b-message-codes.md)).
  E3.3 practice reasons keep their selection rule: `reason.signals-found` when the check has hits
  and `reason.no-evidence` otherwise. The check stays pattern-based, so `reason.check-satisfied`
  cannot occur.
- #94 changes the E2.1 multiple-obligation finding only.

H63 adds no finding, so it needs no finding code. It uses only the existing reason codes, so it
adds no catalog key in either locale. If an amendment ever adds a finding, the finding must carry a
`<practiceId>.<slug>` code with English and Spanish catalog entries, as the 98b design requires.

**Revalidation after the rebases (Amendment H63-0, before the candidate).**
1. Rebase this branch onto B63. Run `node --import tsx --test tests/precision-h63.test.ts`. It must
   pass unchanged: every twin meets its pinned comparator outcome and findings.
2. Check that the B63 E3.3 path still matches the [policy](#policy). That means the same
   `PRACTICES` pattern and roles, the same generic hit filter (heading look-ahead,
   `NEEDS CLARIFICATION`, minimum length), the `relevant` filter (role and validation scope), the
   4-item evidence cap and the reason selection.
3. With HEAD at B63, run `npm run corpus:report -- --baseline ea001ef` and the
   [716 check](#commands). It must report `716 0`, which shows that 98b, #130 and #94 left the
   historical predictions unchanged.
4. Record B63, its engine version and the results in Amendment H63-0. If any step differs, the
   amendment records the change, and every affected definition, prediction or twin is updated and
   committed before the candidate. Any status that differs then needs an owner decision.

## Failure

An active document can describe an exceptional scenario under a scenario heading, with the
condition and the observable outcome in separate steps (`- **WHEN** …`, `- **THEN** …`). Today
E3.3 has one lexical pattern. It needs `test` or `prueba` on the same line as a failure word, or
`GIVEN`/`DADO` followed by one on the same line. So a scenario like this gets no E3.3 signal. A
document whose only coverage is written this way gets E3.3 `missing`, with no evidence.

## Development evidence

Recorded in `fixtures/precision/h63-dev-sources.json`, with no third-party text. These items are
development evidence only. They never enter a test set, and their projects are excluded from it.

| Kind | Lang. | Pinned source | Licence | Raw document SHA-256 | Predicted under the policy |
|---|---|---|---|---|---|
| Intake | EN | [kcalvelli/cairn, syncthing-xdg-sync, L61–64](https://github.com/kcalvelli/cairn/blob/712dc76d47efd44f2affc5a07865cd26231ef3e6/openspec/specs/syncthing-xdg-sync/spec.md#L61-L64) | MIT | `80337b80d4a8973b681c553d85aecaf4dd655152dc7037f1e90ae634a7c239e2` | counted |
| Intake | ES | [ElPitagoras14/aniseek, anime-catalog, L40–44](https://github.com/ElPitagoras14/aniseek/blob/8010a757eab11db7fca993b88b97901cd426569b/openspec/specs/anime-catalog/spec.md#L40-L44) | Apache-2.0 | `2e876515a900c7f0337aeba257797f663759ea433aff95ff997d4b9caf7d4e72` | counted |
| Corroborating | EN | [cairn, remote-desktop, L125–127](https://github.com/kcalvelli/cairn/blob/712dc76d47efd44f2affc5a07865cd26231ef3e6/openspec/specs/remote-desktop/spec.md#L125-L127) | MIT | `799e35c4b856a357fdeb33b5f598cab7af62b58831efdae51fa72359dfdd7f74` | counted |
| Corroborating | ES | [aniseek, frontend-runtime-config, L24–27](https://github.com/ElPitagoras14/aniseek/blob/8010a757eab11db7fca993b88b97901cd426569b/openspec/specs/frontend-runtime-config/spec.md#L24-L27) | Apache-2.0 | `10509757debe13511568b9e4355c4b4f0b76f0bd96acaf4f1d29b7dec787578e` | not counted: no closed-list cue (known miss) |

These are two lineages: one per project, as #63 counts them. The two intake hashes match #63. The
corroborating hashes were computed on 2026-11-29 from the same pinned revisions. The predictions
were derived by hand from the definitions below. No prototype was run on these documents. Their
first measurement is DEV round 1.

Other development data: the 168 roots measured for H52c-a (137 earlier roots, 15 H52c fresh roots,
16 H52c-a fresh roots), the 17 repositories of the #52 DEV allowlist that the #58 scan used
(`fixtures/precision/r52-dev-sources.json`), and the pilot repository, counts only.

## Definitions

Every term applies to the lines E3.3 already reads (`relevant` in `src/core/analyze.ts`). These are
the lines of active (not archived) documents of any E3.3 role (spec, plan, tasks, instructions,
context) whose line scope is not `validation` (H6a). Matching uses NFC text. *Whole word* means not
preceded or followed by a Unicode letter, digit or `_`. Every list below is closed, and its matching
ignores case.

- **Scenario heading.** A Markdown heading outside a fence (`#` to `######`, then a space), whose
  text after optional `**`, `__`, `*` or `_` markup is `Scenario` or `Escenario`, optionally
  followed by a number or an uppercase ID (`2`, `SC-001`). Then comes a colon, before or after the
  optional closing markup (`Scenario:`, `**Scenario**:`, `**Scenario:**`), and a **title** that
  contains at least one letter. `Scenario Outline:` is not a scenario
  heading, and neither is a heading with an empty title (`#### Scenario:`).
- **Scenario section.** The lines after a scenario heading, up to the next heading of any level
  outside a fence, or the end of the document.
- **Step.** A section line that is outside a fence and does not start with `>`. Its form is: an
  optional list marker (`-`, `*`, `+`, `1.`, `1)`), optional emphasis markup, a keyword, and an
  optional `:` or `,` before or after the optional closing markup (`**WHEN**`, `**WHEN:**`,
  `**WHEN**:`). Then come whitespace and a **rest**. The keyword may use any
  case when the line has a list marker or markup. On a bare line it must be uppercase.
  - *Condition keywords:* `GIVEN`, `WHEN`, `DADO`, `DADA`, `DADOS`, `DADAS`, `CUANDO`.
  - *Outcome keywords:* `THEN`, `ENTONCES`.
  - `AND`, `BUT`, `Y` and `PERO` steps are not read.
- **Placeholder.** `[…]` not followed by `(` (so a Markdown link is not one), `<` + letter … `>`, or
  `{{…}}`. A title, condition or outcome that contains a placeholder does not count. This also
  covers `[NEEDS CLARIFICATION: …]` markers, which E3.3 already ignores.
- **Exceptional cue.** A whole-word match of:
  - EN: `invalid`, `unsupported`, `unknown`, `missing`, `malformed`, `corrupt(ed)`,
    `fail(s|ed|ing|ure|ures)`, `error(s)`, `reject(s|ed)`, `denied`, `unauthori[sz]ed`, `forbidden`,
    `expire[sd]`, `timeout(s)`, `time[sd] out`, `unavailable`, `unreachable`, `offline`, `empty`,
    `exceed(s|ed|ing)`, `out of range` / `out-of-range`, `overflow`, `conflict(s|ing)`,
    `duplicate[sd]`, `not found`, `do(es) not exist`, `insufficient`, `interrupted`,
    `crash(es|ed)`;
  - ES: `inválid[oa]s?`, `no soportad[oa]s?`, `no admitid[oa]s?`, `desconocid[oa]s?`,
    `faltantes?`, `ausentes?`, `mal formad[oa]s?` / `malformad[oa]s?`, `corrupt[oa]s?`,
    `falla(n)` / `falló`, `fallid[oa]s?`, `fallos?`, `error(es)`, `rechaza(n|d[oa]s?)`,
    `denegad[oa]s?`, `no autorizad[oa]s?`, `prohibid[oa]s?`, `expirad[oa]s?`, `caducad[oa]s?`,
    `tiempo de espera`, `no (está|están|esté|estén )?disponibles?`, `inaccesibles?`,
    `sin conexión`, `vací[oa]s?`, `exced(e|en|id[oa]s?)`, `fuera de rango`, `desbordamiento`,
    `conflictos?`, `duplicad[oa]s?`, `no encontrad[oa]s?`, `no existen?`, `insuficientes?`,
    `interrumpid[oa]s?`, `se interrumpen?`.
- **Generic heading.** A title supplies a cue only when it has a cue and also a word of at least
  two letters that is none of these: a cue word, a function word (`the an of to is are and or with
  for on in by from its it this that el la los las un una de del que es son y o con para por se su
  al lo en`) or a generic word (`case cases scenario handling path flow behavior behaviour edge
  negative unhappy sad exception exceptions exceptional general example basic caso casos escenario
  manejo gestión flujo camino comportamiento excepción excepciones excepcional negativo ejemplo
  básico`). So `Scenario: Error handling` and `Escenario: Caso de error` are generic, while
  `Scenario: Invalid folder name` is not.
- **Observable outcome.** An outcome step whose rest:
  - has no placeholder;
  - has at least three words of two or more letters;
  - has no E1.2 unbounded term (the existing `vagueTerms`);
  - has none of these non-observable words: `appropriate(ly)`, `gracefully`, `properly`,
    `correctly`, `accordingly`, `suitably`, `as expected`, `as intended`, `works`, `behaves`,
    `handle(s|d)`, `adecuad[oa]s?`, `adecuadamente`, `apropiad[oa]s?`, `apropiadamente`,
    `correctamente`, `debidamente`, `como se espera`, `como corresponde`, `según corresponda`,
    `funciona`, `se comporta`, `gestiona`, `gestionad[oa]`, `maneja`, `manejad[oa]`.
- **Exceptional scenario.** A scenario heading whose section has at least one condition step
  without a placeholder and at least one observable outcome, in any order. The cue comes from a
  non-generic title without a placeholder, or from one of those condition steps. A cue in a parent
  heading, a neighbouring section, an `AND` step or the outcome does not count.

## Policy

For E3.3 only, each exceptional scenario adds one hit: its scenario heading line.
- **Order.** The existing lexical hits keep their order and come first. The scenario headings
  follow in the order of `relevant` (document order, then line). A heading that is already a
  lexical hit is not listed twice.
- **Status.** Unchanged: `partial` when there is any hit, `missing` otherwise. E3.3 stays
  non-supportable. The #125 guard still throws if it were ever `supported`, and
  `summary.reachable` does not change.
- **Evidence and reason.** Evidence is the first four hits, as today. The reason follows the
  hits, as today: *Textual signals found…* (`reason.signals-found` after 98b) or *No evidence
  found…* (`reason.no-evidence`).

**What is preserved.**
- *Role:* E3.3 reads the same roles.
- *Source lines:* the same `relevant` lines, with no new line flag. Admission, units, headings,
  definitions, scope and classification do not change.
- *Evidence behaviour:* the lexical rule, its order, its heading look-ahead, its
  `NEEDS CLARIFICATION` exclusion and the 4-item cap do not change. That includes the existing,
  unchanged fact that the lexical pattern also matches fenced lines. The new hits never come from
  fenced or quoted lines.
- *Ceiling:* `partial`.

## Predictions

An *entering hit* is a scenario heading that the policy adds and B63 does not list.

1. **The 716 historical predictions: 0 changes.** The corpus report compares discovery, framework,
   role, archive, feature, shared instructions, E1.2, E1.4, I1.2 duplicates, I2.3 resolution and
   the set of `unknown` practices. The candidate changes none of them. E3.3 is never `unknown`
   through this rule. This forecast says nothing about whether E3.3 is right: the historical
   evaluator has no E3.3 endpoint.
2. The minimal pairs and every earlier twin suite do not change (0 rows; findings identical). A scan
   made before this pre-registration covered the 449 tracked fixture documents that contain a
   scenario word, plus the string literals of `tests/*.ts`, which hold no scenario heading. It found
   three fixture documents with an exceptional scenario:
   - `minimal-pairs.json` `acceptance-scenario-en` and `-es`, line 4;
   - `fixtures/calibration/external/openspec-conventions/openspec/specs/openspec-conventions/spec.md`,
     line 192.

   None of their replays or tests reads E3.3, dimension scores or totals. No test in `tests/*.ts`
   pins E3.3. `tests/precision-h63.test.ts` is the only test that changes: the candidate commit
   replaces its comparator pin with the candidate expectation and removes the
   `SPECTORQUE_H63_CANDIDATE` flag.
3. A feature with no entering hit is identical in both engines, apart from `engineVersion`, `id` and
   `createdAt`.
4. When a feature has an entering hit:
   - E3.3 moves only `missing` → `partial`, with the reason changing from no evidence to signals
     found. Otherwise it stays `partial`, and its evidence changes only by appending entering
     headings after the B63 items, up to four in all. With four lexical hits, nothing visible
     changes.
   - No other practice changes status, evidence or reason. No finding, open decision,
     traceability edge, artifact or `summary.reachable` changes.
   - Only the E3 dimension score and the total can change, and only upward. They may also stay the
     same, through rounding.
5. *Pilot:* nothing outside prediction 4. Counts only are reported.
6. *Twins:* the candidate meets all 44 twins. B63 meets exactly the 30 that are not targets.

## Errors, slices and limits

- **Item.** One entering hit: its heading chain and its section, at most 30 lines. A labeled sample
  takes **one item per lineage**, drawn with a fixed seed.
- **Lineage.** One per project. Forks, clones, renamed copies and archived or active copies of one
  scenario share a lineage. Two projects with distinct owners and their own authored scenarios are
  two lineages, even when they share a scaffold.
- **Language slice.** An item's text is its title plus the rest of every condition step without a
  placeholder and of every observable outcome in its section. The item is Spanish when that text
  holds more whole-word Spanish function words than English ones, which is H3 rule 7 with these
  closed lists:
  - English: `the an of to is are and with for on by from its it this that be not`;
  - Spanish: `el la los las un una de del que es son y con para por se su al lo`.

  Words used in both languages (`a`, `no`, `o`, `en`) are left out. On a tie, the language of the
  first condition keyword decides. EN and ES are reported and gated separately.
- **Proposition labeled.** *This section documents an exceptional scenario: invalid input, failure,
  absence, a limit or another non-normal condition. It states that condition and an outcome a
  tester could observe.* The labels are `positive`, `negative` and `unknown`.
- **False signal (gated).** An item whose adjudicated label is `negative` or `unknown`.
- **Miss (reported, not gated).** A scenario that has a condition step and an outcome step but that
  the candidate does not count, adjudicated `positive`. It is drawn uniformly, one per lineage. A
  miss reproduces B63's result, so it cannot regress a status.

| Bound | Population | Error | Limit |
|---|---|---|---|
| B-EN | EN entering hits, fresh set | False signal | ≤10% |
| B-ES | ES entering hits, fresh set | False signal | ≤10% |
| M-EN, M-ES | Uncounted condition-and-outcome scenarios, fresh set | Miss | reported |

Each bound is a one-sided 95% Clopper–Pearson upper limit, counted by lineage, and needs at least
100 lineages. With fewer, the bound fails. At 100 lineages, ≤10% allows at most 4 false signals
(4 → 8.92%, 5 → 10.23%). Adjudicated `unknown` counts as an error. Unknowns stay visible in every
output: raw labels, adjudications and bounds are published separately.

## Gate (all must hold to proceed)

1. **Synthetic.** `fixtures/precision/h63-pairs.json` holds 44 EN/ES twins, committed with this
   pre-registration:
   - 14 targets: heading cue, condition cue, plain Gherkin, colon inside markup, modal outcome,
     plan role and appended evidence;
   - 24 counterexamples: empty heading, generic heading, normal scenario, neighbouring sections,
     cue in the parent heading, fenced example, quoted template, placeholder template,
     non-observable outcome, vague outcome, archived document and quickstart;
   - 6 controls: lexical only, four lexical hits and a heading that is already a lexical hit.

   The candidate meets all of them, and B63 meets exactly the counterexamples and controls. The
   earlier suites, the minimal pairs and the tests change only as listed in prediction 2.
2. **Historical.** The 716 predictions are unchanged.
3. **Development.** On the development data, every prediction holds, judged per feature by
   `scripts/precision/exceptional-judge.ts` (written before the candidate): 0 items outside
   predictions 3 and 4. Per-practice changes outside E3.3, and outside E3 and the total, are
   reported separately and must be 0. Every new evidence item is re-derived by the judge as an
   exceptional scenario heading at its path and line. Over-limit features are listed, never
   skipped silently.
4. **Fresh test set, opened once, after the candidate is frozen.** The judge reports 0 violations,
   and B-EN ≤10% and B-ES ≤10% hold, each over at least 100 lineages. M-EN and M-ES are reported
   with their bounds.
5. **Evidence.** No evidence becomes invalid: every new item exists at its path and line, and its
   text equals the source bytes.
6. **Review.** The results and limits are presented for an exact-commit Luna Latest review
   (`gpt-6-luna`) in an isolated workspace before any merge.

## DEV rounds and stop rule

- **DEV rounds.** At most three, on the development data only. A round may change only the closed
  lists, and only through an amendment committed with its reason before the next round runs. The
  author may inspect DEV freely. After each round the author records the judge result, the counts
  per language, and a DEV sample: one entering hit per lineage, up to 100 per language, seed 42063,
  with author notes. Author notes are never labels. They can trigger the early stop below, and they
  never count toward passing a gate.
- **Early stop.** After the last round used, if the judge shows any violation, or if the DEV sample
  shows more than 4 false-signal lineages in either language, the test set is never opened. H63
  stops.
- **Freeze.** The candidate commit, the judge and the packet builder are committed before the fresh
  sources are fetched. A test set viewed before the freeze is void.
- **Stop rule.** If any gate fails, H63 stops and is recorded and reverted, and the owner decides
  between a narrowed H63a and stopping. No exception is accepted without the owner.

## Fresh test set

- **Selection.** Chosen after Amendment H63-0 and before the candidate, without reading any file
  content, through the REST code search API in search order:
  - EN: `"#### Scenario:" "**THEN**" path:openspec/specs`, `"### Scenario:" "THEN" filename:spec.md`;
  - ES: `"#### Escenario:" filename:spec.md`, `"**CUANDO**" "**ENTONCES**" filename:spec.md`,
    `"#### Scenario:" "**ENTONCES**"`, `"### Escenario:" filename:spec.md`,
    `"**DADO**" "**ENTONCES**" filename:spec.md`, `"Escenario:" "ENTONCES" path:specs`.

  The queries carry no cue word, so selection is not tuned to the rule. The last three ES queries
  widen the Spanish selection (owner decision 2). They are fixed here and never adjusted after any
  result is seen.
- **Eligibility.** Public, non-fork, not archived, MIT or Apache-2.0. One repository per owner.
  Each is pinned to its default-branch head SHA.
- **Exclusions.** Every repository and owner in `fixtures/precision/*-sources.json` (including
  `h63-dev-sources.json` and `r52-dev-sources.json`), every root of the development data, and the
  pilot repository owner.
- **Size.** Up to 300 English and 600 Spanish repositories, taken in query order and then search
  order. The list is committed in `fixtures/precision/h63-sources.json`.
- **Opening.** The set is opened once. If either language has fewer than 100 lineages with an
  entering hit, its bound fails and H63 stops: the selection is not widened again. The wider
  Spanish selection adds data, not a weaker control; Spanish keeps the same bound and lineage floor
  ([constitution](../CONSTITUTION.md) §9).
- **Packet.** Built by `scripts/precision/exceptional-packet.ts`. It holds no engine output, key or
  hypothesis. Draw seed 42064 for B, 42065 for M.

## Labeling and adjudication

- **Labelers.** Two new agent sessions that did not write the rule, as in #52 (owner decision 5).
  Each labels every item independently and blind to engine output, the key, this hypothesis and
  the other's labels. Each reads every item in full and quotes its last line, which is checked
  against the packet.
- **Adjudication.** A third, independent agent session resolves every disagreement and every
  `unknown`, blind in the same way. The author never labels or adjudicates.
- **Audit.** The owner audits a sample.
- **Reporting.** EN and ES are reported separately.

## Synthetic twins

The 44 twins are original text written for this hypothesis. They contain no third-party text. The
test checks this two ways: against the SHA-256 of every cited intake line (`passageLineSha256`,
which stores hashes, never text) and against a few distinctive intake terms. Each twin pins:
- `status` and `evidence`: the E3.3 candidate outcome (line numbers as shown);
- `baseline`: the comparator outcome, checked today against 0.1.21;
- `findings`: every finding both engines must report, predicted unchanged and taken from 0.1.21.

`tests/precision-h63.test.ts` checks four things:
- every twin meets its comparator outcome and findings;
- EN and ES pairs pin the same outcome, only targets move, and only `missing` → `partial` or by
  appended evidence;
- the intake record holds its locators, licences and the two hashes from #63;
- with `SPECTORQUE_H63_CANDIDATE=1`, the candidate meets every twin. Today this fails on exactly
  the 14 targets, which is the red state.

A throwaway prototype of the definitions above, run only on the twins, reproduced all 44 pinned
outcomes. It is not committed, and it is not the candidate.

## Commands

```sh
npm run check
node --import tsx --test tests/precision-h63.test.ts
SPECTORQUE_H63_CANDIDATE=1 node --import tsx --test tests/precision-h63.test.ts
npm run corpus:report -- --baseline <B63>
node -e 'const r=require(process.argv[1]);let n=0,c=0;for(const o of r.observations)for(const u of o.units){n++;if(JSON.stringify(u.baseline)!==JSON.stringify(u.candidate))c++}console.log(n,c)' <report-dir>/report.json
npm run precision:replay -- synthetic --baseline <B63> --candidate HEAD
node --import tsx scripts/precision/exceptional-scenarios.ts synthetic --baseline <B63> --candidate HEAD --fixture fixtures/precision/h63-pairs.json
node --import tsx scripts/precision/exceptional-scenarios.ts scan --baseline <B63> --candidate HEAD --roots <roots.json> --out <operator-dir>
node --import tsx scripts/precision/exceptional-scenarios.ts worktree --baseline <B63> --candidate HEAD --root <pilot>
```

The 716 check prints `716 0` when every per-unit prediction is unchanged. On 2026-11-29, at
`ea001ef` compared with itself, it printed `716 0`. That run checks the tool, not a candidate.
`exceptional-scenarios.ts`, `exceptional-judge.ts` and `exceptional-packet.ts` follow the
`scenario-units.ts`, `scenario-judge.ts` and `scenario-packet.ts` pattern of H52c-a. They are
written and tested before the candidate, and their judge compares whole assessments. Across the 98b
boundary the comparator already carries codes, so no field is ignored.

## Known limits (counterfactual)

- A cue only in the outcome (`THEN an error is shown`), in an `AND` step or in a parent heading is
  not read.
- Scenarios without a scenario heading are not read. Neither are Spec Kit acceptance lists that
  state Given/When/Then on one numbered line, nor tables. Some of these already match the lexical
  `GIVEN … invalid` cue.
- Absence and default scenarios without a listed cue are missed, as the fourth sighting shows.
  `none`, `neither`, `sin` and `ninguno` were left out as too common.
- A negated cue (`WHEN the name is not invalid`) still counts. So does a cue in a generic title
  that also has a content word (`Scenario: Error page layout`). The fresh labels measure their
  natural rate.
- A bare step line must use an uppercase keyword, so Gherkin text with Title-case keywords and no
  list marker or markup (`When the session expires`) is not read. This mirrors H3 rule 5.
- The placeholder test also matches some text that is not a placeholder: generics
  (`List<String>`), HTML tags (`<br>`), reference links (`[text][ref]`) and bracketed CLI syntax
  (`[--port <n>]`), including inside code spans. A step containing any of these does not count.
- Observability is a closed deny list plus a length floor, not a semantic judgment. An outcome
  such as `THEN it fails` (2 words) is not counted, and an unlisted vague outcome is counted.
- The labelers and the adjudicator are agent sessions that may share one model family, as in #52.
  The owner accepted this as a known limit; the owner's sample audit is the only human check.

## Owner decisions (2026-11-29)

The owner settled the five open questions before any source was chosen. Each is already applied
in the sections above.

1. **Limit.** ≤10% per language for B-EN and B-ES. E3.3 can only reach `partial`, and 10% is the
   acceptance bound in the precision process.
2. **Spanish power.** The Spanish selection widens now, before the candidate: three more ES
   queries and a cap of 600 Spanish repositories (English stays at 300). If Spanish still has
   fewer than 100 lineages with an entering hit, B-ES fails and H63 stops (§9).
3. **Misses.** M-EN and M-ES are reported with their bounds and are not gated.
4. **Evidence line.** The scenario heading: it names the case and is one stable line per scenario.
5. **Reviewers.** Two new agent sessions label and an independent agent session adjudicates, as in
   #52. The owner audits a sample. The shared model family is a known limit.

## Amendments

### Amendment H63-0 (2026-12-03): revalidation on B63, before the selection and the candidate

**Status: recorded before the fresh sources are selected and before any candidate exists.** It
changes no definition, closed list, prediction, gate, threshold, query, cap or seed.

**B63 = `develop` at the merge of PR #185. SHA: `ef275c8059881a1e7c70d1738f5ff9f4a52f11e6`** (engine
0.1.25). The wave plan (#154) placed H63 after #152, so B63 also carries work the pre-registration did
not name: H153 (#153, Spec Kit command prompts are not discovered), the #130 change report and its
linear-time matcher fixes, H152a (#152, engine 0.1.24: E2.1 reads `DEBEN`, `DEBERÁ` and `DEBERÁN` on
lines with two or more obligatory modals) and H171a (#171, engine 0.1.25: the Spanish requirement IDs
`RF-` and `RNF-`). The candidate takes the next patch version, 0.1.26. The three pre-registration
commits were cherry-picked onto B63 without conflict.

1. **Twins: pass unchanged.** `node --import tsx --test tests/precision-h63.test.ts` on B63: 3 pass,
   1 skipped (the candidate test, behind `SPECTORQUE_H63_CANDIDATE`). Every twin meets its pinned
   comparator outcome and findings. No twin uses an `RF-`/`RNF-` ID or a Spanish plural or future
   modal, so H152a and H171a leave the twins' findings as pinned.
2. **E3.3 path: matches the [policy](#policy).** The `PRACTICES` entry for E3.3 has the same pattern
   and roles (its suggestion moved to the message catalog under 98b). The generic hit filter (minimum
   length, `NEEDS CLARIFICATION`, heading look-ahead), the `relevant` filter (role and
   `scope !== 'validation'`), the 4-item cap and the reason selection (`reason.signals-found` with
   hits, `reason.no-evidence` without) are unchanged. H153 changes which files are discovered and the
   fence fix changes which lines are fenced; both act before `relevant`, identically in both arms.
3. **Historical: `716 0`.** `npm run corpus:report -- --baseline ea001ef` with HEAD at B63, then the
   [716 check](#commands): `716 0`. 98b, #130, #94, H153, H152a and H171a left the historical
   predictions unchanged.
4. **No status differs**, so no definition, prediction or twin is updated and no owner decision is
   needed.

**Selection script.** The selection in [Fresh test set](#fresh-test-set) is run by
`scripts/precision/h63-sources.ts`, committed before it runs. It reads repository metadata and
code-search hits (repository names and paths), never file content. It walks each query's results in
search order, assigns each kept repository the language of its query, and stops a language at its cap
(300 EN, 600 ES). The pilot repository owner is the maintainer, as in H94, H152a and H171a. Every
repository and owner in an earlier `fixtures/precision/*-sources.json` file (including
`h63-dev-sources.json` and `r52-dev-sources.json`) is excluded, which covers the development roots.
A short language is recorded, not refilled.

**Power before the candidate.** The [opening](#fresh-test-set) rule needs at least 100 Spanish
lineages with an entering hit. Each kept repository is one lineage at most, because selection keeps one
repository per owner. So if the Spanish selection keeps fewer than 100 repositories, B-ES cannot hold
whatever the candidate does. In that case H63 stops here under the stop rule and §9, before any file
content is fetched, any candidate is built or any label is drawn. This reads only the selection's own
counts.

### Amendment H63-1 (2026-12-03): stop, the Spanish selection cannot reach 100 lineages

**Status: recorded after the selection and before any file content is fetched, any candidate is built
or any label is drawn.** It changes no definition, list, prediction, gate, threshold, query, cap or
seed.

**Selection** (`fixtures/precision/h63-sources.json`, selected with the script frozen in `86128a9`,
committed in `95557d8`). 0 incomplete result pages, 0 metadata failures.

| Lang. | Query | Code results | Seen | Kept |
|---|---|---:|---:|---:|
| EN | `"#### Scenario:" "**THEN**" path:openspec/specs` | 170,752 | 1,000 | 232 |
| EN | `"### Scenario:" "THEN" filename:spec.md` | 862,208 | 327 | 68 (cap reached) |
| ES | `"#### Escenario:" filename:spec.md` | 450 | 450 | 7 |
| ES | `"**CUANDO**" "**ENTONCES**" filename:spec.md` | 3,208 | 1,000 | 19 |
| ES | `"#### Scenario:" "**ENTONCES**"` | 734 | 734 | 2 |
| ES | `"### Escenario:" filename:spec.md` | 485 | 485 | 0 |
| ES | `"**DADO**" "**ENTONCES**" filename:spec.md` | 3,100 | 1,000 | 0 |
| ES | `"Escenario:" "ENTONCES" path:specs` | 533 | 533 | 6 |

EN keeps 300 of 300 (225 MIT, 75 Apache-2.0). **ES keeps 34 of 600** (33 MIT, 1 Apache-2.0), from 34
owners. Across both languages, 808 repositories seen were ineligible (licence, fork, archived or
private), 60 were earlier sources or their owners, and 26 had an owner already kept. Code search
returns at most 1,000 results per query. Three queries were read only to that limit (EN
`"#### Scenario:"`, ES `"**CUANDO**"` and ES `"**DADO**"`); the second EN query stopped at the cap.
Of 8,510 Spanish code results, 4,202 were seen. The frozen rule takes the queries as served and adds
none, so the Spanish count is a count of what code search serves, not of every public repository.

**Power.** One repository per owner makes each kept repository one lineage at most. With 34 Spanish
repositories, at most 34 Spanish lineages can have an entering hit, below the floor of 100. B-ES
therefore fails whatever the candidate does, and the [opening](#fresh-test-set) rule stops H63: the
selection is not widened again (owner decision 2, constitution §9).

**What was not done.** No fresh file was fetched or read, so neither language was measured. No
candidate, judge or packet builder was written, no DEV round ran, and no labeler or adjudicator
session was started. The English selection is recorded but never opened; any later attempt chooses its
own fresh set.
