# Precision decisions (#39, 2026-11-21)

Tracking: [#39](https://github.com/jayanez/spec-torque/issues/39). Method and
pre-registration: [precision replay](precision-replay.md). The comparator is
engine 0.1.4 at `865af59`, which was also live `develop` when the work started.

All counts below are measurements, from runs on this branch. The text says
explicitly where something is a hypothesis or a provisional judgment. Agent review
here means a single provisional reviewer (this session), not independent labels.
Restricted roots (personal and corporate) were scanned with the owner's
authorization. Their aggregates are held locally pending release approval, so this
page reports only whether each gate condition held for them.

## 1. Detector rule

### H1: fence pairing — **stop**

| Measure | 0.1.4 | H1 candidate |
|---|---:|---:|
| Synthetic E1.4 FP, fence-mismatch, EN / ES | 5 / 4 | 0 / 0 |
| Synthetic regressions | — | 0 |
| Historical predictions changed (716) | — | 0 |
| Natural lines admitted inside an oracle fence (18 roots, 344 documents) | 0 | 0 |

The failure did not occur in any natural root, so gate condition 1 failed. The
candidate (`d3afc42`) was reverted (`63e2f8d`). The synthetic suite still
documents the failure.

### H2 / H2a: mentioned modal words — **iterate**

H2 was pre-registered after the H1 scans showed quoted-only modal admissions in
several repositories. An independent code review then found an inch-mark false
negative before any decision, and H2a amended the policy (`78b9643`) before it was
re-measured. The candidate is at `src/core/analyze.ts` (`mentioned`), engine
0.1.5.

**Synthetic results** (constructed references, 90 targets):

| Language | E1.4 TP | E1.4 FP | Regressions |
|---|---|---|---|
| EN | 23 → 23 | 14 → 8 | 0 |
| ES | 19 → 19 | 13 → 6 | 0 |

**Historical controls:** all 716 predictions are unchanged. The three
supplemental controls contain no quotes or backticks.

**Development scan** (the three public roots seen before H2):
- 22 lines changed, all quoted-only.
- No finding changed on any other line, and no evidence became invalid.

**Confirmation scan** (12 MIT repositories from the external inventory, not used
to design H2):
- Population: 1,750 target documents and 1,102 lineages, across OpenSpec, Spec
  Kit, Spec Kitty, Kiro, BMAD, ZeeSpec and generic PRD.
- 130 E1.4 changes (95 distinct lines). Every change is quoted-only under the
  independent scanner, and every finding change is on those lines: 258 distinct
  findings removed and none added. The raw sum of 2,014 counts inherited
  instruction files once per feature.

A provisional agent review of the 95 distinct lines found:
- **Correct:** most are keyword mentions, EARS templates, quoted user input, error
  messages, ✅/❌ examples, or accounting terms (`Debe`/`Haber`) inside code.
- **False negatives (at least 3):**
  - Two requirements written inside a code span, of the form
    `` `saldoInicialBob DEBE ser "0.00"` ``.
  - One Spanish requirement whose code span opens on the previous line, so the
    line starts with a stray backtick and the span is paired wrongly.
- **Ambiguous (a few):** quoted invariants that the spec itself calls binding.

**Restricted roots** (license-limited public, personal and corporate): every
change was quoted-only, with no findings on other lines and no invalid evidence.

**Decision.** Gate conditions 1, 2 and 4 hold. Condition 3 does not hold strictly:
some confirmed changes are requirements, not mentions. H2a removes roughly 40–55%
of the synthetic E1.4 false positives without measured true-positive loss. On
natural sources, however, it trades many correct exclusions for a small number of
false negatives.

The decision is not to merge. The next iteration is H2b, pre-registered and
evaluated on a fresh, untouched set. Its candidate policies are:
- skip code-span pairing on lines with an odd number of backticks;
- count a code span as a mention only when its content is one or more bare modal
  keywords (for example `` `SHALL` ``/`` `MUST` ``), and keep sentence-length code
  spans as possible requirements.

H2a also changes one earlier contract: guillemets (`«…»`) now mark a mention
(`tests/normative.test.ts`). It stays on this branch only.

### H2b: keyword-only code spans — **iterate; a product issue is warranted**

H2b and its confirmation sources were frozen before the candidate existed:
- `a6bf858`: policy and the stricter condition 3;
- `bab658b`: 18 MIT or Apache-2.0 repositories, from owners not used before, chosen
  by path and license only;
- `bb8e185`: the candidate.

| Measure | 0.1.4 | H2b |
|---|---:|---:|
| Synthetic E1.4 FP, EN / ES (98 targets) | 16 / 15 | 9 / 7 |
| Synthetic E1.4 TP, EN / ES | 25 / 21 | 25 / 21 |
| Synthetic regressions | — | 0 |
| Historical predictions changed (716) | — | 0 |

**Confirmation set.**
- Population: 1,716 target documents and 855 lineages in six families: OpenSpec,
  Spec Kit, Spec Kitty, Kiro, BMAD and generic PRD. No qualifying ZeeSpec
  repository was found, and the set contains no Spanish modal lines.
- One feature was over the engine's analysis limit and was excluded from the
  feature-level diff.
- 95 admission and E1.4 changes, all quoted-only. No finding changed on other
  lines (115 distinct findings removed), and no evidence became invalid.

A provisional agent review of the 47 distinct changed lines found:
- **Mentions:** keyword mentions, the BCP 14 boilerplate, quotations of rules
  defined elsewhere, ✅/❌ examples, template questions and quoted UI or CLI
  messages.
- **One borderline case** violates the strict condition 3: `**FR1b:** System can
  detect …`. It is a requirement worded with "can", which is not a recognized modal,
  and its only modal sits inside a quoted example message. The E1.4 change is
  correct (the old decision was a false positive). However, the line is no longer
  admitted for the other requirement-based checks.

**Development sets** (public and external MIT):
- Three changes were reported outside the scanner's scope. All are quotations
  inside code spans, such as `` `warning("…coherence may be degraded")` ``, and
  all are mentions.
- The earlier H2a false negatives (code-span requirements and stray backticks) no
  longer change.

**Restricted roots:**
- Personal and corporate: every change was quoted-only, with no findings on other
  lines and no invalid evidence.
- License-limited public roots: fewer than five changes were outside the scanner's
  scope. They cannot be inspected without storing text, so they remain unverified.

**Decision.** Conditions 1, 2 and 4 hold. Condition 3 fails strictly on one
borderline line. The remaining gap is a separate, pre-existing limit: modal-less
requirement wording ("can", "puede" used as capability) is not admitted.

H2b is the first candidate that warrants a separate product issue, filed as a
provisional engineering change with these limits:
- no independent labels yet;
- Spanish evidence comes only from the development sets.

It is not merged. The owner approved the issue, filed as
[#51](https://github.com/jayanez/spec-torque/issues/51). The 18-repository set is now
development data, because the ablation was measured on it: the quotation part alone
excludes 46 of the 47 distinct lines, the code-span part alone 4, and 1 line needs
both.

**Downstream status (18-repository set, re-run with status transitions).** E1.2
moves from `partial` to `missing` in 8 features. No other practice changes status.

### H2b: Spanish confirmation — **criterion not met**

The sources were frozen at `bcc8536` before any file was read: 20 MIT or
Apache-2.0 repositories found by code search for `"DEBE"` by family path, with
every owner used earlier excluded. ZeeSpec again had no qualifying repository.

| Measure | Count |
|---|---:|
| Target documents / lineages | 2,227 / 2,089 |
| Candidate lines EN / ES / undetermined | 5,774 / 1,649 / 5,359 |
| Lines no longer admitted (none newly admitted) | 202 |
| Distinct changed lines, EN / ES | 148 / 13 |
| Changes outside the scanner's scope | 3 |
| Findings removed (none added) | 246 |
| Invalid evidence | 0 |

- **Spanish target missed.** Only 13 distinct Spanish lines changed, against the
  20 required, and 10 of them come from one repository. The Spanish criterion of
  #51 stays open.
- **Provisional review of the 13 Spanish lines** (this session, not independent):
  - 12 are mentions: quoted user descriptions in Spec Kit inputs, quoted UI
    messages in `THEN` steps, and a quoted NFR used as an example.
  - 1 is borderline under limit 2: a quoted "guiding principle" that the document
    states as its own rule.
- **Outside the scanner's scope.** All 3 are quotations inside code spans
  (exception text, CLI messages, a quoted contract), as in the earlier
  development sets. They are mentions.
- **Concentration.** 135 of the 161 distinct lines come from one English
  repository, so the English part of this set is dominated by one author.
- **Downstream status transitions.** E1.4 moves `partial→missing` in 21 features
  and `supported→unknown` in 10. E2.1 moves `partial→supported` in 11. I1.2 and
  I2.2 move `missing→unknown` in 10. None of these were adjudicated.

### H2b: second Spanish set — **fails on Spanish requirement IDs**

The first set fell short, so a second one was frozen at `6d325a6` before any file
was read: 16 MIT or Apache-2.0 repositories found by searching for `"DEBERÁ"`, with
every earlier repository and owner excluded.

| Measure | Count |
|---|---:|
| Target documents / lineages | 265 / 238 |
| Candidate lines EN / ES | 680 / 2,581 |
| Lines no longer admitted (none newly admitted) | 83 |
| Distinct changed lines, EN / ES | 3 / 80 |
| Spanish repositories / lineages with changes | 6 / 40 |
| Changes outside the scanner's scope | 1 |
| Findings removed (none added) | 100 |
| Invalid evidence | 0 |

Across both sets, 93 distinct Spanish lines changed, so the count requirement is
met. However, 67 of the 80 lines in this set come from one repository.

**Provisional review** (this session, not independent):
- **18 requirements wrongly excluded** (1 repository, 4 lineages). They have the form
  `- RF-58: EL SISTEMA no dejará … Usuario (fecha): «no debe haber …»`.
  - The requirement itself is worded in the future tense, which is not a
    recognized modal.
  - Its only recognized modal sits in a quoted user order.
  - `RF-` (the Spanish *requisito funcional*) is not a recognized requirement ID;
    only `FR`, `NFR` and `REQ` are.
- **Most of the rest are mentions:** quoted user orders cited as the origin of a
  decision, quoted UI messages, and Spanish text quoted in English scenarios.
- **The one change outside the scanner's scope** is a quoted banner inside a code
  span, which is a mention.

**Decision.** Condition 3 fails, and so does a zero-tolerance threshold. The gap
is not new: like limit 1 (modal-less wording), it comes from admission depending on
a modal or an English ID. H2b exposes it whenever the only modal is quoted.

A candidate fix is to recognize Spanish requirement IDs (`RF-`, `RNF-`). It needs
its own pre-registration (H2c) and must be measured on a set that has not been
seen. H2b stays unmerged.

### H2c: Spanish requirement IDs — **stop**

Pre-registered at `9e8d5d9`. The sources were frozen at `507b1c3` (17 repositories
found with `"RF-" "EL SISTEMA"`) and the synthetic twins at `7c79b6c`, both before
the candidate (`c309b98`, engine 0.1.6).

**Harness fix.** The probe's candidate-line tokens did not include `RF-`/`RNF-`. As
a result, isolation left those lines in place and they leaked into other lines'
predictions. The fix (`d371534`) makes the tokens a superset of both arms. It was committed before any
natural-source measurement.

| Gate | Result |
|---|---|
| 1. The 18 known false negatives are admitted again | holds (18 of 18) |
| 2. Every line newly admitted relative to H2b is a requirement (fresh set) | **fails** |
| 3. No H2b mention is re-admitted without an ID | holds (0 lines excluded, 0 quoted-only changes) |
| 4. No regressions in the historical predictions (716 unchanged), the synthetic suite (0 regressions; ES admission errors 13 → 11) or evidence (0 invalid) | holds |

The supplemental controls were not re-run, because they contain no `RF-`/`RNF-`
IDs.

**Fresh set.** 181 documents and 160 lineages. H2c newly admits 975 lines in 65
lineages.
- About 479 are requirement definitions, such as `| RF-01 | El sistema permite …`
  or `- **RNF-1 — Sin telemetría…**`.
- About 496 are cross-references to IDs:
  - task checkboxes (`… (RF-006)`);
  - traceability tables (`| 016-CHK-13 | 016-RF-11 | …`);
  - prose that cites a requirement (`Ver RF-99`, `(RF-183, RF-184)`).

A first-pass pattern did this split; it was not reviewed line by line. Downstream,
E1.4 moves `supported→partial` in 60 features, and I1.2 and I2.2 move
`missing→partial` in 57.

The development sets show the same split. The second Spanish set gains about
3,800 definitions and about 1,800 references.

**Decision.** Stop. The candidate is reverted. The cause is the existing admission
policy, not the Spanish IDs: any line that *contains* a requirement ID is admitted.
H2c makes this visible because Spanish specs cite `RF-` IDs densely. English `FR-`
references are admitted the same way today.

The next candidate, if pursued, would anchor admission to the ID's *defining
position*: line start, list item, bold label, or the first table cell. That
changes the contract for every ID, so it needs its own pre-registration and the
historical controls.

### H2d: ID admission anchored to the defining position — **iterate**

Pre-registered at `9f55152`. The sources were frozen at `6fd768e` (34 repositories,
`"FR-"` and `"RF-"` queries) and the synthetic twins at `3535208`, both before the
candidate (`38a1c09`, engine 0.1.6). The engine also recognizes `RF-`/`RNF-` IDs, as
in H2c.

| Gate | Result |
|---|---|
| 1. The 18 known false negatives are admitted | holds (18 of 18). The second Spanish set gains 3,975 lines, against 5,605 under H2c. |
| 2. Newly admitted lines are requirements (fresh set, all 30) | holds. All 30 are `RF-`/`RNF-` definitions, which happen to be in Portuguese. |
| 3. No requirement among the lines H2d stops admitting (100 of 238, seed 42039) | **fails strictly** |
| 4. Historical predictions (716 unchanged), synthetic suite (0 regressions), evidence (0 invalid) | holds |

On the synthetic suite, admission errors fall relative to H2b, from 15 to 12 in
EN and from 16 to 11 in ES.

**Fresh set.** 2,327 documents and 1,168 lineages, with no Spanish modal lines;
the `"RF-"` query mostly found non-Spanish projects. Relative to H2b, 30 lines are
newly admitted and 227 stop being admitted, and no evidence becomes invalid.

**Gate 3.** Most stopped lines only cite IDs: notes, review logs, traceability
lines, quoted user descriptions and "Touches FR-15" lists. However, 15 of the 238
lines (2 Spec Kitty repositories) are rows whose own ID is not recognized:
- constraints (`| C-003 | No credential appears in argv … |`);
- success criteria (`- **SC-002**: …`).

Before H2d they were admitted only because they cite an `FR-` ID later in the line.
At least the constraints are requirements.

**Decision.** Iterate. H2d removes the cross-reference false admissions that
stopped H2c, without measured loss on the historical controls. The remaining gap is
ID vocabulary. A next candidate (H2e) would add constraint and success-criterion
IDs (`C-`, `CON-`, `SC-`) in the defining position only. It would be
pre-registered and measured on a fresh set. The candidate stays on this branch,
unmerged.

### H2e: constraint IDs — **stop; the H2 family ends here**

Pre-registered at `62b5533` and `24d40a1` as the last H2 iteration. The sources
were frozen at `2f5b486` (19 repositories, `"C-001"` query) together with the
synthetic twins, both before the candidate (`d98ba50`, engine 0.1.7).

| Gate | Result |
|---|---|
| 1. The known `C-`/`CON-` constraint lines are admitted (H2d set) | holds (8 of 8) |
| 2. Newly admitted lines relative to H2d are requirements (fresh set, all 56) | **fails** |
| 3. Sample of lines no longer admitted relative to 0.1.4 | not reviewed, because gate 2 failed |
| 4. Historical (716 unchanged), synthetic (0 regressions against 0.1.4, H2b and H2d), evidence (0 invalid) | holds |

**Gate 2.** The 56 lines come from 3 repositories and 15 lineages. `C-` is not a
constraint prefix by convention. Besides real constraints (`C-001：本模块仅为
magicscript 语言服务，不得通用化…`), it labels:
- clarification questions (10 lines end in a question mark);
- observed risks and caveats (`C-004：…可能产生冲突`);
- change-log entries (`C-129 补全了…`).

On the H2d set, all 137 newly admitted lines are `C-` lines, and none are `CON-`.

**Decision.** Stop, and the candidate is reverted. Under the stop rule, there is no
H2f. The harness change that probes `C-`/`CON-` as candidate lines (a superset)
stays.

**Best candidate: H2d** (`38a1c09`, engine 0.1.6), with these known limits:
- requirements whose only ID is a constraint or success-criterion prefix (`C-`,
  `SC-`) and that have no modal are not admitted;
- future-tense requirements without a recognized ID are not admitted (a limit
  since before H2);
- quoted binding rules and modal-less ("can") requirements, carried over from H2b.

H2d goes to independent adjudication under
[precision adjudication](precision-adjudication.md). The owner fixes the threshold
before labeling and decides on the product change.

### H2d adjudication — **fails; the ID-anchoring rule is rejected**

Labels (2026-11-21) were assigned under the threshold fixed beforehand.
- Two blind agent reviewers and an agent adjudicator labeled 300 sampled lines. The
  reviewers saw only the lines, their context and a label guide.
- Agreement: Cohen's kappa 0.81 (271 of 300). The adjudicator resolved 29 lines.
- The labels and scoring script are held locally.

| Changes (H2d vs 0.1.4) | Lineages | With an error | Upper 95% bound | Threshold ≤ 5% |
|---|---:|---:|---:|---|
| Excluded, all packets | 93 | 42 | 54.2% | **fails** |
| Excluded, fresh set | 43 | 30 | 81.1% | **fails** |
| Excluded, development set | 47 | 12 | 38.1% | **fails** |
| Admitted, all packets | 61 | 1 | 7.5% | **fails** (sample size) |

**What H2d wrongly stops admitting.** Requirements that cite an ID without
starting with one:
- edge-case bullets (`- **Oversized batch**: … are rejected … (FR-013)`);
- numbered `Given/When/Then` acceptance scenarios that cite an FR;
- success criteria (`SC-…`);
- IDs with a project prefix (`AV-REQ-016`, `WS-REQ-010.AC-02`);
- table rows and domain rules in Portuguese.

**The provisional reviews were wrong.** This session's own sampled review had read
these lines as references, and so passed H2d gate 3. The independent labels
contradict it.

**Caveat.** The label guide counts acceptance scenarios and success criteria as
requirements, but the engine deliberately excludes plain `GIVEN`/`WHEN`/`THEN`
lines. Part of the measured error therefore comes from that difference in
definitions, not only from the rule.

**Decision.** H2d is not merged, and the defining-position rule is rejected.
- In practice, a line that contains an ID is a better admission signal than its
  position.
- The H2c problem (cross-references admitted) is real but smaller than the cost of
  anchoring.
- H2b's mention rule has not itself been adjudicated with independent labels.
  The remaining candidate for #51 is H2b alone, which needs its own packets.

### H2b adjudication — **fails; no H2 candidate passes**

Labels (2026-11-21) were assigned with the same method and threshold as H2d.
- Two blind agent reviewers labeled all 291 distinct lines that H2b stops
  admitting: 47 from the 18-repository set, 161 from the first Spanish set and 83
  from the second.
- Reviewer A omitted one item. Cohen's kappa was 0.70.

The adjudicator was not run. Lines that **both** reviewers labeled `requirement`
already give a lower bound on the errors, and adjudication could only add more.

| Set | Lineages | Errors (agreed only) | Upper 95% bound (at least) |
|---|---:|---:|---:|
| 18 repositories | 26 | 4 | 31.8% |
| First Spanish set | 149 | 17 | 16.6% |
| Second Spanish set | 40 | 9 | 36.0% |
| All | 215 | 30 | 18.4% |

**What H2b wrongly stops admitting.** The lines state their own rule without a
recognized modal, and their only modal is quoted:
- imperative task and constraint bullets (`- Reuse … exactly -- no second …
  implementation`);
- negative constraints (`- No schema/model change …`);
- `THEN` steps that quote a UI message but also require behaviour (`… y no se
  encola nada`);
- table rows describing required build failures;
- capability-worded requirements (`FR1b`).

The previous decision on 0.1.4 was not correct for these lines either. It
admitted them and counted the quoted modal as normative usage. H2b turns that
false E1.4 positive into a false negative on admission.

**Decision for #51.** No H2 candidate meets the threshold.
- Recognizing mentions is necessary but not sufficient. Admission also needs to
  recognize modal-less requirement wording: imperatives, negative constraints and
  the future tense.
- That is a different and larger problem, a requirement-sentence classifier,
  beyond one bounded deterministic rule.
- The engine stays at 0.1.4 behaviour on `develop`. Every candidate stays
  unmerged, and #51 should be closed or re-scoped by the owner.

**Process lesson.** This session's provisional reviews (the rule author's) passed
H2b condition 3 with one borderline line and H2d gate 3. Independent labels found
error rates far above 5% for both. In the future, provisional reviews by the
rule's author should not count towards any gate.

The adjudication packets for all three sets (`scripts/precision/adjudication-packet.ts`,
protocol in [precision adjudication](precision-adjudication.md)) are built and
held locally. They await two independent reviewers and the owner's threshold.

## 2. Feedback workflow (F1) — **keep, unchanged**

No new evidence was gathered on feedback in this session.
- Feedback stays opt-in, local, inspectable, deletable and replayable.
- A user accepting a suggestion is not a correctness label.
- The replay harness here adds what F1 needs to compare revisions: case IDs,
  input, policy and engine hashes, and per-arm decisions.

## 3. Optional linguistic assistance (F2) — **iterate, stays gated**

**Design.** Candidate-span classification replaces free generation:
- The engine proposes the modal spans, each with exact offsets.
- The model only picks a class from a closed enum.
- Evidence is the span the engine proposed.

**Setup.**
- 48 balanced synthetic probes, frozen first (`03f46d5`).
- Local Ollama 0.40.16 on loopback; `qwen3.5:9b` with digest `d63f830f28d5`,
  quantized NVFP4 on MLX; three seeds; temperature 0.
- This runner has no grammar support. The fallback validates the enum and the
  candidate IDs locally, and any other answer counts as unresolved.
- The first fallback run was invalid because the model echoed the schema, so the
  prompt now shows an answer shape (`4f88efe`).

**Strict correctness** (positives need exact evidence; unknown references need an
abstention):

| Arm | Positive | Negative | Unknown | All |
|---|---:|---:|---:|---:|
| D: deterministic, H2a | 16/16 | 7/16 | 0/16 | 23/48 (47.9%) |
| M: local model | 15/16 | 13/16 | 0/16 | 28/48 (58.3%) |

**Findings.**
- M classified every response validly and all three seeds agreed every time. At
  temperature 0, extra seeds add nothing.
- M never abstained: on unknown probes it chose permission or possibility.
- Its errors are Spanish:
  - `PUEDEN` permission read as possibility;
  - quoted error text read as an obligation;
  - `debe de` conjecture read as an obligation.

**Sampled self-consistency.** The second run used 5 samples at temperature 0.7
(`seeds 42039–42043`); M abstains when the samples disagree. D is now the H2b engine.

| Arm | Positive | Negative | Unknown | All |
|---|---:|---:|---:|---:|
| D: deterministic, H2b | 16/16 | 5/16 | 0/16 | 21/48 (43.8%) |
| M: sampled, k = 5 | 13/16 | 13/16 | 7/16 | 33/48 (68.8%) |

Samples disagreed on 12 of 48 probes. Disagreement produced 7 of the 16 correct
abstentions, but also cost 3 positives. The two runs used different D arms
(H2a, then H2b), so compare each M row with its own D row.

**Decision.** M meets the nominal +3 pp gate, with no loss on unknowns. Deterministic sampling at temperature 0 failed the design aim of abstention; sampled
self-consistency recovers part of it (7/16) at a cost to positives (13/16), and the evidence is synthetic only (n = 48).
It is not enabled.

**Next steps.**
- Calibrate abstention with sampled self-consistency at temperature above 0.
- Add a second local model with an explicit download approval.

Restricted-data inference stays local, and its model policy is the operator's
decision.

## 4. Document clarification — **not run**

Clarification quality remains a separate experiment. No clarification output was
produced or evaluated here.

## 5. Requirement-line classification (#52) — baseline measured

Definition, gate and splits are in [requirement classification](requirement-classification.md).
Labels come from two blind agent reviewers and an agent adjudicator; the rule's author did not
label. Public sources only; packets and labels stay local.

| Set | Items | Lineages | Kappa | Admitted lines wrong (precision) | Missed requirements (recall) |
|---|---|---|---|---|---|
| DEV | 300 | 128 | 0.77 | 5 of 37 lineages, upper bound 26.3% | 24 of 54, upper bound 56.5% |
| T1 | 879 | 331 | 0.89 | 12 of 70 lineages, upper bound 26.3% | 62 of 110, upper bound 64.4% |

Engine 0.1.4 on the adjudicated labels (limits 5% and 5%): it admits too many non-requirements
and misses about half of the requirement lines. The acceptance bound has no population because
0.1.4 never tags `acceptance`. The labels are 32% requirement, 18% acceptance and 50% other on
T1. The samples are almost entirely English (the lines with a Spanish modal are under 2%), so
these results do not speak for Spanish.

Two corrections were made before any candidate existed, both recorded here:
- **Label guide.** The first blind pass disagreed mostly on scenario lines that contain a modal
  (kappa 0.77 on DEV). The owner decided they are `requirement`; the guide was clarified and the
  50 affected DEV items and the disputed T1 items were adjudicated under the clarified rule.
- **T1 sampling.** The first T1 sample (600 lines, capped per repository) had 79 lineages with a
  requirement, below the 100-lineage minimum, so even a perfect classifier could not pass. T1
  was widened with 279 further lines, one per lineage, to 879 items over 331 of the 332 lineages
  in the T1 sources. T2 has only 189 lineages in total, so its bounds may not reach 100
  requirement lineages; that is recorded before Phase B is run.

<a id="h3-dev"></a>
### H3 (deterministic line grammar) on DEV

Counts only; the labeled lines stay local. DEV has 54 lineages with a requirement, below the
100-lineage minimum, so these bounds are for iteration and cannot pass.

| Arm | Admitted lines wrong (precision) | Missed requirements (recall) | Acceptance tags wrong |
|---|---|---|---|
| 0.1.4 | 5 of 37 lineages, upper bound 26.3% | 24 of 54, upper bound 56.5% | no population |
| H3 round 0 | 8 of 46, upper bound 29.2% | 20 of 54, upper bound 49.1% | 4 of 39, upper bound 22.0% |
| H3 round 1 (frozen) | 2 of 39, upper bound 15.3% | 21 of 54, upper bound 51.0% | 3 of 38, upper bound 19.2% |

Round 1 only narrowed rules (innermost requirements heading, quoted subjects, bare step openers). Of
the 31 requirement lines the grammar still misses, most are outside what a line grammar with
English and Spanish rules can reach: Portuguese modals, wrapped continuation lines, table rows and
noun-phrase bullets under a requirement heading. Lowercase prose modals account for the remaining
admission errors. Synthetic replay against `d06c023`: 0 regressions, and every constructed
`requirement-wording`, `section-context`, `acceptance` and `non-requirement` target reads as
expected. Historical controls: 0 of 716 predictions changed.

### H3 — **fail** (T1, scored once)

Engine at freeze commit `585a4a5` (engine sources as in `dbdb24c`), T1 packet of 879 lines over 331
lineages, scored after the freeze commit. The labeled lines were not read for error analysis.

| Bound | Lineages | Errors | Upper 95% | Limit | Baseline 0.1.4 |
|---|---|---|---|---|---|
| Precision | 76 | 15 | 28.8% | 5% | 26.3% |
| Recall | 110 | 59 | 61.8% | 5% | 64.4% |
| Acceptance | 88 | 15 | 25.0% | 10% | no population |

Precision and acceptance also have fewer than 100 lineages. The grammar admits 76 requirement
lineages against 70 for 0.1.4, so it changes recall by 2.6 points and does not improve precision.
Score output SHA-256 `21bb5c08e4e5810da21571674f3f2b85796af5df49142879ab6bc2d99df9c80b`,
predictions `9ae947f5ed74a438198dd279e9dae6a1c4884437ee7b8483bf32074852fbcd13`. Per the stop
rules, T1 is not retried. Phase B (local-model classifier, H4) needs its own plan approval; the
engine stays at 0.1.4.

### H4 (local-model line classifier) on DEV — **fails the early stop; T2 and T2b not opened**

Model `qwen3.5:9b` (Ollama 0.40.16, digest `d63f830f28d5`), loopback, 5 samples at temperature 0.7,
seeds 42039–42043, at least 4 of 5 must agree, otherwise `unknown` (scored as `other`). This runner
returns "structured output is unavailable", so the closed enum is requested in the prompt and
validated locally. The structure pre-filter settled 4 of the 300 DEV lines, so 296 lines were
asked per round (1,480 calls); every call produced a valid or `unknown` answer with 0 server errors.
About 1.4 to 1.6 s per line asked, so about 7 minutes per round. Counts only.

| Round | Prompt change | Admitted wrong (lineages of 34 to 40) | Missed requirements (of 54) | Acceptance tags wrong | Abstentions |
|---|---|---|---|---|---|
| 1 | guide v2 plus its examples (prompt at `3c21071`) | 2, upper 17.4% | 30, upper 67.1% | 11 of 39 | 40 |
| 2 | modal rule first | 3, upper 19.2% | 23, upper 54.7% | 6 of 45 | 11 |
| 3 | items under requirement headings | 7, upper 30.4% | 21, upper 51.0% | 9 of 47 | 11 |

All three rounds ran after the pre-registration commit `94fe6fd` and count toward the 3-round cap;
round 1 used the prompt as committed in `3c21071`, and rounds 2 and 3 are commits `d4a3577` and
`c6293ad`. The pre-registered early stop needs at most 2 admitted-wrong and at most 3 missed lineages after the
last round; round 3 has 7 and 21, and the best round has 3 and 23. H4 therefore fails on DEV and
the engine stays at 0.1.4. Compare H3 on the same DEV set: 2 and 21.

What the model gets wrong: it labels `WHEN … THEN … SHALL` steps as `acceptance` although the guide
makes them requirements (17 of 96 requirement lines in round 1, 2 after the modal rule was moved
first), and it reads table rows, noun-phrase bullets, wrapped lines and Portuguese modals as `other`
(22 in round 2). Widening the rule for items under requirement headings (round 3) traded precision for
recall and did not help.

Status of T2 and T2b: T2 (189 lineages) and T2b (716 lineages, 28 repositories, frozen in
`fixtures/precision/r52-t2b-sources.json` before any H4 code) were never scored. A blind prose packet
of 900 lines over 655 lineages was built and labeled by two Sonnet reviewers; it was not adjudicated
and stays local and unopened. No second model is installed locally (only `qwen3.5:9b`), so no M2 arm
was run; none was downloaded.

## Tooling assessment

[NVIDIA Model Optimizer](https://github.com/NVIDIA/Model-Optimizer) quantizes,
prunes, distills and sparsifies models, and adds speculative decoding, for
deployment through TensorRT-LLM, vLLM or SGLang on NVIDIA GPUs (CUDA, Linux).

It does not address the bottlenecks measured here:
- missing abstention;
- reference quality;
- deterministic mention rules.

Distillation is model training, which V1 excludes. The current workstation runs
MLX, not CUDA. It could matter later, for example to serve a quantized local model
on NVIDIA hardware for restricted data, once F2 shows a stable advantage.

## Reproduce

```sh
node --import tsx scripts/precision/replay.ts synthetic --baseline 865af59 --candidate HEAD
npm run corpus:report -- --baseline 865af59 --labels fixtures/calibration/agent-reviews.json
node --import tsx scripts/precision/replay.ts scan --baseline 865af59 --candidate HEAD --roots <roots.json> [--out <dir>]
node --import tsx scripts/precision/assist-trial.ts --model <local model> --seeds 3 [--no-format]
node --import tsx scripts/precision/audit-denominators.ts --fixture <f.jsonl> --results <r.jsonl>
```

The public roots file lists repositories and pinned SHAs. The external inventory's
non-MIT and unconfirmed-license sources were scanned only as restricted, so none of
their text was stored. None of their text is copied into the corpus.

### H3: requirement definitions in defining positions — **iterate (owner decision)**

Tracking: [#83](https://github.com/jayanez/spec-torque/issues/83).
- Pre-registered at `7eeefa0`.
- The sources (8 repositories, `"### REQ-001"` and `"**REQ-001"` queries) and the
  synthetic twins were frozen at `31f16af`.
- The twin for mentions was amended at `57f87ac`, before the candidate existed,
  because it contradicted the frozen policy.
- Candidate: `6a33bee`, engine 0.1.8.

| Gate | Result |
|---|---|
| 1. Synthetic twins (14 EN/ES) and existing minimal pairs | holds: 14 of 14 (0.1.4 meets 8), and no admission, E1.4 or E1.2 change in the minimal pairs |
| 2. 716 historical predictions | holds: 0 changed |
| 3. Fresh set review | **fails on added findings** |
| 4. Evidence | holds: no evidence changes in the minimal pairs |

**Fresh set.** The candidate was compared with 0.1.4 across 1,369 Spec Kit features
in 8 roots, 4 of which contribute changes. It:
- removes 2,227 I1.2/I2.3 findings: 1,086 missing identifiers, 994 duplicates and
  147 unresolved references;
- adds 431 duplicates.

**Gate 3, added findings.** Provisional review of 100 added findings, seed 42039:
- 75 are traceability table rows whose first cell restates an ID already defined
  by a heading (`| REQ-005 | T4 | S6 | INV-005 |`);
- 10 are dotted sub-requirements (`- REQ-2.1: …`) read as their parent `REQ-2`;
- 15 are other cases: prose lines that begin with a cited ID, and a few real
  restatements.

Most added findings are therefore false. **Removed findings**, provisional review
of 100: they are predominantly mentions that were counted as duplicates and body
lines under a defining heading. No lost true problem was identified, but the full
labelled review was not completed because gate 3 had already failed.

**Decision.** The candidate stays on its branch, unmerged. The failing
constructions are first-cell table IDs and dotted sub-IDs. The owner decides
between:
- **H3a**: exclude table cells from defining positions, and stop an ID at a
  following `.digit`. Pre-register it, freeze new twins and select a fresh set
  before the candidate.
- stopping H3.

### H3a: no table-cell definitions, dotted IDs end before `.digit` — **stop; best candidate to adjudication (owner decision)**

- Pre-registered at `0903db2`.
- The sources (8 repositories, `"### FR-001"` and `"| REQ-001 |"` queries) and 20
  twins were frozen at `5244317`.
- Candidate: `7a476d1`, engine 0.1.9.

| Gate | Result |
|---|---|
| 1. Twins (20 EN/ES) and existing minimal pairs | holds: 20 of 20 (0.1.4 meets 8, H3 meets 14), and no admission, E1.4 or E1.2 change |
| 2. 716 historical predictions | holds: 0 changed |
| 3. Fresh set and H3 development set | **fails on added findings** |
| 4. Evidence | holds |

**Fresh set.** 192 features in 8 roots: 204 findings are removed and 12 added.
- Removed: 192 duplicates, 10 missing identifiers and 2 unresolved references.
  Provisional review of a sample of 100 (seed 42039): the removed duplicates are
  mid-line mentions, checklist citations and repeated mentions of an ID already
  defined in a list or table. No lost true problem was identified.
- Added: all 12 duplicates are restatements, not real duplicates. There are two
  kinds:
  - a hard-wrapped continuation line that starts with the ID (`   FR-010.`);
  - a list item that restates the ID in another spec-role document of the
    feature (`requirements.md` traceability lists, `spec-compact.md`, PR
    descriptions classified as spec).

**H3 development set.** 1,369 features: 2,487 findings removed and 81 added, down
from 431 added under H3. The added findings fall into the same two kinds.

**Pilot repository (development data, all 83 features).** 975 of 1,269 I1.2/I2.3
findings are removed: 777 unresolved references, 141 duplicates and 57 missing
identifiers. 10 duplicates are added.

**Decision.** Stop under the H3a stop rule. There is no H3b. H3a is the best
candidate. It goes to independent adjudication under
[precision adjudication](precision-adjudication.md), with these known limits:
- an ID restated as the first token of a list item, or of a wrapped line, in
  another spec-role document or later in the same one is counted as a second
  definition;
- spec-role classification of summary documents (compact specs, validation
  reports, PR descriptions) is unchanged and outside H3.

The owner decides on the product change after adjudication.

### H3a adjudication — **holds; proposed for merge with known limits**

The owner fixed the threshold on 2026-11-25 (`caba058`), before labeling: at most
2 of 100 sampled removed findings may be agreed true problems.

The packet was built at `156e895` from the H3a fresh-set scan: 100 removed
findings (seed 42039) and all 12 added ones, shuffled. Two independent agent
sessions labeled it separately. Neither saw engine output, the key, the code or
the other's labels.

| Direction | Agreed negative | Agreed positive | Disputed | Unknown |
|---|---|---|---|---|
| Removed (100) | 100 | 0 | 0 | 0 |
| Added (12) | 12 | 0 | 0 | 0 |

- **Removed:** 0 of 100 are true problems, within the threshold. Reviewers
  described the removed duplicates as the only definition of the ID, or as lines
  that cite, restate or trace it: wrapped continuations, checklist ranges,
  traceability cells, assumptions, plan steps and test descriptions. The 4
  missing-identifier items sit under an enclosing ID heading; one of them rests
  on an inference beyond the context window. The single unresolved reference has
  a visible heading definition.
- **Added:** all 12 are false duplicates, which confirms the known limit.

**Limits of this adjudication.**
- Both reviewers are sessions of the same model family; calibrating an
  alternative second reviewer is tracked in #65.
- The packet shows three lines of context and at most 8 same-ID occurrences.

**Decision.** Propose H3a (engine 0.1.9) for merge. The known limits are recorded
in the H3a entry above. The owner decides at review.

### H5: hard-wrapped continuations join their item or paragraph — **holds; proposed for merge pending adjudication**

Tracking: [#78](https://github.com/jayanez/spec-torque/issues/78).
- Pre-registered at `62afcea`.
- The sources (8 repositories, `"- **FR-001"` and `"- REQ-001"` queries) and 16
  EN/ES twins were frozen at `7a4eb6e`.
- Candidate: `9336e2b`, engine 0.1.10. Comparator: 0.1.9 (`c3f79b0`).

| Gate | Result |
|---|---|
| 1. Twins (16 EN/ES), H3a twins and existing minimal pairs | holds: 16 of 16 (0.1.9 meets 10, failing exactly the 6 target cases); H3a twins 20 of 20; no admission, E1.4 or E1.2 change in the minimal pairs |
| 2. 716 historical predictions | holds: 0 changed, as predicted; artifact sets and unknown practices identical in all 36 cases |
| 3. Fresh set review | holds provisionally: 0 added; 37 of 38 removed findings are not true problems, 1 uncertain |
| 4. Evidence | holds: no evidence changes in the minimal pairs |

**Fresh set.** 167 Spec Kit features in 8 roots; changes in 13 features of 2 roots.
The candidate removes 38 I1.2 findings (36 missing identifiers, 2 duplicates) and
adds none. I2.3 findings do not change. One feature changes I1.2/I2.2 status.

**Gate 3, provisional review of all 38 removed findings** (this session, not
independent labels):
- 24 are wrapped continuation lines of a list item or paragraph that defines an ID
  (`- **FR-003**: … MUST be bounded, and` / `  the bound MUST be configurable …`),
  including one Spanish item.
- 2 duplicates are continuation lines that start by citing an ID
  (`  FR-015 holds in eight of ten discovery paths.`).
- 10 are wrapped lines of notes, open questions, clarifications or "Never" lists that
  cite the governing ID (`(FR-009)`, `(NFR-001)`), and 1 is a design note that "mechanically satisfies
  FR-006". They restate or explain a requirement; none states a new one.
- 1 is uncertain: a two-line paragraph whose first line states a rule
  (`The LLM response must be a valid SKILL.md.`) and whose second line cites
  `(see FR-006)`. A single-line version is identified under 0.1.9 too, because any
  ID on a line counts.

**Pilot repository (development data, all 83 features, committed `HEAD`, counts
only).** 40 of 304 I1.2/I2.3 findings are removed: 35 missing identifiers and 5
duplicates. None is added, and 5 features change I1.2/I2.2 status. The remaining
I1.2 missing-identifier findings are, by structure: 93 continuation lines of items
or paragraphs that carry no ID anywhere, 76 lines after a blank line, 36 list items
of their own and 6 table rows. 11 duplicates remain, none on an indented line.

**Known limits.**
- An ID cited anywhere in an item or paragraph identifies all its lines, as a
  mid-line mention already identifies its own line in 0.1.9.
- An unindented line that starts with an ID is still a definition, so a wrapped
  paragraph line such as `REQ-001 episodes already written.` without indentation
  still counts as a duplicate. This keeps one-requirement-per-line paragraphs.
- Other line-local rules are unchanged: a continuation that starts with a pronoun
  (`  that …`) can still get E1.3, and E1.2/E2.1 still read one physical line.

**Decision.** Propose H5 (engine 0.1.10) for merge after independent adjudication
of the removed findings. The owner fixes the threshold before labeling; the H3a
packet builder (`scripts/precision/definitions-packet.ts`) applies unchanged to
the H5 scan.


### H5 adjudication — **fails the threshold; continued as H5a (owner decision)**

The owner fixed the threshold on 2026-11-25 (`8131ae9`), before labeling: at most 2
of the 38 removed findings may be agreed true problems. Two independent agent
sessions labeled the full packet separately, without engine output, the key, the
provisional review or each other's labels.

| Removed (38) | Agreed negative | Agreed positive | Disputed | Unknown |
|---|---|---|---|---|
| Count | 31 | 3 | 4 | 0 |

Cohen's kappa 0.55.

- **Agreed positive (3), over the threshold.** Each is a prose paragraph or item
  that states its own rule, where the only ID in the unit is a citation:
  `The LLM response must be a valid SKILL.md. … (see FR-006)`; a design paragraph
  that "satisfies FR-006"; a conditional rule beside `(NFR-001)`. H5 counts the
  unit as identified because any ID in it counts.
- **Disputed (4).** Items of "Never" lists or notes that end with a trace tag
  (`(FR-009)`, `(FR-014)`, `(FR-020)`, "per FR-005"). One reviewer read the tag as
  the item's identifier; the other read it as a cross-reference.
- The 31 agreed negatives are continuations of items or paragraphs led by a
  defining ID, and the 2 duplicates.

**Failing construction.** Unit identification by a cited ID. All 7 positive or
disputed items fall in it, and none of the 31 agreed negatives depends on it.

**Decision.** The owner chose a narrowed H5a (a unit
counts as identified only when its first line has a defining ID, so citations no
longer identify wrapped lines), pre-registered as H5a below.

### H5a: only a unit's defining first line identifies its continuations — **holds; proposed for merge**

- Pre-registered at `4eb3108`, after the H5 adjudication failed.
- The sources (4 repositories, `"**NFR-001**"` query; `"- **REQ-001**"` had no
  eligible repository) and 22 EN/ES twins were frozen at `816fcf7`.
- Candidate: `81ed209`, engine 0.1.11 (0.1.10 is H6). Comparators: 0.1.9 (`c3f79b0`)
  and H5 (`9336e2b`).
- **Version at merge.** H5a lands before H6, so it ships as engine 0.1.10 (merged with
  `develop` after #95, product 0.2.3). The rules are those of `81ed209`; only the
  version string changes.

| Gate | Result |
|---|---|
| 1. Twins (22 EN/ES), H3a twins, minimal pairs | holds: 22 of 22 (0.1.9 meets 14, H5 meets 18, failing exactly the 4 cited-ID twins); H3a 20 of 20; minimal pairs unchanged |
| 2. 716 historical predictions | holds: 0 changed |
| 3. H5 development set | holds: all 7 adjudicated positive or disputed findings are kept. Relative to H5, 12 findings come back: those 7 and 5 the H5 reviewers agreed were false (notes and open questions that cite an ID) |
| 4. Fresh set and adjudication | holds: 0 findings added; 0 of 27 removed findings agreed true problems (threshold 2) |
| 5. Evidence | holds |

**H5 development set against 0.1.9.** 167 features: 26 findings removed (24
continuations of items led by a defining ID, and 2 duplicates), none added.

**Fresh set.** 109 Spec Kit features in 4 roots. 27 I1.2 missing-identifier
findings are removed, and none is added.

**Adjudication.** The threshold (at most 2 of 27 agreed positive) was confirmed
by the owner before labeling (`106c986`). The two H5 reviewer sessions labeled the
packet separately; having labeled the H5 packet before is a limit.

| Removed (27) | Agreed negative | Agreed positive | Disputed | Unknown |
|---|---|---|---|---|
| Count | 26 | 0 | 0 | 1 |

Cohen's kappa 1.00. Both reviewers marked one item `unknown`, because the wrapped
item's first line lay outside the six-line context. In the pinned source that line
is `- **FR-018**: Any authenticated user MUST …`, seven lines above. It is not a
true problem, and the threshold holds either way.

**Pilot repository (development data, all 83 features, committed `HEAD`, counts
only).** 34 of 304 I1.2/I2.3 findings are removed: 29 missing identifiers and 5
duplicates. None is added, and 5 features change I1.2/I2.2 status. H5 removed 40;
the 6 it no longer removes are units identified only by a cited ID.

**Known limits.**
- An unindented line led by an ID still starts its own requirement, so a wrapped
  paragraph line such as `REQ-001 episodes already written.` still counts as a
  duplicate.
- A wrapped item that cites its governing ID only in a trace tag is still reported
  as lacking an identifier. That is deliberate: such items were disputed.
- Other line-local rules (E1.2, E1.3, E2.1) still read one physical line.

**Decision.** Propose H5a (engine 0.1.10 at merge) for merge.

### H6: acceptance scenarios, validation tables and Spec Kit quickstart — **holds provisionally; E3.2 unconfirmed; proposed for merge pending adjudication**

Tracking: [#88](https://github.com/jayanez/spec-torque/issues/88).
- Pre-registered at `20d9a85`.
- The sources (5 repositories: `"SC-001: Given"` in `spec.md` filled 1 of 4,
  `"python3 -m pytest"` in `quickstart.md` filled 4), 16 EN/ES twins and the replay
  (`scripts/precision/verification.ts`) were frozen at `ec1fcca`.
- Candidate: `2cda71c`, engine 0.1.10. Comparator: 0.1.9 (`develop`, `c3f79b0`).
- **Version at merge.** H5a merged first as engine 0.1.10 (#96), so H6 ships as
  engine 0.1.11 with product 0.2.4. It was measured again against `develop` with
  H5a; see the H6 adjudication entry.
- **Rebase (owner decision, 2026-11-25, after both adjudications).** H6 was first
  built on H5 (engine 0.1.11, comparator 0.1.10 at `13cfd0d`). H5 failed its
  adjudication, so H6 was rebased onto `develop` unchanged except for the engine
  version. Every measurement below was repeated against 0.1.9 and is identical to
  the run against H5: the twins, the H3a twins, the minimal pairs, the 716
  predictions, the fresh-set totals with the same changed features and E3.1
  evidence lines, and the pilot totals. The H6 rules do not interact with H5's.

The replay discovers with the work-tree rule (basename only), as local analysis
does. GitHub import already matches every Markdown file under `specs/`, so it
already read `quickstart.md`.

| Gate | Result |
|---|---|
| 1. Twins (16 EN/ES), H3a twins, minimal pairs | holds: 16 of 16 (0.1.9 meets 8, failing exactly the 8 target cases); H3a 20 of 20; minimal pairs unchanged |
| 2. 716 historical predictions | holds: 0 changed; artifact sets and unknown practices identical in all 36 cases |
| 3. Fresh set | holds provisionally: nothing goes down; every new E3.1 and E3.4 evidence line is genuine; **no E3.2 change occurs, so the E3.2 rules are not confirmed on fresh data** |
| 4. Evidence | holds: no evidence changes in the minimal pairs |

**Fresh set.** 197 Spec Kit features in 5 roots; every change falls in one root
(132 features), and 129 `quickstart.md` files are added as context artifacts.
- Status: E3.1 `missing` → `partial` in 13 features, E3.4 in 2; no status and no
  dimension score goes down; 8 dimension scores go up.
- E3.1: all 13 first evidence lines are Spec Kit `**Acceptance Scenarios**:`
  blocks with numbered Given/When/Then scenarios. E3.4: both are a
  `## Definition of done` section of a `quickstart.md`.
- E3.2: no change. The features that gained a quickstart already had E3.2 from
  other documents, and no validation table row matched.
- Added findings, all on `quickstart.md` lines: 15 E2.1, 5 E1.3 and 1 E1.2. They
  are the line-local rules running on procedure text with a modal word
  (`Both must return … and **must not** make any POST`, `This single assertion
  *is* FR-039.`), the same kind they produce on any other context document. Most
  are not useful findings.

**Pilot repository (development data, all 83 features, committed `HEAD`, counts
only).** 57 `quickstart.md` files are added. E3.1 goes `missing` → `partial` in 59
features and E3.2 in 16; nothing goes down; 37 dimension scores go up. Added
findings: 5 E2.1 and fewer than 5 E1.3. After the candidate, E3.1 is `partial` in
68 features and `missing` in 15; E3.2 is `partial` in 18 and `missing` in 65,
including 47 that have a quickstart.

**Unpredicted result.** #88 assumed that the pilot quickstarts run `python3 -m
pytest`. A token count shows 1 of 57 does; 24 run `python3 -m unittest` and 43 run
`python3 scripts/…`. Neither is in the E3.2 vocabulary, which H6 did not change, so
the quickstart change moves E3.2 in far fewer pilot features than #88 expected. The
vocabulary was not widened after the fact.

**Known limits.**
- Indexing `quickstart.md` lets line-local rules (E1.2, E1.3, E2.1) report on its
  procedure text.
- The identifier cell of the validation-table rule is case-insensitive, so a cell
  such as `| utf-8 |` counts as an identifier when the row also names a test file.
- A one-line Given/When/Then counts for E3.1 whatever its role in the text.

**Decision.** Propose H6 (engine 0.1.10) for merge after independent adjudication
of the new E3 evidence; the owner fixes the threshold before labeling. The owner
also decides whether to pre-register an H6a for further runner vocabulary
(`python3 -m unittest`, script runners), with a fresh set chosen for it.


### H6 adjudication — **holds; proposed for merge with known limits**

The owner fixed the threshold on 2026-11-25 (`e81fcec`), before labeling: at most 1
of the 15 new evidence lines may be agreed not genuine or remain unknown. Two
independent agent sessions labeled the packet separately. They saw no engine
output, key, provisional review or each other's labels. The packet was built
before the rebase; its evidence lines are identical against 0.1.9.

| New evidence (15) | Agreed positive | Agreed negative | Disputed | Unknown |
|---|---|---|---|---|
| Count | 14 | 1 | 0 | 0 |

Cohen's kappa 1.00.

- Apart from one, the 13 E3.1 lines and 2 E3.4 lines are Spec Kit acceptance
  scenario blocks and quickstart "Definition of done" sections.
- The agreed negative is a spec-quality checklist item
  (`- [x] Requirements and acceptance scenarios are testable.`) in a
  `checklists/requirements.md` classified as spec. It names acceptance scenarios
  without stating one. This is added to the H6 known limits.

**Limits of this adjudication.** Both reviewers are sessions of the same model
family (#65). E3.2 had no new evidence on the fresh set, so the validation-table and
quickstart rules are not adjudicated on fresh data.

**Decision.** Propose H6 (engine 0.1.11 at merge) for merge, within the threshold. H6a
(runner vocabulary such as `python3 -m unittest`) follows, as decided.

### H6a: quickstart as validation evidence only, plus test runners — **holds; proposed for merge**

Tracking: [#88](https://github.com/jayanez/spec-torque/issues/88).
- Pre-registered at `97da6ce` (owner decision after H6).
- The sources (8 repositories, `"python3 -m unittest"` and `"go test ./..."` in
  `quickstart.md`) and 12 EN/ES twins were frozen at `61b379f`.
- Candidate: `7d56551`, engine 0.1.12, version 0.2.5. Comparator: 0.1.11 (`develop`,
  `56d4fea`).

| Gate | Result |
|---|---|
| 1. Twins (12 EN/ES), H6, H5a and H3a twins, minimal pairs | holds: 12 of 12 (0.1.11 meets 6, failing exactly the 6 target cases); H6 16/16, H5a 22/22, H3a 20/20; minimal pairs unchanged |
| 2. 716 historical predictions | holds: 0 changed; artifact sets and unknown practices identical |
| 3. H6 fresh set | holds: 21 findings removed, all on `quickstart.md` lines and exactly those H6 had added (15 E2.1, 5 E1.3, 1 E1.2); none added; E3.4 returns to `missing` in the 2 features where a quickstart "Definition of done" was its only evidence, as predicted |
| 4. H6a fresh set | nothing goes down; 3 quickstart E2.1 findings removed; E3.2 rises in 4 features. **Low power: only 5 Spec Kit features in the 8 roots, and all 4 gains come from one line** |
| 5. Evidence | holds |

**Fresh set.** Most repositories that a quickstart search finds are not Spec Kit
projects, so the 8 roots hold only 5 Spec Kit features. The 4 E3.2 gains share one
line, which every feature inherits from the root `CLAUDE.md`: `Run cross-validation
tests with: go test -tags compare_mergo ./pkg/merge/... -run CompareMergo -v`. It is
a real test command. No gain on the fresh set comes from a quickstart.

**Pilot repository (development data, all 83 features, committed `HEAD`, counts
only).** E3.2 goes `missing` → `partial` in 32 features, and nothing goes down.
The 6 findings on quickstart lines (5 E2.1, fewer than 5 E1.3) are removed, and
none is added. After the candidate, E3.2 is `partial` in 50 features and
`missing` in 33 (16 of those have a quickstart).

**Known limits.**
- Generic script runs (`python3 scripts/…`) do not count, by design.
- The runner vocabulary is substring-based, like the existing `pytest` and
  `npm test` terms.
- The runner terms reach every document role, not only the quickstart.

**Second fresh set (amendment H6a-2).** 481 Spec Kit features in 8 roots:
- E3.2 rises in 36 features.
- 116 findings on `quickstart.md` lines are removed (111 E2.1, 4 E1.3, 1 E1.2), and
  none is added. 3 open decisions written in quickstarts are no longer counted.
- In 11 cases another practice drops to `missing` because a quickstart was its only
  evidence (E3.3 2, P1.4 4, E1.1 1, P2.5 1, I1.3 3). That direction was predicted.
  6 dimension scores go down as a result, which the pre-registration did not state
  explicitly.

**Adjudication.** The owner fixed the threshold before selection: at most 2 of up to
30 lines agreed not genuine or unknown. The packet holds all 28 distinct new E3.2
evidence lines. Two new blind agent sessions labeled it separately: 27 are agreed
genuine and 1 is disputed. The disputed line is a checked task to rewrite named
Ginkgo test files. One reviewer read it as an implementation task, the other as a
test reference. Counted against the threshold, it still passes: 1 ≤ 2.

**Decision.** Propose H6a (engine 0.1.12, version 0.2.5) for merge.

### H8: plan-local `R-n` labels are not requirement references — **holds; proposed for merge**

Tracking: [#80](https://github.com/jayanez/spec-torque/issues/80).
- Pre-registered at `ce11cce`.
- The sources (8 repositories: `"R-001" path:specs` in `plan.md` and `"R-1" path:specs`
  in `tasks.md`) and 10 EN/ES twins were frozen at `067cc80`.
- Candidate: `1a1f4a5`, engine 0.1.13, version 0.2.6. Comparator: 0.1.12 (`develop`,
  `3a888f0`).
- The H3 replay script now also compares the I2.3, C1.3 and C2.3 statuses and lists
  status-only changes in its detail file. A rerun of an earlier scan can therefore
  report more status changes than the recorded totals; its findings are unchanged.

| Gate | Result |
|---|---|
| 1. Twins (10 EN/ES), H6a, H6, H5a and H3a twins, minimal pairs | holds: 10 of 10 (0.1.12 meets the 4 controls and fails exactly the 6 target cases); H6a 12/12, H6 16/16, H5a 22/22, H3a 20/20; minimal pairs 0 changed rows |
| 2. 716 historical predictions | holds: 0 observations and 0 metric groups changed (`corpus:report -- --baseline origin/develop`) |
| 3. Fresh set | holds: 557 findings removed, all I2.3 "Reference R-n has no definition" in features whose specification has no `R-n` token; none added; 11 status changes in 4 features, all `partial` → `missing` (I2.3 3, C1.3 4, C2.3 4) |
| 4. Adjudication | holds: 0 of 100 removed findings agreed positive (threshold 2) |
| 5. Evidence | holds: no evidence is added; removed traceability edges and findings only |

**Fresh set.** 557 Spec Kit features in 8 roots. The 557 removed findings come from
6 repositories, 53 features and 476 distinct lines, on `plan.md`, `tasks.md` and
other plan- or tasks-role documents. Two repositories had none.

**Adjudication.** The owner fixed the threshold before the packet was drawn
(`1633d19`): at most 2 of 100 agreed positive, disputed items counted against it.
The packet (`45319b9`) holds 100 of the 557 removed findings (seed 42039), with six
lines of context and the label's occurrences across the feature's Markdown
documents. Two new blind agent sessions labeled it separately.

| Removed (100) | Agreed negative | Agreed positive | Disputed | Unknown |
|---|---|---|---|---|
| Count | 100 | 0 | 0 | 0 |

Raw agreement is 100/100; Cohen's kappa is undefined because neither reviewer used a
second label. The reviewers read the labels as research decisions (`R-1:` headings
in `research.md` or the plan's Phase 0), the plan's own risk and test tables, and
numbered steps. One reviewer gave templated reasons (14 distinct for 100 items);
both reviewers are agent sessions of one model family, which is a limit.

**Pilot repository (development data, 86 open features, work tree, counts only).**
10 I2.3 findings are removed, all `R-n` labels in one feature's plan and tasks, and
none is added. 10 traceability edges are removed. No practice status or dimension
score changes.

**Known limits.**
- The family test is feature-wide, not per label. A specification that numbers its
  risks or research items `R-1` makes every plan-local `R-n` label a reference
  again, so those labels stay reported.
- Any `R-n` token on a specification line counts, including fenced examples and
  HTML comments. That keeps findings rather than hiding them.
- A plan that cites an undefined `R-n` requirement while the specification uses only
  `FR-` IDs is no longer reported. The fresh-set adjudication found no such case.
- The P1.3 catalog pattern (`[A-Z]{1,8}-\d+` near a dependency word) still reads a
  plan-local `R-n` as dependency-traceability evidence. P1.3 is outside the frozen
  I2.3/C1.3/C2.3 scope.

**Decision.** Propose H8 (engine 0.1.13, version 0.2.6) for merge.

### H85: demonstrative determiners are not pronoun subjects (E1.3) — **holds; proposed for merge**

Tracking: [#85](https://github.com/jayanez/spec-torque/issues/85).
- Pre-registered at `f47a90c`. One hypothesis: the owner decided that E1.2 gets no
  detection change, because suppressing quoted labels would remove the frozen
  rehearsal case FR-091. The sources (8 repositories, `"This feature MUST"` and
  `"This endpoint MUST"` in `specs/**/spec.md`) and 11 EN/ES twins were frozen at
  `7f6b1ae`. Amendment H85-1 (contractions, prepositions; 2 more twins) at `8b1af54`,
  before the candidate.
- Candidate `7609678`, engine 0.1.13, version 0.2.6. Comparator 0.1.12 (`develop`,
  `3a888f0`). H8 (#80) then merged first as engine 0.1.13, so H85 ships as engine
  0.1.14, version 0.2.7, and every measurement below was repeated against `develop`
  with H8 (`0738464`). The clarifier change is `ac40313`.

| Gate | Result |
|---|---|
| 1. Twins (13 EN/ES), H3a, H5a, H6, H6a and H8 twins, minimal pairs | holds: 13 of 13 (the comparator meets 10, failing exactly the 3 determiner targets); H3a 20/20, H5a 22/22, H6 16/16, H6a 12/12, H8 10/10; minimal pairs: 0 rows changed, 0 regressions |
| 2. 716 historical predictions | holds: 0 changed; artifact sets and unknown practices identical |
| 3. Fresh set | holds: 387 Spec Kit features in 8 roots; 28 E1.3 findings removed (28 distinct lines, 4 repositories), all on lines that start with `this` or `that`; nothing added; no status, dimension, open decision or artifact set changes. The #39 replay over all 399 features agrees: E1.3 only, 42 unique removals, 0 admission or E1.2/E1.4 decision changes. Before Amendment H85-2: 51 findings, 29 distinct lines, 5 repositories |
| 4. Evidence | holds: 0 invalid |

**Adjudication.** The owner fixed the threshold before labeling: at most 2 of the 29
items (the pre-H85-2 removals) may be agreed `positive` or remain disputed. Two independent blind agent
sessions labeled every item `negative`: 0 agreed positives and 0 disputes. Raw
agreement was 29/29. Kappa is undefined because every label was the same. 11 of the 29
lines are wrapped continuation lines whose first word is not the sentence's subject.
After Amendments H85-2 and H85-3 the 28 remaining removed lines are a subset of these items. H85-3 (`-n't` contractions) changed nothing on the fresh set or the pilot.

**Pilot repository (development data, 32 open features, work tree, counts only).**
E1.3 drops from 6 to 4. The 2 removed findings are the predicted "This *noun*" lines,
none is added, and no status or dimension changes. The E1.2 finding stays, because
its label is unquoted.

**Clarifier (outside the gates).** `tests/rehearsal.test.ts` renders the frozen
arms unchanged. New EN/ES tests cover:
- a multi-word quoted or code-formatted label after a label noun gets `named-option`;
- the unquoted form stays `unsupported`.

**Known limits.**
- Nouns that end in `-ly`, `-ed` or `-s` ("This reply", "This seed", "This alias")
  are read as pronoun cues, so those lines keep their 0.1.12 finding.
- Wrapped continuation lines that start with `it` or `that` + verb are still
  flagged. They are a separate class: the first word of a continuation is not the
  requirement's subject.
- An unquoted domain label ("easily copied items") is still an E1.2 finding.
  Quoting it after a label noun makes the clarifier abstain, but the finding remains.

**Decision.** Propose H85 (engine 0.1.14, version 0.2.7) for merge.

### H7: Spec Kit checklists as review context, not requirements text — **fails the redesigned gate 4; continued as H7a (decision rule)**

Tracking: [#79](https://github.com/jayanez/spec-torque/issues/79).
- Pre-registered at `1379afe`, with amendment H7-1 (search queries) at `0b2ccb8`.
- The sources (8 repositories) and 20 EN/ES twins were frozen at `6d17479`.
- Candidate: `b1bfdf8`, engine 0.1.13. Comparator: 0.1.12 (`develop`, `3a888f0`).
- After gates 1–3, the owner asked for an adversarial review of the test. Amendment
  H7-2 (`14df705`, owner-approved) replaced the document-level gate with
  adjudication of the changes that move scores. It also fixed arm B (H7a) and the
  decision rule before any packet was built.

| Gate | Result |
|---|---|
| 1. Twins (20 + 4 N1/N2 EN/ES), H6a, H6, H5a and H3a twins, minimal pairs | holds: 24 of 24 (0.1.12 meets 10, failing exactly the target cases); earlier sets and minimal pairs unchanged |
| 2. 716 historical predictions | holds: 0 changed; artifact sets and unknown practices identical |
| 3. Fresh set 1 | holds in direction: every change is in a feature with a reclassified checklist; P2.1, C1.1 and I3.2 move although the pre-registration did not list them |
| 4. Adjudication (H7-2) | **fails**: N1 and stratum 1b are agreed genuine evidence |

**Fresh set 1.** 217 Spec Kit features in 8 roots. 118 change, and each has a
reclassified checklist (119 files, all `spec` → `context`):
- findings removed: 56 I1.2 duplicates whose other "definition" was a checklist
  citation, 29 I1.2 missing identifiers on checklist lines and 7 E2.1, with none added;
- 2 real in-spec duplicates are now evidenced at their true second definition (relocations);
- 123 decisions in 103 features are no longer counted;
- E1.1 and P2.5 go down in 87 features, and 30 dimension scores go down. Almost all of
  these features owe the change to the template item
  `- [x] No [NEEDS CLARIFICATION] markers remain`.

**Adjudication.** Two blind agent sessions labeled 76 items (Cohen's kappa 0.94). The
packet was capped at 15 features per repository.

| Stratum | Distinct | Labeled | Agreed positive (error) | Disputed | Allowed | Result |
|---|---|---|---|---|---|---|
| N1 (checked template item; 52 features) | 2 | 2 | 2 (genuine "none remain") | 0 | — | goes to H7a |
| 1a spec-only lost evidence | 7 | 7 | 0 | 0 | 0 | holds |
| 1b all-role lost evidence | 39 | 30 | 24 | 2 | 2 | **fails** |
| 2 removed decisions | 17 | 17 | 1 | 0 | 1 | holds |
| 3 sanity (findings, documents) | 107 | 20 | 1 | 0 | 1 | holds |

- The 1b errors are checklist notes that state that no clarification remains or that
  the open questions were resolved.
- The decision error is an assumption that the checklist explicitly defers to planning.
- The finding error is a genuine two-obligation line in a checklist note.
- N2 (unchecked item) has no occurrence. N1 is also a removed decision in 57 features. By design, that role is outside stratum 2; its agreed N1 label ("none remain") means it is not an open decision.

**Decision.** By the pre-registered rule, H7 stops for "counts for nothing" and H7a
(arm B) is proposed.

### H7a: checklist lines count as context, never requirements or decisions — **holds with one owner-accepted exception; proposed for merge**

- Arm B was fixed by amendment H7-2 before fresh set 2 was selected. Its 24 EN/ES
  twins were frozen at `c92757f`, before arm B was built.
- Candidate: `2f84bc0`, engine 0.1.13, version 0.2.6. Comparator: 0.1.12.
- **Version at merge.** H8 (#80, engine 0.1.13, #100) and H85 (#85, engine 0.1.14, #101) merged
  first, so H7a ships as engine 0.1.15 with product 0.2.8. `develop` was merged into the branch
  twice without a rebase, and the twins, minimal pairs, corpus report, fresh set 1 and pilot were
  rerun on the merged tree.
- Fresh set 2 (`351cf96`): the non-template query found no eligible repository and the
  fallback found 1. That gives 10 features, 7 of them changed, so gate 4 is
  underpowered on this set.

| Gate | Result |
|---|---|
| 1. H7a twins, H7 twins, earlier sets, minimal pairs | holds: H7a 24 of 24; H7 20 of 24, missing exactly the 4 N1/N2 arm-C cases; earlier sets and minimal pairs unchanged |
| 2. 716 historical predictions | holds: 0 changed |
| 3. Fresh sets | holds: all-role practices are unchanged as predicted; the removed findings and decisions are those of H7 |
| 4. Gains adjudication | **fails, owner-accepted**: 7 of 20 agreed positive, threshold 1 |

**Fresh set 1.** Same findings and decisions as H7.
- Down: P2.1 8, C1.1 8, and P2.2, I3.3, I3.2 and P2.3 1 each, all spec-only
  practices losing checklist evidence (stratum 1a: 0 of 7 genuine).
- Up: E1.4 6, I1.2 3, I2.2 3 and E2.1 1.
- Dimensions: 4 up, 8 down (H7: 30 down).

**Fresh set 2.** 9 decisions are no longer counted; P2.1 and C1.1 go down in 1
feature, and E1.4 goes up in 1.

**Gains adjudication.** It covers the checklist lines that 0.1.12 admitted as
requirements in the 10 features where arm B raises a ratio practice. Two new blind
agent sessions labeled 20 distinct lines and agreed on all of them: 13 negative and 7
positive.
- All 7 positives are lines of one checklist (`specs/046-046-bug-bash`), which restates
  FR-001…FR-007 with paraphrased content as unchecked items.
- In that feature, H7a removes 7 duplicates and raises I1.2/I2.2 to `supported`.
- The other 9 features have no error.
- The owner accepted this as a known limit on 2026-11-25, overriding the threshold.

**Pilot repository (development data, 86 features, work tree, counts only; arms B
and C identical except E1.1/P2.5).**
- 36 checklists are reclassified.
- Findings go from 483 to 482 against 0.1.12, and from 470 to 469 against `develop` at engine
  0.1.14 (after H8 and H85): one duplicate is removed, and none is added. The status and score
  changes below are identical in both runs.
- Decisions are unchanged (2).
- Down: E1.5 14, P2.1 and C1.1 5 each, and E2.4, I1.2 and I2.2 fewer than 5 each.
  Up: E1.4, fewer than 5.
- Scores: 14 dimension scores and 11 totals go down, and 1 dimension score goes up.
- The E1.5 drops are spec-only evidence that the pilot's checklists carried. They are
  not adjudicated, because the pilot is restricted development data.

**Known limits.**
- A checklist that restates the specification's requirements with their content no
  longer produces duplicates (the owner-accepted gains exception).
- Unchecked `- [ ]` marker items still count for E1.1/P2.5, because the pattern matches
  the marker name. There were no occurrences on the fresh sets.
- Outside H7, the E1.1/P2.5 pattern and the decision rule both match negated mentions
  of `[NEEDS CLARIFICATION]` in any document, including `spec.md`.
- Checklists whose basename is not discovered (`ux.md`, `security.md`) are unchanged.
- Fresh set 2 is underpowered. All four reviewers are sessions of the same model family
  (#65), and one reviewer pair's judgment on N1 decides about 80 features.

**Decision.** Propose H7a (engine 0.1.15, version 0.2.8 at merge) for merge, closing #79.

### H9: qualified and non-adopted references in I2.3 — **rule 1 holds and is proposed for merge; rule 2 reverted (owner decision)**

Tracking: [#84](https://github.com/jayanez/spec-torque/issues/84).
- Pre-registered at `e2313f5`, as one hypothesis with two separately gated rules:
  references qualified by another specification (rule 1) and references marked not
  adopted (rule 2).
- The 24 EN/ES twins and the 10 fresh sources were frozen at `5cd81e7`.
- Candidate: `bf908cf`, engine 0.1.13, version 0.2.6. Comparator: 0.1.12 (`develop`,
  `3a888f0`).
- The adjudication threshold was fixed at `656e023`, before any packet was built.
- Amendment H9-2 (owner decision) and its 16 sources were frozen at `c6dabd1`,
  before any scan.
- Rule 2 was reverted at `d58628e` (owner decision), after two independent reviews;
  see "Rule 2 reverted" below. The gates below cover the full candidate; the rule 2
  rows are kept as measured.
- **Version at merge.** H8 (#80), H85 (#85) and H7a (#79) merged first as engines
  0.1.13 (#100), 0.1.14 (#101) and 0.1.15 (#103), so H9 ships as engine 0.1.16 with
  product 0.2.9. After each was merged in, every measurement was repeated against
  `develop`; see "After H8, H85 and H7a" below.

| Gate | Result |
|---|---|
| 1. Twins (24 EN/ES), H3a, H5a, H6 and H6a twins, minimal pairs | holds: 24 of 24 (0.1.12 meets 12, failing exactly the 12 target cases); H3a 20/20, H5a 22/22, H6 16/16, H6a 12/12; minimal pairs unchanged |
| 2. 716 historical predictions | holds: 0 changed; artifact sets and unknown practices identical |
| 3. Earlier fresh sets (H3a, H5a, H6, H6a, H6a-2; 33 roots, 984 features) | holds: nothing changes |
| 4. Fresh sets and adjudication | holds for rule 1 with low power: 1 finding removed, 0 agreed positive (threshold 2). Rule 2 removes nothing and is **unconfirmed**; it was then reverted |
| 5. Evidence | holds: no evidence, status, other finding or traceability edge changes anywhere |

**Fresh sets.** The first set holds 2567 Spec Kit features in 10 roots. H9 removes
1 I2.3 finding there and adds none: a plan line that "inherits spec-005's FR-023"
from feature 006 (rule 1). The second set (H9-2) holds 191 features in 16 roots,
and nothing changes. Code search splits `SPEC-0` into separate tokens, so neither
query selected the qualified construction, and `not adopted` occurs in the
fresh repositories but never attached to a requirement ID.

**Adjudication.** The owner fixed the threshold before any packet was built: at
most 2 agreed positive per rule, disputed items counting against it. The packet
holds the single removed finding. Two blind agent sessions labeled it separately,
both `negative`: the line attributes the ID to another specification. With one item
this is a weak confirmation, and both reviewers are sessions of the same model
family (#65).

**Pilot repository (development data, the 32 open features, counts only).** Of 42
I2.3 unresolved-reference findings, 23 are removed, exactly the hyphen-qualified
ones the pre-registration predicted, and none is added. No status, evidence, other
finding or traceability edge changes. The other 19 stay: 10 plan-local `R-n` labels
(#80), 7 IDs whose line calls them a proposal without the words "not adopted", and
2 IDs with another specification named elsewhere on the line.

**Known limits.**
- Only the forms of the pre-registration qualify an ID: a qualifier linked
  (`[SPEC-028](…) REQ-004`), wrapped in markup (`**SPEC-028** REQ-004`,
  `` `SPEC-028` REQ-004 ``), put before a parenthesis (`SPEC-028 (REQ-004)`) or
  placed after the ID (`REQ-004 of SPEC-028`), or a second ID after a qualified one
  (`SPEC-028 REQ-004 and REQ-005`), still resolves locally.
- Qualifiers are read within 64 characters before the ID.
- A hyphen-joined prefix counts as a namespace whatever it means, so a task-ID
  prefix such as `T001-FR-001` makes the reference external.
- Whether the other specification exists or defines the ID is not checked; the
  workspace index (#68) is not consulted.
- Traceability does not distinguish an external reference. Its edge is resolved
  by the bare ID, as in 0.1.12: `resolved: false` usually, but `true` when the
  feature happens to define the same bare ID (`SPEC-028 REQ-001` in a feature with
  its own REQ-001), which then also counts that local requirement as referenced.

**After H8, H85 and H7a.** H8 (#80) and H9 read the same plan and tasks references,
so H9 now iterates H8's reference matches. H85 (#85) changes only E1.3 and the E1.2
clarifier, and H7a (#79) only how Spec Kit checklists are read. Against `develop` with
H8 (`0738464`), with H85 (`79bb539`) and with H7a (`7ad3586`), every measurement above
is unchanged: the twins, the minimal pairs, the 716 predictions, the dev and fresh
sets. On the pilot, H8 removes the 10 `R-n` findings and H9 the same 23, none is
added, and I2.3 unresolved references go from 42 (0.1.12) to 32 (H8, H85, H7a) to 9.
That is the pre-registered subtraction, so no deviation is recorded.

**Rule 2 reverted (owner decision, 2026-11-25).** Asked whether rule 2 should ship on
its twins alone, the owner requested an adversarial review and then a counterfactual
one. Both were run by independent agent sessions on the code and the policy, with
probes through `analyze()`.
- *Adversarial review.* The marker is not tied to the line's meaning, so it silences
  true problems: `- [ ] T002 Implement REQ-007 (not adopted) …`, `The old ADR was not
  adopted REQ-007 replaces it.` and `Previously not adopted REQ-007 is now in scope.`
  all lose their error. It also misses the natural forms (`REQ-007 no adoptado`,
  `REQ-007: not adopted`, a status column, strikethrough, "rejected", "withdrawn",
  `(proposal, not adopted)`) and the pilot's own phrasing.
- *Counterfactual review.* Of 103 natural lines with "not adopted" in the pinned
  public roots, 71 record a design alternative that was not adopted, 23 use "adopt" as
  a verb about code or ownership, 8 describe an external status and 1 is a data value.
  None puts the marker against an ID on a plan or tasks line, so rule 2 acts on none
  of them, rightly or wrongly. The harm is as theoretical as the benefit. A demoted
  finding instead of a suppressed one would inherit the same misses with no natural
  case to measure it.
- *Author guidance.* Recording the proposal in `spec.md` resolves the reference but
  admits a non-normative line as a requirement, lowers E1.2 and E1.4, and hides later
  real references to the same ID. The two forms that clear the error with no side
  effect are dropping the bare ID from the plan or tasks line, or prefixing it
  (`PROPOSAL-REQ-007`), which rule 1 already reads as external.

Rule 2's code and its 10 twins were removed. The remaining 14 twins are met (0.1.13
meets 8, failing exactly the 6 rule 1 targets), and every other measurement is
unchanged, because rule 2 never acted on the corpus, the dev and fresh sets or the
pilot.

**Decision.** Propose H9 rule 1 (engine 0.1.16, product 0.2.9) for merge. It holds
within the threshold on low fresh power and on the pilot. Rule 2 stops; it is
reconsidered only if a fresh, pre-registered set shows the construction in natural
plan or tasks text.

### H106: labeled dependency fields count for P1.3 — **holds; proposed for merge**

Tracking: [#106](https://github.com/jayanez/spec-torque/issues/106).
- Pre-registered at `2523c73`. The twins and the fresh sources were frozen at
  `4afe056`, with Amendment H106-1 (query `T001` instead of the `T0` prefix, which
  code search does not match).
- The first candidate (`60c25f5`) passed every gate. The owner then asked for a full
  branch review. Three independent reviews found false matches (technology lists such
  as `**Primary Dependencies**: …, ISO-8601`, lowercase tokens such as `utf-8` and
  `t3`, emphasized `*none*`), and quadratic backtracking on long runs of stars or
  spaces after the colon (`'*'.repeat(50000)`: 7.9 s). Amendment H106-2 (`5aaba12`)
  anchors the label, makes the ID case-sensitive, widens the absence words, bounds
  the value to 200 characters and adds 18 twins. Every gate below was re-run on the
  final candidate, `7b171f4`.
- Engine 0.1.17. The product version stays at 0.3.0 (owner decision: the product bump
  belongs to the next release). Comparator: 0.1.16 (`develop`, `0084178`).

| Gate | Result |
|---|---|
| 1. Twins (40 EN/ES), earlier twins, minimal pairs | holds: 40 of 40 (0.1.16 meets 26, failing exactly the 14 targets); H3a 20/20, H5a 22/22, H6 16/16, H6a 12/12, H7 and H7a unchanged, H8 10/10, H85 13/13, H9 14/14; minimal pairs 0 rows changed |
| 2. 716 historical predictions | holds: 0 changed, 0 metric groups changed |
| 3. Earlier development and fresh sets (75 roots, 4685 features) | holds: 54 features move P1.3 `missing` → `partial`, in 9 roots; nothing else changes (no other status, finding or open decision; 41 dimension scores rise, none falls). Every new evidence line is a labeled field (`**Dependency**: T013, T016.`, `Dependencies: T001→T002…`, `**Dependencies:** ENV-3`) |
| 4. Fresh set and adjudication | holds: 316 features in 5 roots (4 EN, 1 ES); 6 move `missing` → `partial`, nothing else changes. The 40 newly accepted lines (35 distinct) were labeled blind by two agent sessions: 35/35 `positive` each, 0 disputes (threshold: at most 2 negative or disputed). The final candidate accepts exactly the same 40 lines |
| 5. Evidence | holds: 238 pilot P1.3 evidence lines, 0 invalid |

**Pilot repository (development data, 81 features with a P1.3 result, work tree,
counts only).** P1.3 goes from 63 `missing` / 18 `partial` to 21 / 60: the
predicted 42 features move to `partial`, and none moves back. Of the 21 still
`missing`, 15 have no dependency line and 6 only `none` or ID-less values. No other
practice status, finding, open decision or non-P1 dimension changes. 21 features gain
1 point (P1); the mean score goes from 12.90 to 13.16.

**Known limits.**
- The unchanged 0.1.16 verb phrase still counts `Depends on: none. Verified by T009.`
  and reads lowercase tokens as IDs after `depends on` or `requires`; its `.*` is
  also quadratic on adversarial lines. That branch is outside H106.
- An uppercase standard name that starts a field still counts
  (`Dependencies: UTF-8 locale`).
- A field whose IDs are on the following list lines (`**Dependencies**:` then
  `  - T001`), a table column, and a value whose first ID comes more than 200
  characters after the colon are not recognized.
- Absence words are matched in ASCII case only (`NINGÚN` is not one).
- The Spanish fresh power is low: 1 eligible root.
- Both reviewers are agent sessions of one model family.

**Counterfactual and adversarial review (owner request, after the record).**
- *Recall.* Of the 21 pilot features still `missing`, 18 declare no dependency in
  their plan or tasks (dependencies appear only as product subject matter, or not at
  all). 2 state an order in prose ("after T0nn is reviewed"), which is not a declared
  field. 1 uses an unlabeled verb without "on" (`depends T001`, 3 lines). None uses a
  field whose IDs are on the following list lines, a table column or another label.
- *Precision.* An independent agent session that saw only the diff built 44 lines.
  The field accepts 14 that are not dependencies, almost all uppercase standard or
  product names (`UTF-8`, `ISO-8601`, `GPT-4`, `SHA-256`, `CVE-2024`, `RFC-6749`). It
  rejects 5 genuine or arguable ones (`Dependencies - T001`, lowercase `t001`, and
  values without an ID). On natural text none of these standard names occurs in a
  newly accepted line: 0 of 134 evidence lines on the earlier sets, 0 of 40 on the
  fresh set, 0 on the pilot.
- *Guards considered.* An allow-list of ID families (`T\d{3,}`, `FR-`, `REQ-`, `SC-`, …)
  removes 12 of the 14 synthetic false accepts. It would also drop genuine natural
  fields with project prefixes (`ENV-`, `PROJ-`, `ARCH-`, `PARSE-`) in 11 of the 54
  changed earlier features. A stop list of standard prefixes is open-ended. A digit
  threshold does not help (`ISO-8601`, `SHA-256`). No cheap guard improves the measured
  result, so no Amendment H106-3 is made.
- *Follow-ups (not in this change).* Resolve a field's IDs against the feature's own
  task and requirement IDs, which is the general fix for standard names; read
  `depends T001` and fields with IDs on the following list lines.

**Decision.** Propose H106 (engine 0.1.17) for merge.

### H104: role nouns in actor position for P2.1 and C1.1 — **fails gate 4 (adjudication); reverted, owner decides H104a**

Tracking: [#104](https://github.com/jayanez/spec-torque/issues/104).
- Pre-registered at `ef900b6`. Fresh sources frozen at `e19a563` (16 repositories),
  twins and amendment H104-1 (the issue's example has no admitted requirement) at
  `3fa704e`, amendment H104-2 (prepositions `as`, `a`, `de`, … are not verbs) at
  `fc548f3`, both before the candidate.
- Candidate `fb8fd53`, engine 0.1.17. Comparator 0.1.16 (`develop`, `0084178`).
  Amendment H104-3 (`b20b831`) corrected one twin after the first twin run: `pueden`
  is a normative modal, so that line is a requirement and outside the cue by policy.
- Reverted under the stop rule after gate 4. The product version is not bumped
  (owner decision: engine-only bumps until the next release).

| Gate | Result |
|---|---|
| 1. Twins (26 EN/ES), H3a, H5a, H6, H6a, H7, H7a, H8, H85 and H9 twins, minimal pairs | holds: 26 of 26 (0.1.16 meets 18, failing exactly the 8 targets); every earlier suite has the same result in both arms; minimal pairs unchanged |
| 2. 716 historical predictions | holds: 0 changed; artifact sets and unknown practices identical |
| 3. Earlier sets (59 roots, 3742 Spec Kit features) | holds: 189 features change, each P2.1 and C1.1 `missing` → `partial` together; 117 dimension scores rise; no finding, decision, artifact or other status changes |
| 4. Fresh set (16 roots, 276 features) and adjudication | structure holds (20 features change, the same way); **adjudication fails**: of 100 drawn items, 2 agreed `negative` and 5 disputed, 7 against a threshold of 5 |
| 5. Evidence | holds: 0 invalid |

**Adjudication.** 100 of the 209 changed features (seed 42104). Raw agreement 95/100;
93 agreed `positive`.
- *Agreed negative (2).* `member` naming a system node ("A member stores the hub
  certificate …"), and `owner` first on a wrapped continuation line, where it modifies
  the next noun ("owner columns, not also reported …"; `columns` passes the `-s` verb
  test).
- *Disputed (5).* All are a project role in the spec's own process rather than the
  product ("the owner changed that …", "the operator asked for the spec and the
  plan", "the maintainer requested …", "only the maintainer can decide"). One
  reviewer read them as actors, the other as process notes.

**Pilot repository (development data, 32 open features, work tree, counts only).** The
prediction held exactly: P2.1 and C1.1 `partial` 26 → 29, `missing` 6 → 3. The 3
owner-adjudicated features move to `partial` on both practices, the other 3 stay
`missing`, and no finding, decision or artifact changes.

**Possible H104a (for the owner).** Each change below addresses one observed class and
would be pre-registered and measured again on a new fresh set:
- drop `member` from the role nouns (system nodes in distributed specs);
- do not read a role noun first on a wrapped continuation line;
- decide whether a project-process role (owner, maintainer, operator acting on the
  specification itself) should count. The 5 disputed items, and the pilot's own
  features, use this construction; excluding it by rule would likely also exclude
  the pilot gains, so this is a policy choice, not a detector fix.

**Review inputs for H104a (pre-merge review of this branch).**
- *Altitude.* Read the cue on the engine's own lines rather than physical lines:
  skip the line-start branch on `Line.continuation` (the agreed-negative "owner
  columns"), or test the joined unit. Share one verb-form fragment with H85 instead of
  retyping it. Scoping the cue to product-narrative units (user stories, scenario
  lines, the user-scenario section) would remove both the system-node `member` and
  the process roles without a noun list; it is the policy choice above.
- *Uncovered misreads, found by probing the reverted regexes.* A plural noun after a
  role noun passes the `-s` test ("the operator logs are retained"); a Spanish
  adjective in `-a` or `-e` passes the Spanish test ("la revisora técnica decide",
  "el operador responsable"); Spec Kit's `**Given**` bold scenario keyword reaches
  the rule only through the determiner branch. Each needs a twin in H104a.
- *Carried over from 0.1.16.* The generic cue has no word boundaries, so "refactor",
  "factor" and "superuser" count as actor words, and fenced lines can carry it. Both
  change 0.1.16 behaviour and need their own pre-registration.
- *Packet.* The packet script reads the files at the scan's revision, fails when
  both arms are the same engine or an item has no cue line, and skips archived
  specs. Rebuilt with these checks, the adjudicated packet is byte-identical.

**Decision.** H104 stops under its stop rule and is reverted on the branch; engine stays
0.1.16. The owner decides between H104a and stopping #104.

### H104a: product actors named by role, no process roles — **holds at the threshold; proposed for merge**

Tracking: [#104](https://github.com/jayanez/spec-torque/issues/104). Owner decision after
H104: retry once, without process roles, with a new fresh set and new blind labels.
- Pre-registered at `c2bc4e0`. Fresh sources frozen at `dfd91d0` (14 repositories; the
  Spanish query had only 2 eligible), twins at `d60a544`, both before the candidate.
- Candidate `46de657`, engine 0.1.17, product 0.3.0 unchanged; measured with amendment `19a7605`.
  Amendment H104a-1 (whole-word process headings, no `draft` object) after the first
  twin run, before any natural measurement. Comparator 0.1.16 (`develop`, `0084178`).
- If #106 (PR #112, also engine 0.1.17) merges first, H104a takes 0.1.18 and every
  measurement is repeated.

| Gate | Result |
|---|---|
| 1. Twins: 29 H104a and 26 H104 (EN/ES), earlier suites, minimal pairs | holds: 29/29 (0.1.16 meets 16, failing exactly the 13 targets) and 26/26; H3a, H5a, H6, H6a, H7, H7a, H8, H85, H9 identical in both arms; minimal pairs unchanged |
| 2. 716 historical predictions | holds: 0 changed; artifact sets and unknown practices identical |
| 3. Earlier sets (75 roots, 4018 features) | holds: 295 features change, P2.1 and C1.1 together: 187 gains, 108 losses (rule 10); no finding, decision, artifact or other status changes |
| 4. New fresh set (14 roots, 542 features) and adjudication | holds at the threshold: 67 features change (54 gains, 13 losses); of 100 drawn (seed 42105, H104's 100 items excluded), 4 agreed wrong and 1 disputed, 5 against a threshold of 5 |
| 5. Evidence | holds: 0 invalid |

**Adjudication.** 100 items, 54 gains and 46 losses, labeled by two new blind agent
sessions. Raw agreement 99/100.
- *Gains:* 53 agreed right, 1 agreed wrong: a reviewer requesting a statistical
  correction from a research project (a process role in a user story, which rule 4 does
  not catch because the verb is present).
- *Losses:* 42 agreed right (substrings such as "refactor", "factor", "superuser", and
  generic words inside code blocks), 3 agreed wrong: "User …" lines inside fenced
  diagrams of one repository, which a reader takes as user flows.
- *Disputed (1):* a fenced "User question" label in the same repository.

**Pilot repository (development data, 32 open features, counts only, both engines on
the same work tree).** P2.1 and C1.1 `partial` 26 → 29, `missing` 6 → 3: the 3
owner-adjudicated features gain, as predicted; 048, 050 and 076 stay `missing`; no
feature drops; nothing else changes.

**Known limits.**
- Process roles stated in the present ("a reviewer requests that the project …") still
  count; rule 4 reads tense, not intent.
- Rule 2 reads only the nearest heading. Spec Kit nests its Q&A under
  `## Clarifications` / `### Session <date>`, so a present-tense answer there ("A: The
  owner approves the thresholds") still counts.
- Rule 2 matches a listed word anywhere in the heading, so product sections such as
  "Order status", "Product reviews" or "Approval workflow" lose the role cue.
- Rule 5's document nouns include product objects (`plan`, `tasks`, `document`): "The
  developer chooses a pricing plan" does not count. Rule 3 drops any line with an ISO
  date, including product values.
- Rule 10 drops generic words in fenced blocks, including user flows drawn as text
  diagrams; 4 of the 5 adjudication errors are that one construction in one repository.
- The role cue still reads Spanish adjectives in `-a`/`-e` as verbs ("la revisora
  técnica decide") outside process sections.
- Losses of the generic cue are real status drops (108 and 13 features), not only gains.

**Amendment H104a-2 and the merge of H106.** The pre-merge review found that `was`
passed the `-s` verb test against rule 4; it is excluded (`H104a-2`), with 12 opposite
twins (41 H104a twins, 0.1.16 meets 19). With the fix, every measurement is unchanged:
the same 295 and 67 changed features, the same pilot result, and the adjudicated packet
rebuilds byte-identical, so the labels stand. H106 (#106) then merged as engine 0.1.17, so
H104a ships as **engine 0.1.18**, product 0.3.0. Against `develop` with H106 (`87f3a5b`):
H104a 41/41, H104 26/26, H106 40/40 and every earlier suite identical in both arms;
minimal pairs and the 716 predictions unchanged; the scans change only P2.1 and C1.1
(295 and 67 features, as above); the pilot again goes 26 → 29 `partial` with no other
change; the packet rebuilds identical.

**Decision.** Propose H104a (engine 0.1.18) for merge. It holds every gate, with no margin
on gate 4; the known limits above are candidates for a later, separately measured change.


### H92: framework template folders are not discovered — **fails gate 3 (one missed prediction); reverted, continued as H92a (owner decision)**

Tracking: [#92](https://github.com/jayanez/spec-torque/issues/92).
- Pre-registered at `c7ae4a1`. Fresh sources frozen at `1d45a06` (12 repositories: 5 Spec Kit,
  3 Spec Kitty mission, 1 older Spec Kitty, 3 controls with a `templates/` folder outside
  `.specify/` and `.kittify/`), path twins at `98edd14`, all before the candidate.
- First candidate `3d8879c`. Amendment H92-1 (`5022a17`, after the fresh set and its labels,
  from the branch review): installed layouts only, so a `templates` folder inside a feature
  kept under `.specify/specs/` or `.kittify/specs/` stays; the packet pools both discovery
  modes; an explicit scope naming a template folder fails with a reason. Final candidate
  `f388de3` (engine 0.1.19, product 0.3.0). Comparator 0.1.18 (`develop`, `abf1730`).
- The rule is owned by `isSpecCandidate` (`isFrameworkTemplate`, `src/core/artifacts.ts`):
  workspace indexing, GitHub import and the precision tooling all go through it, so the CLI,
  MCP, `serve`, VS Code and the other adapters stop listing, reading and scoring templates
  together. The workbench folder import, which never used the candidate filter, calls the
  same predicate. A non-candidate was chosen over a skipped `template` role: a role would
  have to be skipped by every reader and rule, while a non-candidate is never read. The
  0.1.18 presentation rule that sorted folders named `template(s)` last is removed.

| Gate | Result |
|---|---|
| 1. Path twins, earlier twins, minimal pairs | holds: 19 excluded and 22 kept twins in both modes (0.1.18 meets 0 of the excluded, all of the kept); the listing twin sorts a user `templates` folder by name; every earlier twin suite passes in both arms; minimal pairs 0 rows changed |
| 2. 716 historical predictions | holds: 0 changed, 0 metric groups changed, artifact sets and unknown practices identical |
| 3. Earlier roots (110 repositories, 6315 features) | **misses one prediction.** Discovery removes 3888 workspace and 4893 GitHub-mode paths in 60 roots, every one a template, and adds none; 975 template features leave the list, none with a non-template file; the 5340 common features are identical; order changes in 11 roots, only for user or vendored folders named `template(s)`. In the 1938 analyzed "All documents" and template-parent scopes, every removed decision (19348) and traceability edge (12) cites a template, and nothing is added. Of 7912 removed findings, **31 cite only a non-template file** (see below) |
| 4. Fresh set (12 roots) and adjudication | holds: 90 workspace and 98 GitHub-mode paths removed in the 9 framework roots, all templates; the 3 control roots lose nothing; 24 template features leave the list; the 96 common features are identical; in 18 scopes 284 findings, 288 decisions and 16 edges are removed, all citing templates, nothing added. All 98 excluded files (pool below 100) were labeled blind: 90 by two sessions, the 8 GitHub-mode additions of H92-1 by two new sessions; 98/98 agreed `positive`, 0 negative or disputed (threshold 2) |
| 5. Evidence | holds: 0 invalid in either arm |

**The gate-3 miss.** All 31 findings are I2.3 "Reference FR-n has no definition" on
`.specify/memory/task_verifier_notes.md` in 15 projects of one repository (llmXive, which
nests one Spec Kit project per folder). The folder scope `projects/<project>/.specify` holds
the templates, the constitution and that notes file. Without the templates no spec is left in
the scope, so I2.3 goes `partial → unknown` and stops reporting unresolved references, as it
does for any scope without a specification (897 other scopes show the same transition with no
non-template finding involved). The references were "undefined" only against the templates'
placeholder requirements. In 14 of the 15 projects the project-folder scope, which holds the
real specs, is unchanged; the 15th project has no spec of its own. The pre-registered
prediction ("no finding or decision whose evidence lies only outside template paths is
removed") did not anticipate this; no other prediction is affected.

**Pilot repository (development data, counts only, both engines on the same work tree).** The
prediction held exactly: features 89 → 87 (the two `.specify/templates` features), index total
575 → 557, the 87 features unchanged; the `.specify` folder scope goes from 21 to 3 documents,
its 15 template findings and 4 template edges are removed and nothing is added; the two user
`templates/m35-*` folders are unchanged. "All documents" stays above the read limit (557).

**Branch review.** `/code-review high`, `/simplify`, `pr-test-analyzer`, `silent-failure-hunter`
and an adversarial agent that saw only the diff.
- *Fixed:* the any-depth rule removed `templates/` inside `.specify/specs/` features (H92-1);
  the browser test still expected `.specify/templates` in the scope picker; the packet pooled
  one mode only; an explicit `--path`, `--feature`, focus or GitHub tree URL naming a template
  folder returned an empty set silently (now an error); the replay re-parsed paths from string
  keys, could crash on a non-template removal and counted over-limit scopes silently (now
  listed); one rule entry and one shared message; the replay imports the production
  exclusions; the packet uses the shared seeded `sample`.
- *Not changed (by design or out of scope):* a single file, a root chosen inside a template
  folder and caller-supplied text are still analyzed; a mixed folder import drops templates
  without a count, as discovery does; scopes that are empty for other reasons stay as before.

**Known limits.**
- Agent command copies that Spec Kit installs outside `.specify/` (`.claude/commands/speckit.*`,
  `.github/prompts/speckit.*`, `.cursor/commands/…`) and extension or mission `commands/`
  folders are still discovered.
- Vendored framework packages (`venv/…/site-packages/specify_cli/templates/`) are still
  discovered; `venv`, `env` and `.tox` are not fixed exclusions, and GitHub import excludes only
  `node_modules`, `vendor`, `dist` and `.git`. Without the 0.1.18 demotion such folders now sort
  by name (one vendored folder in the fresh set).
- Other tools' template folders (`.speckit/`, `.aod/`, `get-shit-done/templates/`) and a
  framework's own source repository (`templates/` at the root) are project content.
- 8 "All documents" scopes exceed the read limit and were not compared (their template-parent
  folder scopes were).
- Browser tests ran on Chromium and WebKit (180 passed); Firefox could not launch in this
  sandbox. All labelers are agent sessions of one model family.

**Decision.** Gate 3 misses its prediction on 31 findings, all from one mechanism in one
repository. The owner chose the stop rule over an exception (2026-11-27): H92 is reverted on
the branch (engine stays 0.1.18; the record, fixtures and measurement-script fixes stay), and
H92a is pre-registered with predictions that cover scopes left without a specification and a
new fresh set.

### H92a: framework template folders are not discovered, with scopes left without a specification — **holds; proposed for merge**

Tracking: [#92](https://github.com/jayanez/spec-torque/issues/92). Owner decision after H92:
revert and retry once, with predictions for scopes left without a specification, a new fresh
set and new blind labelers.
- Pre-registered at `a3b2cb7`. Fresh sources frozen at `4265cdb` (15 repositories: 6 Spec Kit,
  3 Spec Kit presets, 3 controls with features under `.specify/specs/`, 3 controls with a
  `templates/` folder elsewhere; the Spec Kitty mission and Spec Kit extension queries had no
  eligible repository). Amendment H92a-1 and the scope twins at `17efefd`, both before the
  candidate: a template defines an ID for another document only inside that document's feature
  folder, and an edge to such an ID may turn from resolved to unresolved.
- Candidate `fa19304` (the H92-1 rule, unchanged), final `2d966b9` after the review (the
  template check rewritten as an equivalent linear test; no discovery change: the fresh-set
  totals are identical). Engine 0.1.19, product 0.3.0. Comparator 0.1.18 (`develop`, `abf1730`).

| Gate | Result |
|---|---|
| 1. Path and scope twins, earlier twins, minimal pairs | holds: 19 excluded and 22 kept path twins in both modes, the listing twin, and the 3 scope twins (emptied, kept with a template-defined ID, kept control) as registered; every earlier twin suite passes; minimal pairs 0 rows changed |
| 2. 716 historical predictions | holds: 0 changed, 0 metric groups changed |
| 3. Earlier roots (122: the 110 H92 earlier roots and the 12 H92 fresh roots) | holds: 3978 workspace and 4991 GitHub-mode paths removed in 69 roots, all templates, none added; 999 template features leave the list, none with a non-template file; the 5436 common features are identical; order changes in 14 roots, only for folders named `template(s)`. 1964 scopes compared (1041 kept, 923 emptied, including all 8 "All documents" scopes over the host limit with the guard lifted): 11885 findings, 28844 decisions and 32 edges removed, nothing added, **0 items outside prediction 5**. The 31 H92 findings are now predicted: their scopes are emptied and I2.3 is `unknown` |
| 4. New fresh set (15 roots) and adjudication | holds: 45 workspace and 59 GitHub-mode paths removed in 11 roots, all templates; the `.specify/specs/` and `templates/` controls keep every other candidate; 17 template features leave the list; the 2437 common features are identical; 21 scopes (16 kept, 5 emptied): 97 findings and 142 decisions removed, nothing added, 0 items outside prediction 5; one `.specify` folder scope over the host limit was not compared (its "All documents" scope was). All 59 excluded files were labeled blind from their full text by new sessions: 59/59 agreed `positive` (threshold 2). One session typed every last line and a second-half detail by hand (59/59 last lines exact, 56/59 details found); a second one copied its last lines by script, and a third session, run in its place, agrees as well |
| 5. Evidence | holds: 0 invalid in either arm |

**Hosts.** No root over the 500-document read limit falls within it after the change (prediction
6: the list is empty).

**Pilot repository (development data, counts only, both engines on the same work tree).** The
prediction held: features 89 → 87, index total 575 → 557, the 87 features unchanged; the
`.specify` folder scope is emptied (21 → 3 documents) and "All documents" (557, compared with the
guard lifted) is kept, each losing 15 template findings and 4 template edges with nothing
outside prediction 5; `templates/m35-*` unchanged.

**Branch review (final diff).** `/code-review high`, `/simplify` (four angles), `pr-test-analyzer`,
`silent-failure-hunter` and an adversarial agent that saw only the diff.
- *Fixed:* a working directory inside a template folder blocked an explicit `--feature` or
  `--path`; the replay's scope judgement moved to `scripts/precision/scope-judge.ts` with tests
  (twins, counted violations) and a test of the lifted guard; the packet seed is now required
  and the packet holds full files; the template check was quadratic on paths with many slashes
  (now linear); template-defined IDs are memoized; small replay cleanups.
- *Prediction gap found by the review, after measurement began (not amended):* a template inside
  a feature folder that redefines one of the spec's IDs makes I1.2 report a duplicate on the
  spec line alone; its removal is outside prediction 5. The judge stays strict and its test
  records the case. No natural scope showed it (0 items outside prediction 5).
- *Not changed:* an explicit root at or inside `.specify/` or a template folder (`analyze
  .specify`, `--root`) analyzes paths relative to that root, so its templates are read, as for
  any explicit input; the replay judges I2.3 by message text and template-defined IDs by
  occurrence (scope-wide, which can only add breaks); scopes are compared for workspace mode only;
  the replay reuses HEAD's exclusion helpers for both arms.

**Known limits.** Those recorded for H92 still apply: agent command copies outside `.specify/`,
extension and mission `commands/` folders, vendored framework packages and other tools' template
folders are still discovered. Firefox browser tests cannot launch in this sandbox (Chromium and
WebKit: 180 passed). All labelers are agent sessions of one model family.

**Decision.** Propose H92a (engine 0.1.19) for merge.

### H52: requirement headings count as identified units for I1.2 and I2.2 — **holds; proposed for merge**

Tracking: [#52](https://github.com/jayanez/spec-torque/issues/52). The first of three bounded
hypotheses the owner approved after the Phase 0 sizing (H52, then H52b and H52c). The general
requirement classifier stays closed; T2 and T2b stay sealed.
- Pre-registered at `8bd46a9`. The fresh sources (15 repositories, `"### REQ-001"` and
  `"### FR-001"` with `Given` or `Dado`; one query found 3) were frozen at `7cdb263`, and 28 EN/ES
  twins at `17e2b88`, both before the candidate.
- The first candidate (`23ade76`) held every gate. The branch review then found headings that are
  not requirements: `R-` risks and releases, ranges, removals and headings with nothing under them.
  None occurs in the measured natural features. Amendment H52-1 (`db8bf5d`) narrows the rule to a
  single `FR`/`NFR`/`REQ` ID, no removal word and content in the section, and adds 10 twins
  (`2caca83`). Every gate below was re-run on the final candidate (`3dc79a0`; engine sources
  unchanged after it), with the judge tightened by the review.
- Engine 0.1.20, product 0.3.0. Comparator 0.1.19 (`develop`, `a4e1d38`).

| Gate | Result |
|---|---|
| 1. Twins (38 EN/ES), earlier twins, minimal pairs | holds: 38 of 38 (0.1.19 meets 28, failing exactly the 10 targets); H3 12/14 and H3a 20/20, H5 16/16, H5a 22/22, H6 16/16, H6a 12/12, H8 10/10, H9 14/14, all as in 0.1.19; minimal pairs 0 rows changed |
| 2. 716 historical predictions | holds: 0 changed in 220 groups |
| 3. Earlier roots (137: the H92 earlier and fresh roots and the H92a fresh roots) | holds: 7874 features, 178 with a requirement heading, 29 change (I1.2 and I2.2 alike: 12 `unknown`→`supported`, 3 `unknown`→`partial`, 14 `missing`→`partial`); **0 items outside predictions 2 and 3**. One feature over the 500-document limit was not compared (listed in the scan) |
| 4. Fresh set and adjudication | holds: 219 features, 61 with a requirement heading, 6 change (2 `unknown`→`supported`, 2 `unknown`→`partial`, 2 `missing`→`partial`), 0 outside predictions. All 35 changed features (29 + 6) were labeled blind by two new Sonnet sessions: 35/35 `positive` from both, 0 disputes or `unknown` (threshold 2). Labeler B quoted 35/35 last lines exactly; labeler A 33/35, its two misses quote the line before a closing fence and the start of a wrapped last line. The final candidate yields a byte-identical packet, so the labels apply to it |
| 5. Evidence | holds: every new evidence item is a heading the judge found at its path and line, and the packet builder re-read each drawn one at the scanned revision |

**Pilot repository (development data, 87 features, work tree, counts only).** As predicted,
exactly the 12 I1.2 `missing` features with a requirement heading move to `partial` (I2.2 the
same), and nothing else changes (0 judge violations). No pilot spec has an `R-` heading.

**Branch review.** `/code-review high`, `/simplify` (four angles), `pr-test-analyzer`,
`silent-failure-hunter`, and an adversarial and counterfactual agent that saw only the engine diff.
- *Fixed through Amendment H52-1:* `R-` risk and release headings, range and removal headings,
  and empty headings counted as identified requirements (adversarial probes; 0 natural cases).
- *Fixed in the replay:* the judge now requires the exact predicted status (including
  `unknown`→`partial` only with a duplicate), every field outside I1.2/I2.2 and I1/I2 identical,
  practice and dimension sets equal, summary counts consistent, and the reason the engine derives
  from status and evidence; a violation fails the run; over-limit features are listed; work-tree
  output is numbered, never named; the packet caches per revision and deduplicates features; the
  comparator test skips only in a shallow clone. Tests were added for the packet section, evidence,
  transitions, reasons, summary and score checks, and every twin against the heading definition.
- *Not changed:* units are counted over the whole assessed set, so a multi-feature set pools them,
  as it already does for requirement lines; a heading and the lines that inherit its ID both
  count (no status depends on the count); a heading and a list item that restate one ID are a
  duplicate (H3a limit); with four 0.1.19 hits the evidence cannot show the headings, so the judge
  checks only that it is unchanged. Equivalent engine refactors suggested by `/simplify` (heading
  level on `Line`, computing headings, inherited lines and definitions once per analysis) were left
  out to keep the measured engine unchanged; `definitionsOf` copies an array per repeated ID
  (quadratic near 1 MB), which predates H52 and is a follow-up.

**Counterfactual (still missed).** An ID that is not the first token (`### Requirement FR-001:
Export`), headings without an ID (`### Requirement 1`), and other ID families. Specs written only
with scenario steps keep E1.4, E1.2 and E2.1 `unknown`; H52c addresses modal scenario steps.

**Known limits.** Both labelers are sessions of one model family
(Sonnet); the fresh Spanish power is low (3 repositories from the `Dado` queries).

**Decision.** Propose H52 with Amendment H52-1 (engine 0.1.20) for merge.

### H52b: qualified and group-infixed IDs read as one ID — **fails gate 1 (an earlier twin suite changes); reverted, owner decides**

Tracking: [#52](https://github.com/jayanez/spec-torque/issues/52). Second of the approved sequence
(H52 merged as engine 0.1.20).
- Pre-registered at `23539ba`. Fresh sources (8 repositories, 4 queries short) frozen at `1ad08ae`,
  26 EN/ES twins at `1a2db10`, Amendment H52b-1 (short forms made resolvable by a qualified
  definition; ASCII ID boundary) at `6cac8f5`, all before the candidate.
- Candidate `7f598d7` (engine 0.1.21), reverted at the commit after it. Comparator 0.1.20
  (`develop`, `297b7ed`).

| Gate | Result |
|---|---|
| 1. Twins, earlier twins, minimal pairs | **fails**: the H52b twins hold 26 of 26 (0.1.20 meets 16, failing exactly the 10 targets), but the H9 twins `namespace-local-en/es` change. Their reference error now names the full ID (`Reference VPC-REQ-02 …` instead of `REQ-02`), which is the H52b rule (the H52b twin `undefined-own-namespace` pins the same message), so prediction 1 contradicted the policy. Every other suite and the minimal pairs are unchanged |
| 2. 716 historical predictions | holds: 0 changed |
| 3, 4. Earlier and fresh sets | not judged (stop rule). Measured for information with the H3 definitions replay (Spec Kit features only): earlier, 7276 features: 152 "no stable identifier" warnings removed, 16 reference errors and 9 duplicate errors added; fresh, 27 features: 64 reference errors removed and 116 added |
| Pilot (counts only) | nothing changes in 87 features |

**What the information scans show, beyond the failed gate.** The 116 added fresh errors are 64
renamed messages (`SEC-REQ-n`, `PRIV-REQ-n` instead of the bare number) and 52 group-infixed
references (`NFR-M-007` …) that 0.1.20 did not read at all. These are defined in the spec on lines
such as `- **NFR-M-007**：…` that have no English or Spanish modal. Admission was left unchanged by
the pre-registration, so the defining line is not a requirement line, its definition does not
count, and the newly read reference becomes an undefined-reference error. A retry would have to make
a new-form ID in a defining position count as a definition (or admit the line), and pre-register
the renamed messages of earlier H9 twins.

**Decision.** H52b stops and the candidate is reverted; engine stays 0.1.20. The owner decides
between a pre-registered H52b-a (the two corrections above, a new fresh set and new labelers) and
stopping. No labels were drawn.

### H52c: scenario steps with a modal are requirement lines — **fails gate 3 (one prediction missed); reverted, owner decides**

Tracking: [#52](https://github.com/jayanez/spec-torque/issues/52). Third of the approved sequence;
H52b failed and was not retried.
- Pre-registered at `fbba64a`. Fresh sources (15 repositories; the Spanish query found 3) frozen
  at `79b7de3`. 24 EN/ES twins, the replay, the judge and Amendment H52c-1 (the earlier twins with
  an entering line and their predicted outcomes) at `ee72b15`, all before the candidate.
- Candidate `a9de2bb` (engine 0.1.21); it, the version commit and the H52c tests were reverted.
  Comparator 0.1.20 (`develop`, `297b7ed`).

| Gate | Result |
|---|---|
| 1. Twins, earlier twins, minimal pairs | holds: 24 of 24 (0.1.20 meets 14, failing exactly the 10 targets); the H52 twins change exactly as Amendment H52c-1 predicts (10 twins, I1.2/I2.2 to `missing` or `partial` with one warning each); every other suite and the minimal pairs unchanged. Not pre-registered: the unit test `tests/normative.test.ts` pinned the old exclusion of scenario lines with a modal (`DADO … DEBEN …`, `GIVEN … MAY …`); the candidate updated it to the new rule |
| 2. 716 historical predictions | holds: 0 changed |
| 3. 137 earlier roots | **fails**: 7874 features, 480 with an entering line, 186 change, **1 item outside the predictions**: in one feature E1.4 moves `missing` → `partial`. Prediction 3 allowed only `unknown` → `supported`. The reasoning ("every entering line has a modal") missed that E1.4 is already `missing` when every admitted line is admitted by an ID without a modal; adding modal steps then makes it `partial`, which is the right result but was not predicted |
| 4. Fresh set | not judged for the gate (stop rule). For information: 340 features, 64 change, 0 items outside the predictions, 1498 entering lines; no packet was drawn and nothing was labeled |
| Pilot (counts only) | for information: 87 features, 5 change (findings only), 0 items outside the predictions |

**Decision.** H52c stops and is reverted; engine stays 0.1.20. The owner decides between a
pre-registered H52c-a (the same rule, prediction 3 allowing E1.4 `missing` → `partial`, the
`normative.test.ts` change listed in advance, a new fresh set and new labelers) and stopping.

### H52c-a: scenario steps with a modal are requirement lines (retry) — **holds; proposed for merge**

Tracking: [#52](https://github.com/jayanez/spec-torque/issues/52). The owner's single retry of H52c
(2026-11-27): the same rule, complete predictions, every test scanned, a new fresh set and new
labelers; a miss would have stopped the #52 sequence.
- Pre-registered at `161976e` (with a traced derivation of every use of the admitted set). Fresh
  sources (16 repositories) frozen at `33bc9cd`. Amendment H52c-a-1 (`ba7e23c`, opposite-obligation
  twins as the rule keys them) and 8 EN/ES twins, the judge for the complete predictions and the
  rewritten `tests/normative.test.ts` (`97d8182`), all before the candidate.
- Candidate `93cb1a5` (the H52c rule; engine 0.1.21, product 0.3.0). Comparator 0.1.20 (`develop`,
  `597df41`). Every gate below was re-run with the judge as hardened by the review (`190eca6`); the
  engine is unchanged after the candidate.

| Gate | Result |
|---|---|
| 1. Twins, earlier twins, tests, minimal pairs | holds: H52c twins 24/24 (0.1.20 meets 14) and H52c-a twins 8/8 (0.1.20 meets 0), each also judged with 0 violations; the H52 twins change exactly as Amendment H52c-1 lists (10); `tests/normative.test.ts` changes as listed; H3 12/14, H3a 20/20, H5 16/16, H5a 22/22, H8 10/10, H9 14/14, H6 16/16 and H6a 12/12 as in 0.1.20; minimal pairs 0 rows changed |
| 2. 716 historical predictions | holds: 0 changed in 220 groups |
| 3. 137 earlier roots and the 15 H52c fresh roots | holds: 8214 features, 544 with an entering line, 250 change, **0 items outside the predictions** (the H52c miss, E1.4 `missing` → `partial`, is now predicted and occurs once). One feature over the 500-document limit was not compared (listed) |
| 4. New fresh set (16 roots) and adjudication | holds: 979 features, 280 with an entering line, 249 change, 0 items outside the predictions. 582 distinct entering lines; 100 drawn (seed 42055) and labeled blind by two new Sonnet sessions, both quoting 100/100 lines exactly. 96 agreed `positive`; 4 fail (2 agreed `negative`: a `MAY` permission and a purpose statement; 2 with one `unknown`: a design-note sentence and a hedged draft note), threshold 5 (5% of 100). No line leaves admission (the rule only adds), so there is no leaving direction |
| 5. Evidence | holds: every new finding and evidence item cites a line the judge found entering, at its path and line |

**Pilot repository (development data, 87 features, counts only).** 12 features have an entering
line; 5 change (findings only, no status), 0 items outside the predictions.

**Branch review.** `/code-review high`, `/simplify` (four angles), `pr-test-analyzer`,
`silent-failure-hunter`, and an adversarial and counterfactual agent that saw only the engine diff.
- *Fixed in the replay (no engine change):* findings are compared whole and as multisets, so a
  changed severity, suggestion or later evidence, or a duplicated finding, is a violation; added
  findings must carry their rule's severity; the allowance for a removed opposite-obligation error
  (predicted impossible) is now a violation; free status moves of E1.2, E2.1, I1.2 and I2.2 need an
  entering spec line; name, schema and rubric versions are compared; synthetic mode also judges
  the twins; the scan fails if the engines classify documents differently or (without an explicit
  flag) if a feature is over the limit; the H52c-a twins and every judge allowance are tested; small
  simplifications (dead structure test, shared key helper).
- *Not changed (known limits, from the adversarial pass):* modals are matched in any case, as for
  every requirement line, so a descriptive step with a lowercase `may`, `should` or `puede`, a step
  that quotes a modal, a template step (`THEN [outcome] SHOULD …`) or a modal in the precondition
  clause (`WHEN a user MUST re-authenticate, THEN …`) is admitted; the natural rate is in gate 4 (4
  of 100 fail, 2 of them permissive or descriptive). `AND`, `BUT`, `Y`, numbered, `+` and bold
  scenario forms were never scenario lines to the engine and are unchanged; a scenario line with an
  ID and no modal stays excluded while its bold or numbered form is admitted (inconsistency that
  predates H52c-a). Narrowing scenario steps to uppercase modals, or widening the step forms, would
  each need a new hypothesis.

**Known limits.** Both labelers are sessions of one model family (Sonnet). The fresh Spanish
power is one query (4 repositories).

**Decision.** Propose H52c-a (engine 0.1.21) for merge.

### H153: Spec Kit command prompts are not discovered — **holds; proposed for merge after 2026-12-12**

Tracking: [#153](https://github.com/jayanez/spec-torque/issues/153). Found in the 0.3.1 pilot
rehearsal (#8): a Spec Kit preset's agent command files (`.specify/presets/<name>/commands/speckit.*.md`,
and a copy kept elsewhere) are admitted, listed and counted towards the 500-document limit. H92a
already excludes framework templates; command prompts are its recorded known limit.
- Rule: a file whose name is `speckit.<command>.md` (any further dot segments, so `.prompt.md` and
  `.agent.md` too; any case, any folder) is framework scaffolding, like an H92a template:
  `isFrameworkTemplate` is true, so it is not a discovery candidate in either mode and an explicit
  `--path`, `--feature`, focus or GitHub tree URL naming it fails with a reason. A single selected
  file is still read. The name, not the folder, decides,
  because Spec Kit writes the same prompts into each agent's own folder (`.claude/commands/`,
  `.github/prompts/`, `.github/agents/`, `.windsurf/workflows/`, a `--commands-dir` of the
  user's choice) and presets and extensions ship them under `commands/`.
- Counterexamples that stay: specs whose names look like commands without being one
  (`specs/014-speckit.plan/spec.md`, `docs/speckit-plan.md`, `docs/my-speckit.plan.md`,
  `speckit.md`, `specs/002-comandos-speckit/especificacion.md`) and other files in command folders
  (`.claude/commands/plan.md`).
- Twins, committed with this entry and before the candidate: 15 excluded and 14 kept paths
  (`fixtures/precision/h153-paths.json`, EN and ES names), and 4 EN/ES scope twins, two with a
  preset and two counterexamples (`fixtures/precision/h153-scopes.json`).
- Comparator: engine 0.1.21 (`develop`, `1546266`). Candidate: engine 0.1.22.

**Predictions.**
1. Path twins: every excluded path is a non-candidate in both modes and every kept path a
   candidate (0.1.21 meets all 29 as candidates); every H92 path twin and H92a scope twin is unchanged.
2. Scope twins: the candidate discovers exactly the listed documents; the scope judge of H92a
   (prediction 5, with command files in the place of templates) reports 0 breaks.
3. Minimal pairs (`precision:replay synthetic`): 0 rows changed.
4. 716 historical predictions (`corpus:report`): 0 changed (no corpus file is named `speckit.*.md`).
5. Pilot repository and one other local Spec Kit repository (development data, counts only,
   `scripts/precision/discovery.ts`): the paths removed are exactly their tracked `speckit.*.md`
   files (10 and 4), none added; a feature leaving the list holds only such files; common features
   are identical; 0 items outside prediction 2's judge in the compared scopes.

Not run, and stated as limits in the decision: the earlier-roots scan (no roots file in this
environment) and a fresh public set with blind labels (no model calls in this run).

**Result.** Pre-registered at `a83c92f`; candidate `40460d4`, final `70be4ca` after the review
(trailing-slash reason, docs and tests; every gate below re-run on it with identical results;
engine 0.1.22, product 0.3.1).
Comparator 0.1.21 (`develop`, `1546266`).

| Gate | Result |
|---|---|
| 1. Path twins, earlier twins | holds: 15 excluded and 14 kept twins in both modes (0.1.21 meets all 29 as candidates); `tests/templates.test.ts` (H92 paths, H92a scopes) and `tests/precision-h92a.test.ts` unchanged and passing |
| 2. Scope twins | holds: the 4 EN/ES twins discover exactly the listed documents; the scope judge reports 0 breaks |
| 3. Minimal pairs | holds: 0 rows changed, 0 regressions |
| 4. 716 historical predictions | holds: 0 of 36 observations and 0 of 220 metric groups changed |
| 5. Local Spec Kit repositories | holds in kind, **count misstated**: workspace 693 → 689 and GitHub mode 1441 → 1437 paths, every removed path a `speckit.*.md` file, none added; 2 features leave the list (the two `commands/` folders, no other file in them); 110 common features identical; 2 scopes compared (1 kept, 1 emptied): 0 findings, decisions or edges removed or added, 0 breaks; evidence 0 invalid in either arm. The 4 removals are the 4 files of the second repository (the project #153 was observed on). The prediction also counted 10 files of the pilot repository, but they lie under `.specify/templates/overrides/` and were already excluded by H92a, so nothing changes there. No change falls outside the prediction; the count was a pre-registration error and is not amended |

Tests: `tests/precision-h153.test.ts` failed (4 of 5) on the comparator and passes on the
candidate. `npm run check` (376 tests) and `npm run package:integrations` are green.

**Known limits.** Not run: the earlier-roots scan (no roots file in this environment) and a fresh
public set with blind labels (no model calls in this run); both are open for the maintainer. A user
file literally named `speckit.<word>.md` is excluded wherever it is. Spec Kit skills
(`.claude/skills/speckit-plan/SKILL.md` and the other `skills/` layouts) and TOML or `.mdc` command
files are not covered; skills folders can still be discovered in GitHub mode, where the full path
matches the name rule.

**Branch review.** Code review, simplification, and test and silent-failure review (agent sessions).
- *Fixed:* a trailing slash on an explicit scope (`--path …/speckit.plan.md/`) skipped the reason;
  the command check is one predicate shared by discovery and the reason; the GitHub test also checks
  that command prompts are never fetched. The workbench **Import** button selects files, never a
  folder (`webkitRelativePath` is empty), so its template filter never runs; files the user selects
  are explicit input and are read, and the docs say so instead of claiming the import drops them.
- *Not changed:* the H92 sentence "the workbench folder import drops them too" (architecture) predates
  this change and describes a filter that cannot run with the current file input; recorded as a
  follow-up for the maintainer.
- *Not changed (follow-up):* an explicit folder that holds only command prompts (`--path
  .claude/commands`, a GitHub tree URL to it) reads an empty set without a reason, as an H92
  folder holding only templates already does. Naming the cause needs the excluded paths at read
  time, which the path-only index does not keep; it is left to its own issue.

**Decision.** Propose H153 (engine 0.1.22) for merge after the stable freeze (2026-12-12, #154).

### Engine 0.1.23: fixes from the independent review of 0.4.0 — **bug fixes, not a hypothesis; replay unchanged**

Not pre-registered: these are correctness and safety fixes found by the independent Codex review of
`1546266..8af242d` (14 confirmed findings, 2 rejected as matching the documented contract), not a
change of what the engine counts. They change the change report (`src/core/changes.ts`: exact,
bounded ID ranges with both endpoints checked; a linear defining-position match with the same
results; fences closed only by a run of the same character at least as long; a line's own
`SPEC-<n>` still checking the other features with that number; opposite-obligation conflicts matched
by the earlier obligation's text instead of its line; scope features taken from the documents read)
and discovery (git paths with a literal backslash and documents whose parent folder resolves outside
the root are fixed exclusions). Each fix has a test that fails on 0.1.22.

| Gate | Result |
|---|---|
| Minimal pairs (`precision:replay synthetic --baseline origin/develop`) | 0 rows changed, 0 regressions |
| 716 historical predictions (`corpus:report --baseline origin/develop`) | 0 of 36 observations and 0 of 220 metric groups changed |

**Known limits.** `scripts/measure-changes.ts` (the #128 histories) was not re-run: its repositories
are not in this environment. The analysis-side definition match (`analyze.ts` `definingId`) has the
same quadratic backtracking; its fix belongs to `release/v0.3.2` and will be forward-ported, after
which both could share one matcher. The analysis-side fence toggle (`analyze.ts`) does not track
fence lengths either; it is unchanged here.

### H94: coordinated subjects are one E2.1 obligation — **fails gate 4 (adjudication); reverted and stopped (owner decision)**

Tracking: [#94](https://github.com/jayanez/spec-torque/issues/94). Pre-registered in
[docs/precision-h94.md](precision-h94.md) (seven rules, owner decisions Q1–Q5 of 2026-11-29).
- Baseline B94 = `develop` at `5fd7fba` (engine 0.1.23), fixed and revalidated by Amendment H94-2
  (`ddbc848`), which also froze the 20 fresh sources, the judge (`scripts/precision/e21-judge.ts`)
  and the packet option (`subject-packet.ts --practice E2.1`), all before the candidate.
- Candidate `931a94b`, final `8049b8b` (same results, faster; engine 0.1.24): `coordinatedSubject`
  in `src/core/linear-match.ts`, equal to the frozen reference policy on 618,000 generated lines
  and linear on 200,000-character subjects. Reverted in `ca6970c` and `26c5be2`: the engine stays at
  0.1.23.

| Gate | Result |
|---|---|
| 1. Twins, earlier twins, tests, minimal pairs | holds: H94 twins 44/44 (B94 meets 30, failing exactly the 14 targets); the H94 test fails on B94 and passes on the candidate; the judge finds the 14 target lines exempt and 0 violations; H3 12/14, H3a 20/20, H5 16/16, H5a 22/22, H6 16/16, H6a 12/12, H7 20/24, H7a 24/24, H8 10/10, H9 14/14, H52b 16/26, H52c 24/24, H52c-a 8/8, H85 13/13, H104 26/26, H104a 41/41, H106 40/40, as on B94, 0 regressions; `npm run check` (467 tests) and `npm run package:integrations` green; minimal pairs 0 rows changed, 0 regressions |
| 2. 716 historical predictions | holds: 0 of 36 observations and 0 of 220 metric groups changed |
| 3. Earlier roots (137, 15 H52c, 16 H52c-a; reconstructed, Amendment H94-3) | holds: 167 of 168 roots (one repository no longer exists), 9024 features, 722 with an exempt line, 954 E2.1 findings removed (E2.1 `partial` → `supported` 60 times, `missing` → `supported` once), **0 items outside the predictions**. One feature over the 500-document limit was not compared (listed). Run after gate 4 had failed and H94 was stopped, to complete the record |
| 4. Fresh set (20 roots) and adjudication | **fails**: 502 features, 58 with an exempt line, 82 E2.1 findings removed, 0 items outside the predictions, 0 features over the limit. All 82 distinct lines labeled blind by two new Sonnet sessions (seed 42094), both quoting 82/82 lines exactly: 44 agreed `negative`, **38 fail** (35 agreed `positive`, 3 disagreements, 0 `unknown`), threshold 4 (5% of 82) |
| 5. Evidence | holds: every removed finding and every new E2.1 evidence item cites an exempt line at its path and line (judged per feature) |

**Why it fails (development data for the owner, counts only).** The rule reads one physical line.
Of the 82 lines, 41 are hard-wrapped first lines whose statement continues on the next line (the
continuation is excluded by rule 7, the first line is not): 23 of them fail, mostly because the
rest of the statement adds a second action, a second modal or a second sentence. The other 41
lines are complete on their line: 15 of them fail, where the labelers read a predicate such as
"accept one address or a list and take precedence" or two parties that each act ("The API and the
UI MUST offer …") as several obligations. The closed party list and the one-predicate test (rule 3,
no `and` after the modal) do not catch these. The 82 removed findings come from 12 of the 20 roots.

**Not run.** Prediction 4 (the pilot repository is not in this environment).

**Branch review.** Code review, simplification, and test and silent-failure review (agent sessions).
The engine findings no longer apply after the revert.
- *Fixed after the gates, in the harness only (no gate result depends on it):* the judge's
  entry check compared a URL with a path, so a run through a symbolic link or a path with spaces
  printed nothing and exited 0; it now compares real paths. The judge also fails a run that judged
  no feature or compared one engine with itself. `subject-packet.ts` refuses a practice other than
  E1.3 without its own proposition and guide, and fails on an empty packet. The judge has unit
  tests (each allowance and each violation). The scan above was run with the direct path, and the
  hardened judge reproduces 0 violations between B94 and the candidate on the twins.
- *Not changed (known limit of the judge, for H94a):* an E2.1 move is checked for direction, not
  recomputed, so a candidate that reported `supported` where only some lines are exempt would pass
  the scan; the twins pin the exact status.

**Known limits.** Both labelers are sessions of one model family (Sonnet). The fresh Spanish power is
one query (4 repositories), which removed 1 finding. One root (`devclinton/putio-sync`) holds 47 of the
82 removed findings.

**Decision.** H94 stops (stop rule): the candidate is reverted and `ENGINE_VERSION` stays 0.1.23.
No rule was retuned after the labels. The owner chose to stop rather than pre-register an H94a
(2026-12-01): even the lines complete on their own line fail 15 of 41, so judging the whole
hard-wrapped statement would not bring the failures under the threshold. #94 closes with this
record; a coordinated subject with one modal and one predicate remains reported by E2.1, a known
limit of the practice. The serial precision lane continues with #152. The judge, the packet option
and Amendment H94-2 stay for any later attempt.

### H152: Spanish obligatory modals in E2.1 — **fails gate 4 (adjudication); reverted, owner decides**

Tracking: [#152](https://github.com/jayanez/spec-torque/issues/152). Pre-registered in
[docs/precision-h152.md](precision-h152.md) (draft of PR #157, frozen by Amendment H152-1 on
2026-12-01, before the candidate): E2.1 also reads `DEBEN`, `DEBERÁ` and `DEBERÁN`, with the Unicode
boundaries of the engine's `modal`; the conjunction stays `and`/`y` (`e` is a recorded limit).
- Baseline B152 = `develop` at `7c225bd` (engine 0.1.23), after H94 stopped without a candidate.
  Amendment H152-1 (`bb77e00`) froze the twins, the reference policy (`h152-policy.ts`), the judge
  (`h152-judge.ts`), 13 fresh sources, the packet option (`subject-packet.ts --direction added`, seed
  42152) and two Sonnet labelers; it adds the versioned expectation for the H94 control
  `unmatched-modal-es` as a new row written against the current E2.1. Amendment H152-2 recorded the
  reconstructed gate 3 roots before gate 3 was run. Gate 4 was kept as drafted after the owner was
  asked, before freezing, whether coordinated subjects should change it.
- Candidate `55b6dc7` (engine 0.1.24): the modal search of `conjoinedObligation` and
  `compoundObligation` in `src/core/linear-match.ts`, linear, equal to the reference policy on more
  than a million generated lines. Reverted in `4b7d213`: the engine stays 0.1.23.

| Gate | Result |
|---|---|
| 1. Twins, earlier twins, tests, minimal pairs | holds: H152 twins 29/29 (B152 meets 19, failing exactly the 9 Spanish targets and the versioned row); the #152 test fails on B152 (those 10 cases) and passes on the candidate; H3 12/14, H3a 20/20, H5 16/16, H5a 22/22, H6 16/16, H6a 12/12, H7 20/24, H7a 24/24, H8 10/10, H9 14/14, H52 28/38, H52b 16/26, H52c 24/24, H52c-a 8/8, H85 13/13, H104 26/26, H104a 41/41, H106 40/40, as on B152, 0 rows changed; H94 30/44 → 29/44, the only change the H94 control `unmatched-modal-es`, superseded by the versioned row as predicted; the judge on the twins: 10 changed features, 9 findings added, 0 violations; `npm run check` (472 tests) green; minimal pairs 0 rows changed, 0 regressions |
| 2. 716 historical predictions | holds: 0 of 36 observations and 0 of 220 metric groups changed |
| 3. Earlier roots (137, 15 H52c, 16 H52c-a, 20 H94 fresh; reconstructed, Amendment H152-2) | holds: 187 of 188 roots (UMMAYA no longer exists), 9526 features, 178 with a newly failing line, 377 E2.1 findings added (E2.1 `supported` → `partial` 64 times, `supported` → `missing` once), **0 items outside the predictions**. One feature over the 500-document limit was not compared (listed: `raphaelmansuy/edgequake` `specs/001-benchmark`) |
| 4. Fresh set (13 roots) and adjudication | **fails**: 1372 features, 78 with a newly failing line, 169 E2.1 findings added (E2.1 `supported` → `partial` 30 times, `partial` → `missing` once), 0 items outside the predictions; one feature over the limit listed (`gonzalezpazmonica/savia` `.claude/commands`). 159 distinct added lines; 100 drawn with seed 42152 and labeled blind by two new Sonnet sessions, both quoting 100/100 lines exactly: 64 agreed `positive`, **36 fail** (35 agreed `negative`, 1 disagreement, 0 `unknown`), threshold 5 (5% of 100) |
| 5. Evidence | holds: every added finding and every E2.1 evidence item that left cites a newly failing line at its path and line (judged per feature) |
| 6. Spanish power | not low-power: 172 newly flagged fresh lines, 159 distinct added lines (the `"y DEBERÁN"` query was short: 1 repository of 4) |

**Why it fails (development data for the owner, counts only).** 35 of the 36 failing lines carry one
obligatory modal; of the 33 sampled lines with two or more modals, 32 passed. The failures are of the
kind E2.1 also reports in English and the owner's H94 Q1 rule reads as one obligation: a
coordinated subject or a list of things with one modal and one predicate (`Los periodos Hoy, Semana y
Mes deberán calcularse …`), a `y` inside a clause before the modal, and hard-wrapped lines whose
statement continues. By a rough context check, 13 of the 36 failures are wrapped or continued lines.
The 36 come from 8 of the 9 sampled roots; one root (`pluque01/orza`) holds 14. Widening E2.1 to
Spanish carries the English rule's known imprecision on one-modal lines (H94) into Spanish.

**Not run.** Prediction 4 (the pilot repository is not in this environment).

**Matcher unification, a separate commit.** `194aa4e` makes the analysis `definingId`
(`line-start.ts`) and the change report `definingId` (`changes.ts`) share one linear
defining-position matcher. No behaviour change, engine unchanged: both match the former patterns
verbatim on every sequence of up to four parts and 300,000 random lines; replayed against the
reverted tip `4b7d213`, the minimal pairs change 0 rows, the 716 historical predictions 0 of 36
observations and 0 of 220 metric groups, and the H3, H3a, H5a, H52 and H52b definition twins 0 rows.

**Known limits.** Both labelers are sessions of one model family (Sonnet). The gate 3 and 4 roots are
reconstructions at their pinned commits. The versioned row for `unmatched-modal-es` never applied:
with the candidate reverted, the H94 test no longer reads `supersedes` rows (that part of H152-1's
harness change is removed with this record; `verification.ts` keeps the optional field, which it
needs to parse the H152 twins and never acts on), so an unrelated move to 0.1.24 cannot activate it.
The judge passes a candidate that changes nothing (it checks that every change is predicted, not that
the predicted change happens); the twin test pins the change.


**Branch review.** Code review, simplification, and test and silent-failure review (agent sessions).
- *Fixed after the gates, in the harness only:* the judge did not check the E2.1 evidence lines a
  candidate gains once it loses one; it now allows at most as many gained as lost lines, each an
  existing spec line that is not newly failing, and kept lines unchanged. The synthetic mode refuses
  engines that classify the twins differently, and the added-finding count is a multiset. The judge
  test now uses set scores, so the E2 and total rules are exercised, and asserts each violation
  message exactly. `h152-policy.ts scan` reads from the repository root, leaves out H152's own files
  and exits 1 unless it finds exactly the two recorded lines. Re-run with the hardened judge against
  the candidate `55b6dc7` and recorded in Amendment H152-3 of the pre-registration (both runs): the same totals and 0 violations on the twins, the fresh roots and the gate 3 roots.
- *Matcher test:* the equivalence test also walks every combination of heading, list marker,
  checkbox, bold or code mark and ID in grammar order; the older 20,000-line reference loop it
  supersedes is removed.
- *Not changed:* `e21-judge.ts` and `h152-judge.ts` share about 60 lines; sharing them would edit
  H94's frozen judge, so it is left for the next judge.

**Decision.** H152 stops (stop rule): the candidate is reverted and `ENGINE_VERSION` stays 0.1.23. No
rule was retuned after the labels. **Owner decision (2026-12-01): pre-register a narrowed H152a**, in
which `DEBEN`, `DEBERÁ` and `DEBERÁN` count only on lines with two or more obligatory modals, with a new
fresh set and new labelers, run in its own session; #152 stays open. The motivating counts are the
exploratory ones above (35 of the 36 failing lines carry one modal; 32 of the 33 sampled lines with
two or more modals pass). They motivated H152a after the labels were seen and cannot be reused as its
evidence: H152a is measured only on its own fresh set and labels. The Spanish plural and future modals
remain a known E2.1 recall gap, and #52's block admission (W5) is measured on the E2.1 rule on
`develop`.

### H152a: Spanish plural and future modals in E2.1, on lines with two or more obligatory modals — **holds; lands in engine 0.1.24**

Tracking: [#152](https://github.com/jayanez/spec-torque/issues/152). Pre-registered in
[docs/precision-h152a.md](precision-h152a.md) (frozen in `88364ff` before the candidate; Amendment
H152a-1 in `e10f68e` recorded the fresh set, the power check and the gate 3 roots before the candidate).
The owner's narrowed retry after H152: E2.1 reads `DEBEN`, `DEBERÁ` and `DEBERÁN` only on lines with two
or more obligatory modals (`MUST`, `SHALL`, `DEBE`, `DEBEN`, `DEBERÁ`, `DEBERÁN`); `MUST`, `SHALL` and
`DEBE` keep the B152a rule byte for byte, so no line becomes newly passing.
- Baseline B152a = `develop` at `6e6cd02` (merge of #169, engine 0.1.23). H152's exploratory counts
  (35 of 36 one-modal failures, 32 of 33 multi-modal passes) motivated H152a and are not evidence for
  it; H152's fresh roots are gate 3 roots here.
- Candidate `3e9c8e9` (engine 0.1.24): `conjoinedObligation` and `compoundObligation` in
  `src/core/linear-match.ts`, linear (each pattern searched once per line from a fixed start, the modal
  count stops at two), equal to the frozen reference policy on the generated corpus and the twins.
  Findings keep the 98b code `E2.1.compound-obligation`. The review commit `49e55f1` changes no behaviour
  (replay 0 rows and the twins 44/44 against `3e9c8e9`; judge on the twins 0 violations against B152a).

| Gate | Result |
|---|---|
| 1. Twins, earlier twins, tests, minimal pairs | holds: H152a twins 44/44 (B152a meets 34, failing exactly the 10 Spanish targets); `tests/precision-h152a.test.ts` red run on B152a fails those 10 and passes on the candidate; H152 twins 19/29 → 27/29, the 8 predicted two-modal Spanish targets and no other (`coordinated-parties-es` and the versioned row stay as on B152a); H94 30/44, H6 16/16, H6a 12/12, H7 20/24, H7a 24/24, H85 13/13, H104 26/26, H104a 41/41, H106 40/40, 0 rows changed; the suites in other layouts (H3, H3a, H5, H5a, H8, H9, H52, H52b, H52c, H52c-a) are covered by the policy scan (0 differing lines in 279 tracked files) and `npm run check` (480 tests: 477 pass, 3 skipped; 0 fail); judge on the twins: 10 changed features, 9 findings added, 0 violations; minimal pairs (`replay.ts synthetic`) 0 rows changed |
| 2. 716 historical predictions | holds: 0 of 36 observations and 0 of 220 metric groups changed |
| 3. Earlier roots (H152's 187 gate 3 roots and 13 fresh roots; reconstructed, Amendment H152a-1) | holds: 200 of 200 roots, 10898 features, 74 changed, 143 E2.1 findings added (E2.1 `supported` → `partial` 21 times), **0 items outside the predictions**. Two features over the 500-document limit listed, not compared (`raphaelmansuy/edgequake` `specs/001-benchmark`, `gonzalezpazmonica/savia` `.claude/commands`), as in H152 |
| 4. Fresh set (10 new roots) and adjudication | **holds**: 186 features, 12 changed, 30 E2.1 findings added (E2.1 `supported` → `partial` 6 times), 0 items outside the predictions, none over the limit. 30 distinct added lines, all labeled (seed 52152 unused: fewer than 100) blind by two new Sonnet sessions, both quoting 30/30 target lines exactly: **30 agreed `positive`, 0 fail**, threshold 2 |
| 5. Evidence | holds: every added finding and every E2.1 evidence item that left cites a newly failing line at its path and line (judged per feature) |
| 6. Power | holds: 30 items (at least 20 required); 30 newly flagged fresh lines. The 30 come from 5 of the 10 roots (9, 8, 8, 3, 2) |

**Fresh set.** Selected by the frozen script from metadata and code-search hits only: `"y DEBERÁ"
path:specs` 4 (short), `"y DEBEN" path:specs` 5, `"y DEBERÁN" path:specs` 0 (short), `"y deberá"
filename:spec.md` 1 (short; code search ignores case). The pre-candidate power check counted 30
distinct newly flagged lines, so no reserve query was used.

**Not run.** Prediction 4 (the pilot repository is not in this environment).

**Branch review.** Code review (no engine defect; an independent fuzz of 2,000,000 generated strings,
markers included, found 0 divergences from the policy), simplification, and test and silent-failure
review (agent sessions).
- *Fixed, no behaviour change (`49e55f1`):* the Spanish forms are declared once in the matcher; the
  policy-equivalence corpus now reaches the H152a branch more than 10,000 times and compares the line
  rule after marker stripping, with explicit cases for the owner's examples; timing cases scan whole
  Spanish runs; the H152 test asserts exactly 8 twins leave its B152 pin; the long-s fold of the modal
  count is documented.
- *Recorded, not changed (frozen harness; no gate result depends on them):* the power check counts
  every document line, not only requirement lines, and ignores the document limit, so it is an upper
  bound on gate 4's size (gate 6 is decided on the 30 actual items); `h152a-sources.ts` does not read
  code search's `incomplete_results`, does not write its skip reasons and overwrites its output when
  re-run, so a short query may reflect a partial search page (no reserve was triggered); the judge
  scan does not report per-root coverage or files over 1 MB that `snapshot` skips; `h152a-policy.ts
  scan` prints but does not fail on a newly passing line (none is possible by construction). For the
  next hypothesis.

**Known limits.** Both labelers are of one model family (Sonnet), and four of the 30 lines were noted
by a labeler as close calls (clarification answers and wrapped lines). The gate 3 roots are
reconstructions. One-modal Spanish lines with `DEBEN`, `DEBERÁ` or `DEBERÁN` stay unflagged while their
English twins keep the finding, and a one-modal `DEBE` line keeps its finding: a recorded EN/ES
limit, not a silent one (CONSTITUTION §9).

**Decision.** H152a holds every gate and lands: `ENGINE_VERSION` 0.1.24. No rule, threshold, query,
seed or label was changed after the candidate existed. #152 closes with this record. The serial
precision lane continues with #63.

### H171: Spanish requirement IDs `RF-` and `RNF-` — **fails gate 4 under the frozen judge; reverted, owner decides**

Tracking: [#171](https://github.com/jayanez/spec-torque/issues/171) (narrowed by the owner on 2026-12-01 to `RF-`/`RNF-`; ranges
are #173). Pre-registered in [docs/precision-h171.md](precision-h171.md) (frozen in `abf911b` before the candidate;
Amendment H171-1 in `bf6ef5a` recorded the fresh set, the power check and the gate 3 roots; Amendment H171-2 records the
judge defect). A `develop`-only change for 0.4.0: there is no 0.3.2 backport.
- Baseline B171 = `develop` at `269aa7a` (engine 0.1.24). The counts in #171, the H2c numbers and the exploratory
  development-set measurement motivated the design and are not evidence.
- Design: `RF-`/`RNF-` are read for identification, definition, references, clarification, range starts and (RNF) P2.3, and
  an `RF`/`RNF` ID named on any spec line resolves references to it; admission (`analyze.ts:43`) is unchanged, so neither
  the H2c cross-reference flood nor the H2d exclusions can occur. Plan and tasks references count only in features whose spec
  uses the family (the H8 gate), so a radio code `RF-433` is no reference.
- Candidate `48ba47c` (engine 0.1.25), reverted by `a7dd81d`; the engine stays 0.1.24.

| Gate | Result |
|---|---|
| 1. Twins, controls, minimal pairs | holds: 40 of 40 twins (B171 meets exactly the 21 recorded); judge on the twins 0 violations; `replay.ts synthetic` 0 rows; spike-58 rows L58-41, L58-43 and L58-47 now meet their expectation, L58-44 unchanged; the earlier 480 tests pass (`npm run check` then failed only on the README engine badge, the version bump of a landing) |
| 2. 716 historical predictions | holds: 0 of 36 observations and 0 of 220 metric groups changed (they contain no `RF`/`RNF` ID, so this says nothing about the change) |
| 3. Earlier roots (210) and H2c development roots (17) | **fails under the frozen judge**: 15 violations on the 210 roots (11,084 features, 160 with a token, 152 changed, 2 over the limit listed), 0 on the 17 development roots; every violation is the judge defect below. Hardened judge: 0 violations, same totals |
| 4. Fresh set (16 roots) and adjudication | **fails under the frozen judge**: 102 features, 42 with a token, 37 changed, 7 violations, all the judge defect; hardened judge 0 violations, same totals. No packet was drawn and no labeler started |
| 5, 6 | not reached (stop rule) |

**The defect.** The frozen judge tested evidence items for a token in the engine's evidence text, cut at 300 characters; all 22
violations are lines with the token past that point (Amendment H171-2). The stop rule keeps the frozen result.

**What the measurements say, for the owner's decision (hardened judge, 0 violations everywhere).**
- Nothing changed in the 11,084 + 102 + 159 features judged without a token (isolation holds, prediction 2). In features with
  a token the changes are exactly the predicted classes: gate 3 removed 701 `missing-identifier` warnings and added 82
  `undefined-reference` errors (9,919 references read, 0.8% undefined), no duplicate-identifier error; I1.2/I2.2 moved
  `missing`→`partial` 80, `missing`→`supported` 15, `unknown`→`supported` 11; I2.3, C1.3 and C2.3 `missing`→`partial` 124
  each; P2.3 3. The fresh set: 312 warnings removed, 9 undefined references (of 2,391), 28 duplicate-identifier errors,
  I1.2 `missing`→`partial` 22 and `supported` 4, traceability practices 25 to 26.
- **The modal-less limit is large.** Of the spec lines with a token outside fences, 92% (6,471 of 7,009) in gate 3, 80% (563 of
  703) in the fresh set and 73% in the development set have no recognized modal; 4,410, 270 and 442 of them are in defining
  position. They stay unadmitted, so I1.2 is `partial` rather than `supported` in most features that move. Recognizing `RF`
  does not make a Spanish `RF-001: El sistema guardará…` specification score like its `FR-` twin; that needs a separate
  admission hypothesis (defining-position admission for `RF`/`RNF` only, which cannot add the H2c cross-references because
  they are not in defining position), and it is not part of this one.
- The 28 duplicate-identifier errors of the fresh set and 24 of the development set come from scopes that keep several
  documents each numbering `RF-001`, as for `FR-`.

**Branch review** (code review, simplification of the diff, test and silent-failure review; agent sessions). Fixed: the judge
defect (Amendment H171-2). Recorded for a retry, not changed (the frozen harness and candidate are not edited after the gates):
the three engine points (P2.3 word boundary, same-family range start, own-namespace collection), the judge's weak 3a check,
its handling of fewer heading units and of scans with no token feature, the packet's silent short draw, and the sources
script's handling of incomplete code-search pages (list in Amendment H171-2).

**Decision.** H171 fails gate 4 as frozen and stops: the candidate is reverted and `ENGINE_VERSION` stays 0.1.24. #171 stays
open. The failure is the harness's, and every measurement with the hardened judge holds, so the owner may authorize a
pre-registered **H171a**: the same rule with the three engine points settled, the judge hardened as listed, a new fresh set and
new labelers (the fresh set of H171 was scanned, so it is a gate 3 root there). A decision about admission by defining
position for `RF`/`RNF` is separate.

### H171a: Spanish requirement IDs `RF-` and `RNF-` — **holds; lands in engine 0.1.25**

Tracking: [#171](https://github.com/jayanez/spec-torque/issues/171). Pre-registered in [docs/precision-h171a.md](precision-h171a.md) (frozen in
`9367a06` before the candidate; Amendment H171a-1 in `d297b40` recorded the fresh set, the power check and the gate 3 roots).
The owner's retry of [H171](#h171-spanish-requirement-ids-rf--and-rnf---fails-gate-4-under-the-frozen-judge-reverted-owner-decides)
(2026-12-02): the same rule, plus the three engine points its branch review found (P2.3 word boundary for `RNF`, a Spanish ID ends
a range only before another Spanish ID, namespaces joined within a family class), the hardened judge frozen for every gate, a new
fresh set and new labelers. A `develop`-only change for 0.4.0: no 0.3.2 backport.
- Baseline B171a = `develop` at `0a7f472` (merge of #179, engine 0.1.24). H171's measurements motivated the retry and are not
  evidence for it; H171's 16 fresh roots are gate 3 roots here. The modal-less limit (73% to 92% of `RF` lines unadmitted) is a
  recorded limit, not part of the hypothesis.
- Design: `RF-`/`RNF-` are read for identification, definition, references, clarification, range starts and (RNF) P2.3; an
  `RF`/`RNF` ID named on any spec line resolves references to it; plan and tasks references count only in features whose spec uses
  the family; admission (`analyze.ts:43`) is unchanged, so neither the H2c cross-reference flood nor the H2d exclusions can occur.
- Candidate `bbda9ca` (engine 0.1.25). The review commit `f84478f` changes no behaviour (one definition of the Spanish families;
  613 features of the fresh and development roots analyze identically, the twins and 499 tests are unchanged).

| Gate | Result |
|---|---|
| 1. Twins, controls, minimal pairs | holds: 50 of 50 twins (B171a meets exactly the 29 recorded), judge on the twins 0 violations, `replay.ts synthetic` 0 rows, spike-58 rows L58-41, L58-43 and L58-47 meet their expectation, L58-44 unchanged, L58-48 to L58-50 as on B171a; `npm run check` (499 tests: 494 pass, 5 skipped, 0 fail) and `npm run package:integrations` pass |
| 2. 716 historical predictions | holds: 0 of 36 observations and 0 of 220 metric groups changed (they contain no `RF`/`RNF` ID, so this says nothing about the change) |
| 3. Earlier roots (226) and H2c development roots (17) | holds: 226 roots, 17,584 features (every feature with an active document), 234 with a token, 189 changed, **0 violations**; 3 features over the 500-document limit and 6 Markdown files over 1 MB listed, not judged. Development roots: 422 features, 150 with a token, 66 changed, 0 violations |
| 4. Fresh set (10 new roots) and adjudication | **holds**: 191 features, 116 with a token, 48 changed, **0 violations**; 100 items drawn (50 spec, 50 plan and tasks; seed 71173; 484 and 223 distinct lines), all labeled blind by two new Sonnet sessions: **97 agreed `positive`, 3 agreed `negative`** (a template placeholder `(RF-3)`, a validator's accepted ranges `RNF-01 a RNF-19`, `RNF-13` as a malformed test input), 0 `unknown`, 0 disagreements; threshold 5. Labeler A quoted 100 of 100 target lines exactly, labeler B 99 (one quote cut short); both labeled all 100 lines Spanish |
| 5. Evidence | holds: every added finding and new evidence item is one the judge accepts, at its path and line (predictions 3a to 3h) |
| 6. Power | holds: 100 items, all labeled Spanish by both labelers (at least 40 and 30 required) |

**Measured effect (hardened judge, 0 violations everywhere).**
- Features without a token are identical (prediction 2); in features with a token only the predicted classes change.
- Gate 3 (226 roots): 1,013 `missing-identifier` warnings removed; 12,310 references read, 91 undefined (0.7%); 28
  `duplicate-identifier` errors (scopes that keep several documents each numbering `RF-001`, as for `FR-`); I1.2/I2.2 `missing`→`partial`
  102, `missing`→`supported` 19, `unknown`→`supported` 11; I2.3 150, C1.3 and C2.3 149 each `missing`→`partial`; P2.3 4.
- Fresh set: 78 warnings removed, 7 undefined references of 452 read, I1.2 `missing`→`partial` 16 and `supported` 5, traceability
  practices 12 to 14, P2.3 32 (RNF-heavy specifications).
- **The modal-less limit stays.** Of the spec lines with a token outside fences, 91% (7,034 of 7,712) in gate 3, 89% (484 of 546) in the
  fresh set and 73% in the development set have no recognized modal (4,680, 197 and 442 in defining position, 296, 200 and 126
  table rows). They stay unadmitted, so I1.2 is mostly `partial`. A defining-position admission for `RF`/`RNF` is a separate
  hypothesis; these counts size it.

**Branch review** (code review, simplification, test and silent-failure review; agent sessions). Fixed: the Spanish-family
literals were declared in four places (`f84478f`, no behaviour change). Recorded, not changed (the frozen harness and candidate are
not edited after the gates; no gate result depends on them):
- Engine: own namespaces are collected only from admitted spec lines and headings, so `SRS-RF-01: El servicio guardará…` (no
  modal) does not make `SRS` an own namespace and a citation `SRS-RF-09` raises no undefined-reference error, while its `FR-` twin does
  (a recorded EN/ES limit of the modal-less limit; reported by two reviewers, no twin covers it).
- Judge: the nearest-heading search of prediction 3a ignores fences and does not stop at an unindented `RF-` line, and the
  chain rule of 3d is within one document, so each can report a false violation (none occurred in any scan); a scan does not
  fail when it changes nothing; the judge's modal count lacks the calendar-`May` exceptions (prediction 5 counts are slightly
  low); twins compare finding codes only by practice, line and status.
- Sources script: reserve mode drops the previous run's skipped and incomplete records, and per-repository calls are not
  retried (none failed in the run). CI uses a depth-1 checkout, so the judge-against-B171a test is skipped there.

**Known limits.** Both labelers are of one model family (Sonnet), and the lines labeled negative show that the identifier test is
decided on the line, not on the specification. The gate 3 roots are reconstructions. All limits of the policy hold: modal-less
`RF` lines, an `RF-433` token on a requirement line, wider resolution for `RF`/`RNF` than for `FR-`, the prefixed and cross-feature
citations, and `RF-01a`.

**Decision.** H171a holds every gate and lands: `ENGINE_VERSION` 0.1.25, with `docs/architecture.md`, `docs/es.md`, the README and
`docs/rubric.md` updated. No rule, threshold, query, seed or label was changed after the candidate existed. #171 stays open for the
owner (ranges are #173; a defining-position admission for `RF`/`RNF` is a separate hypothesis).

### H187: Spec Kit contracts and research are read with the feature — **holds; lands in engine 0.1.26**

Tracking: [#187](https://github.com/jayanez/spec-torque/issues/187). Pre-registered in [docs/precision-h187.md](precision-h187.md) (frozen in
`d2a682f` before the candidate, with Amendment H187-1: roots, judge and twins). Found in the #8 pilot (sessions F and G, 0.3.1).
Engine slot 1 of the post-pilot wave (#154), before #176. A `develop`-only change for 0.4.0: no 0.3.2 backport.
- Baseline B187 = `develop` at `ef275c8` (engine 0.1.25). Candidate `11f9ffb` (engine 0.1.26); review fixes `6dd213b` and `1c8a777`
  (path scopes, change report, Claude pane; no assessment change), judge fixes `9818c3d` (Amendment H187-2).
- **Design.** How the roles feed the practices was read from `analyze.ts` and `catalog.ts`: C2.4 reads plan lines only and the E1.2,
  E1.4, E2.1, I1.2 and I2.2 ratios read spec requirement lines only, so a `context` document (`data-model.md`, `quickstart.md`) never
  supplies C2.4 or E1.2 evidence. Evidence must cite a document and a line (CONSTITUTION §3), so a contract can supply C2.4 evidence
  only with a role C2.4 reads. **Contracts are plan documents** by path (Spec Kit writes them in the plan's Phase 1), whatever their
  file name: they count toward the score through the plan-role practices (C2.4, C2.1, C1.2, I2.4, I3.2 and the reference practices)
  and never toward the spec ratios; a bound stated only in a contract does not make E1.2 `supported`. **Research is context** with
  context-only lines (as checklists, H7a): it counts through the all-role practices and is never requirements text, an open decision
  or a change-report check. Alternatives not taken: `context` for contracts (no C2.4 evidence, the issue's gap stays), `spec` (their
  modal lines would enter the spec ratios and raise `missing-identifier` warnings), a new role (a schema change for every host).
- **R4.** A requested path with no indexed document fails with `<path> holds no analyzed document.` (`ScopeError`, reason `path`). The
  focus folder keeps its implicit reading; the Claude pane now reads its focus implicitly rather than as `--path`.

| Gate | Result |
|---|---|
| 1. Twins, suites | holds: 16 of 16 EN/ES twins (all 16 fail on B187, at the assertion the policy changes); 9 review tests; `npm run check` (525 tests: 520 pass, 5 skipped, 0 fail), `npm run package:integrations` and `claude plugin test integrations/claude` (15 pass) |
| 2. History | holds: 716 historical predictions unchanged (0 of 36 observations, 0 of 220 metric groups; the corpus has no `contracts/` or `research.md`, so this says nothing about the change); `replay.ts synthetic` 0 rows changed, 0 regressions |
| 3. Earlier Spec Kit roots | holds: 30 roots, 1,126 features (1,098 name-free, 28 renamed), 631 changed, **0 violations**, 0 invalid evidence, no feature added or removed, no dimension score or total lowered. Same result with the fixed judge (Amendment H187-2) |

**Measured effect (gate 3).** 1,254 documents newly read (711 contracts, 543 research files) in 19 roots. Name-free features (607 changed):
C2.4 `missing`→`partial` 54 and `unknown`→`partial` 3 (499 new C2.4 evidence lines, all on contract lines), E2.3 30, E1.1 21, P2.5 21, P1.4 20,
E2.2 17, I1.3 10, E3.3 9, I2.3 5 `missing`→`partial`; C2.1 11 and C2.4 8 `unknown`→`missing` where contracts bring the first plan document;
386 findings added on contract lines (line rules on their modal lines, references), 0 removed; 1 decision added; 1,280 traceability edges added,
none removed. The total rose in 58 features. Renamed features (24 changed, contracts that B187 read by name as spec or tasks): 45 findings
added and 52 removed, and practices moved both ways (E1.2 and P2.3 `partial`→`missing` once each, E1.4 `partial`→`supported` once, C1.3, C2.2
and C2.3 `missing`→`unknown` where a `tasks-…` contract was the only task document).

**Branch review** (code review, simplification, test and silent-failure review, and an independent reviewer that had not seen the design;
agent sessions). Fixed:
- *Host regression:* a host opened in a folder with no document failed, because hosts pass their focus folder as an explicit path; the
  focus keeps its reading, and the Claude pane analyzes its focus implicitly (`1c8a777`, mod test updated).
- `./specs`, `specs//001-x` and `.` were rejected as holding no document; requested paths are read in index form (`scopePath`), in the
  reason and in `inPathScope`.
- Research lines were change-report checks; the report now skips context-only documents, as it skipped checklists.
- A remembered host folder with no document now falls back to the default scope (library hosts; the Claude pane keeps its own copy).
- The reason is a `ScopeError` (`path`), so the workbench server reports it with a reason.
- Judge: Amendment H187-2. One `holdsDocuments` and one context-only predicate (simplification).

Recorded, not changed:
- E1.2 clarification guidance reads contract lines as it reads any plan line (R2), so a contract with another bound can make it decline
  with `conflicting-evidence`.
- A contract named like an instruction file (`contracts/AGENTS.md`) is a plan document; a `contracts/README.md` is read too.
- The GitHub source's folder argument gives no "holds no analyzed document" reason (#176); the reason is English only, like the other scope
  errors; a requested path equal to the focus is exempt even when typed.
- The judge keeps its own multiset and evidence helpers (a frozen harness is not refactored); the efficiency pass found no cost that
  matters at 25,000 entries (`inPathScope` normalizes each prefix per entry).

**Known limits.** `data-model.md` stays context and supplies no C2.4 evidence (a separate hypothesis). The roots are earlier sets chosen for
H6/H7, not a fresh set; no blind labels were run (no model call was authorized), so the new C2.4 evidence is counted, not adjudicated. A
feature folder that is not `specs/<NNN-name>/` is not covered (#176).

**Decision.** H187 holds every gate and lands: `ENGINE_VERSION` 0.1.26, with the README and `docs/rubric.md` engine badges,
`docs/architecture.md`, `docs/es.md` and `CHANGELOG.md` updated. No rule, prediction or gate was changed after the candidate existed.

### H63: exceptional scenarios for E3.3 — **stops before the candidate (Spanish power below the floor)**

Tracking: [#63](https://github.com/jayanez/spec-torque/issues/63). Pre-registered in [docs/precision-h63.md](precision-h63.md)
(2026-11-29, owner decisions of the same day), revalidated on B63 by Amendment H63-0 (`fd53150`) and stopped by Amendment H63-1.
- Baseline B63 = `develop` at `ef275c8` (merge of #185, engine 0.1.25), which adds H153, #130, H152a and H171a to the
  pre-registration's 98b and #94. Revalidation: the 44 twins meet their pinned comparator outcomes, the E3.3 path matches the
  policy, and the 716 check against `ea001ef` prints `716 0`.
- Fresh selection (`fixtures/precision/h63-sources.json`, script frozen in `86128a9` before it ran): repository metadata and
  code-search hits only, eight frozen queries without cue words, caps 300 EN and 600 ES, one repository per owner.

| Step | Result |
|---|---|
| H63-0 revalidation | holds: twins unchanged (3 pass, the candidate test skipped), E3.3 path unchanged, `716 0` |
| Selection, EN | 300 of 300 repositories (two queries; the cap was reached in the second) |
| Selection, ES | **34 of 600 repositories** (six queries: 7, 19, 2, 0, 0, 6), 34 owners |
| B-ES lineage floor (100) | **cannot hold**: at most 34 Spanish lineages can have an entering hit |

**Why it stops.** Spanish scenario specifications are scarce among the public, permissively licensed repositories code search serves. The six Spanish queries
return 8,510 code results, of which code search serves 4,202 (two queries stop at its 1,000-result limit), and the frozen eligibility rule (MIT or Apache-2.0, no fork, not archived, one repository per
owner, earlier sources excluded) keeps 34 repositories. Each is one lineage at most, so B-ES fails whatever the candidate does,
and the opening rule stops H63 without widening the selection again (owner decision 2, constitution §9).

**Not run.** No candidate, judge or packet builder; no DEV round; no fresh file fetched; no labeler, adjudicator or owner audit.
English was not measured, so this record says nothing about the rule's English precision. The Spanish count is bounded by the code-search limit as well as by the data: about half of the Spanish
code results were never served, a recorded limit.

**Decision.** H63 stops under its stop rule: it changes no engine code or `ENGINE_VERSION`, and E3.3 is unchanged. Proposed: #63 closes with
this limit. A heading-and-steps exceptional scenario (`WHEN …` / `THEN …` with the cue in the title or the condition) still
gets no E3.3 signal, and E3.3 stays capped at `partial`, so the gap only ever costs a `missing` where a `partial` was due. Any
later attempt needs a Spanish source the frozen rule can reach 100 lineages in, for example the owner accepting more licences
or another document family, and is a new pre-registration. The twins, the intake record and the selection script stay.

### H176: generic Markdown specifications, instruction files and requested paths — **holds; lands in engine 0.1.27**

Tracking: [#176](https://github.com/jayanez/spec-torque/issues/176). Pre-registered in [docs/precision-h176.md](precision-h176.md) (frozen in
`6d53d54` before the candidate, with its twins and judge; Amendment H176-1 after the gates). Found in the #8 pilot (0.3.1, sessions C to E).
Engine slot 2 of the post-pilot wave (#154), after #187. A `develop`-only change for 0.4.0: no 0.3.2 backport.
- Baseline B176 = `develop` at `7b56a66` (engine 0.1.26). Candidate `75e8f6d` (engine 0.1.27). After #190, #175 and #210 landed on
  `develop`, the branch was rebased and every gate rerun on **B176' = `ffc0bfd`** (candidate `08fce03`, the same source); review fixes
  `52e414b` and `35b936e` (Amendment H176-2).
- **R1, generic specification folders.** Discovery stays path-only. Every Markdown file below a `specs/` folder is a candidate; name rules
  still decide its role first (`plan.md`, `tasks.md`, `research.md`, instruction files), `README.md` and `index.md` there are context, and
  every other file is a spec. The feature is the first entry below the folder (`docs/specs/platform/auth/login.md` → `docs/specs/platform`;
  a file directly in the folder is its own feature). `.spectorque.json` may declare other folders in `specs.folders` (at most 50,
  repository-relative, no `..`, globs or root; the `specs` object rejects other keys, so #188 adds its project decisions to the same
  object); the longest declared folder wins over a `specs` segment. GitHub mode reads no configuration. Alternatives not taken: every
  Markdown file in the repository (READMEs, changelogs and guides would become specs), a content probe (discovery must stay path-only and
  identical in every host).
- **R2.** The `spec-kit` label needs `.specify/` or `specs/<\d{3,}-name>/`; a lone `specs/<name>/spec.md` is `generic`.
- **R3, instruction files.** `AGENTS.md` and `CLAUDE.md` keep role `instructions` and their ancestor scope, so the actor and context
  practices still read them, but their lines are context only (like research, H187): no finding, no open decision, no change-report check.
  A separate output group was rejected (a schema change for every host).
- **R4.** `.specify/presets/<name>/commands/` and `.specify/extensions/<name>/commands/` are scaffolding (the #153 follow-up); a project
  `commands/plan.md` stays a plan.
- **R5, requested paths.** A path with no analyzed document says why: it does not exist, discovery lists no Markdown there (ignored,
  excluded, not Markdown), or its Markdown files are not candidates (with the candidate rule). A GitHub folder URL gets the same reason.
  `analyze <folder>` and `analyze <file>` in a git work tree read from the repository root with the folder or file as the path scope, so
  paths and feature IDs are repository-relative and the documents are those of `--path`; a file that is not a candidate is still read
  alone with a stderr notice. A new parity case checks `listFeatures` and `hasFeature` across the CLI, MCP, workbench, Codex and library
  hosts.

| Gate | Result |
|---|---|
| 1. Twins, suites | holds: 13 of 13 EN/ES twins (all 13 fail on B176 and on B176') and the new parity case (fails on both); `npm run check` (539 tests: 534 pass, 5 skipped, 0 fail; 575 with the review tests: 570 pass, 5 skipped), `npm run package:integrations` and `claude plugin test integrations/claude` (15 pass; 20 after the rebase) |
| 2. History | holds: 716 historical predictions unchanged (0 of 220 metric groups; 1 of 36 observations changes only the framework label of six documents in the `nested-projects` control, `spec-kit`→`generic`, the R2 rule; Amendment H176-1); `replay.ts synthetic` 0 rows changed, 0 regressions. The same on B176' |
| 3. Earlier Spec Kit roots | holds: 30 roots, 1,126 common features, **0 violations**, 0 invalid evidence, none over the 500-document limit, no feature removed, no dimension score or total lowered. On B176' the totals are identical |

**Measured effect (gate 3).** 595 common features in 5 roots change, all by findings removed from instruction-file lines (1,411 in all); no
practice, decision, traceability entry or score changes in them (P2.1 and C1.1 were allowed to rise and did not). 4 features added below a
generic `specs` folder with 9 new R1 documents, 1 feature relabelled `spec-kit`→`generic`, 0 R4 documents removed (the 35 preset and
extension command files were not in any feature's scope on B176).

**Branch review** (code review, simplification, test and silent-failure review, and an independent reviewer that had not seen the
design; agent sessions). Fixed (`52e414b`, `35b936e`), each with a test in `tests/h176-review.test.ts`:
- The workbench re-classified an edited document without `.spectorque.json`, so a declared-folder document became context after an
  accepted fix; an edit now keeps discovery's classification.
- A Spec Kitty banner in a generic folder made the read role differ from the indexed one (`Unknown feature` for a listed feature); the
  folder, role and feature now follow the path, and the banner changes only the label.
- A folder target ignored the folder with `--path`, `--feature` or `--changed` (reading changes outside it), and `changes <folder>`
  read the folder as its own root without the repository's configuration; the folder now bounds every scope option.
- `myspecs/x/specs/feat/a.md` was cut at `myspecs/` (a substring match); features are named from the `specs` segment.
- `specs: null` and `folders: null` passed validation; a CLI file argument linking outside the work tree was called missing and then
  read (now refused); `features <missing folder>` listed the repository; the GitHub reason named `.spectorque.json`, which GitHub mode
  does not read (it now states its own rule); the notice for a file read alone now says it is read as explicit input.
- Simplification: one path framework and one folder computation per path, one no-document message for both sources.

Recorded, not changed: a git error other than "not a work tree" still falls back to reading the folder as its own root (as discovery
always has); a stat error other than a missing path reads as "does not exist"; a declared folder that matches nothing is not reported;
the frozen judge does not fail a run with no common feature nor clean its temporary folder on a throw (neither fired: 1,126 common
features); GitHub's 100-file limit and the 500-document read limit are reached sooner by repositories with many Markdown files below
`specs/`; the larger refactors proposed (one bound classifier on the index, a shared `readTarget` for every host) are left for #188.

**Changed existing assertions** (prediction 1 allows those this policy changes): `tests/precision-h153.test.ts` (a preset
`commands/plan.md` is now excluded, and its folder is "a Spec Kit command folder"); `tests/h187-review.test.ts` and
`tests/precision-h187.test.ts` (the notice now gives its reason; `specs/x/contracts/record.md` outside a Spec Kit feature is a generic
spec); `tests/cli-scope.test.ts` (repository-relative feature IDs for `analyze fixtures`); `fixtures/formats/layouts.json` (Spec Kit probes
moved to `specs/001-booking`) and `fixtures/golden/98b.json` (those probe paths and the `spec-kit`→`generic` labels it implies).

**Known limits.** The roots say little about R1 (few generic folders); the twins carry it, and no blind labels were run (no model call was
authorized). GitHub mode and the workbench's folder import read no `.spectorque.json`. Companion anchors keep `\d{3}` while the label needs
`\d{3,}`. Outside a git work tree a file target is read alone. The reasons are English only, like the other scope errors. Behavior change:
`analyze <subfolder>` reports repository-relative paths and feature IDs; `--path` and `--feature` stay relative to the folder (a
repository-relative feature ID inside it is accepted too) and `--changed` stays inside it; `changes <folder>` now reads the repository's `.spectorque.json`. `serve --root <subfolder>` and
`SPECTORQUE_ROOT=<subfolder>` still index the subfolder as its own root, with its own configuration. The change report reads the base revision with the work tree's `specs.folders`;
supplied text (MCP `set`, the server's `/api/analyze`) is classified without `.spectorque.json`.

**Decision.** H176 holds every gate and lands: `ENGINE_VERSION` 0.1.27, with the README and `docs/rubric.md` engine badges,
`docs/architecture.md`, `docs/es.md` and `CHANGELOG.md` updated. No rule, prediction or gate was changed after the candidate existed.

### H171b: admission of `RF-`/`RNF-` definitions in defining position — **holds; lands in engine 0.1.28**

Tracking: [#171](https://github.com/jayanez/spec-torque/issues/171). Pre-registered in [docs/precision-h171b.md](precision-h171b.md) (frozen in
`5c564b6` before the candidate; Amendment H171b-1 in `3e5fc32` recorded the owner's authorization of the two labelers, Amendment H171b-2
in `99b5ef1` the fresh set, the power check and the gate 3 roots; Amendment H171b-3 records the run). The owner's choice of 2026-12-03 to
attempt it before #172. A `develop`-only change: no 0.3.2 backport.
- Baseline B171b = `develop` at `ef275c8` (engine 0.1.25, H171a landed). The modal-less limit H171 and H171a measured motivated it and is
  not evidence for it.
- Design (rule A1): a spec line whose defining-position ID is `RF-<n>` or `RNF-<n>`, with a word of three or more letters after its IDs,
  is a requirement line. It only adds admission: the `FR`/`NFR`/`REQ` mention rule and the modal rule are unchanged, so nothing H2d stopped
  admitting can be lost; prose mentions (`Ver RF-99`), table rows, lists of IDs, traces and plan or tasks lines are not admitted, so the
  H2c cross-reference flood cannot occur.
- Candidate `9bcf989` (engine 0.1.26).

| Gate | Result |
|---|---|
| 1. Twins, controls, minimal pairs | holds: 38 of 38 twins (B171b meets exactly the 25 recorded), judge on the twins 0 violations; `replay.ts synthetic` changes exactly the 3 predicted rows (`id-position-es` lines 3 and 8, `spanish-requirement-id-es` line 4, each now admitted as expected), 0 regressions, Spanish admission errors 31 → 28; spike-58 L58-44 reads `supported`, every other row as on B171b; the earlier tests change only as prediction 1c lists; `npm run check` (508 tests: 502 pass, 6 skipped, 0 fail) and `npm run package:integrations` pass |
| 2. 716 historical predictions | holds: 0 of 36 observations and 0 of 220 metric groups changed |
| 3. Earlier roots (236) and H2c development roots (17) | holds: 236 roots, 17,775 features, 169 with an A1 line, 168 changed, **0 violations**; 3 features over the 500-document limit and 6 Markdown files over 1 MB listed, not judged. Development roots: 422 features, 39 with an A1 line, 38 changed, 0 violations |
| 4. Fresh set (14 new roots) and adjudication | **holds**: 193 features, 36 with an A1 line, 36 changed, **0 violations**; 100 items drawn (seed 71174) from 436 distinct admitted lines, labeled blind by two new Sonnet sessions: **99 agreed `positive`, 1 agreed `negative`** (a narrative line that starts with `RF-35 pide auditar…`), 0 `unknown`, 0 disagreements; threshold 5. Both quoted 100 of 100 target lines exactly |
| 5. Evidence | holds: every added finding and new evidence item is one the judge accepts, at its path and line (predictions 3b to 3i) |
| 6. Power | holds: 100 items, all labeled Spanish by both labelers (at least 40 and 30 required) |

**Measured effect (0 violations everywhere).**
- Features without an A1 line are identical (prediction 2).
- **No new undefined-reference error** in any set (0 added, 0 removed), so the owner's risk (modal-less `RF-001:` lines cited by tasks)
  does not occur; no traceability entry changed.
- Gate 3: 4,859 A1 lines; I1.2/I2.2 `missing`→`partial` 34, `unknown`→`supported` 19, `unknown`→`partial` 3, `supported`→`partial` 2; 66
  `duplicate-identifier` errors added (IDs defined twice in one feature, as for `FR-`); 1 `unbounded-wording` warning. Fresh set: 436 A1 lines,
  I1.2/I2.2 `missing`→`partial` 11, 11 duplicate-identifier errors, 2 unbounded-wording warnings. Development roots: 441 A1 lines, I1.2 `missing`→`partial`
  8 and `unknown`→`supported` 2, 10 duplicate-identifier errors.
- **The E1.4 drift that stopped H2c is here by construction**, and gate 4 says the lines behind it are requirements: E1.4 `supported`→`partial`
  in 146 features (and `unknown`→`missing` in 22) of the earlier roots, 36 (every changed feature) of the fresh set and 36 (and 2) of the
  development roots, against H2c's 60 on its fresh set. An A1 line has no modal, so a specification that mixes modal and modal-less
  requirements reads E1.4 `partial`, as its `FR-` twin does. E1.2 moved `missing`→`partial` 39 times in gate 3 (a few A1 lines carry a
  bounded quantity); P2.1/C1.1 `missing`→`partial` 18 and `partial`→`missing` 2; C1.2 `missing`→`partial` 21.

**Protocol deviation (recorded, not corrected).** The labeling guide asks each labeler for a one-line reason grounded in the supplied
text per item. Both labelers returned templated reasons (2 and 5 distinct texts for 100 items), and labeler B filled the `quote` field by
script from the packet's marker. The labels themselves are per item and complete, both labelers agree on all 100, and a reading of the
100 target lines by the session that ran the gate (not a gate) finds the same single non-requirement. Under the stop rules no label is
redrawn and no further model call is authorized; the owner may weigh this.

**Known limits.** Both labelers are of one model family. The fresh set is concentrated: one root holds 383 of the 436 admitted lines and 91
of the 100 drawn items (recorded before the candidate in Amendment H171b-2). The gate 3 roots are reconstructions. Policy limits: mentions,
table rows and bare labels stay English-only admissions; `- RF-433: antena …` (a radio code in defining position) is admitted; a narrative
paragraph that starts with an `RF-` ID is admitted (the one negative of gate 4); a Spanish tasks line is not admitted.

**Rebase before the slot (Amendment H171b-4, 2026-12-07).** #187 (engine 0.1.26) and #176 (engine 0.1.27) merged first, so the
candidate was rebased on `develop` at `7c5c7fe` (B171b′) and takes engine 0.1.28. Every gate was re-run against B171b′ with the same judge,
roots and seed, and holds: twins 38/38 (B171b′ meets the same 25), judge on the twins 0 violations; `replay.ts synthetic` the same 3 rows
(Spanish admission errors 31 → 28, 0 regressions); 716 predictions unchanged (0/36, 0/220); 236 earlier roots (17,770 features, 170 with an
A1 line, 169 changed; E1.4 `supported`→`partial` 147, `unknown`→`missing` 22; 67 duplicate-identifier errors), 17 development roots and the
14 fresh roots with **0 violations**. The fresh set is unchanged: 436 admitted lines, the same as the labeled run, and the packet rebuilt from
the rebased scan is byte-identical to the labeled packet, so the gate 4 labels stand without a new model call. The small gate 3 differences
(five fewer features, one more with an A1 line) come from #187 and #176's discovery changes in the baseline, not from H171b.
`npm run check` (601 tests, 0 fail), `npm run package:integrations` and `claude plugin test integrations/claude` (25 pass) pass.

**Decision.** H171b holds every gate and lands: `ENGINE_VERSION` 0.1.28 (0.1.26 before the rebase), with `docs/architecture.md`, `docs/es.md`, `CHANGELOG.md`, the
README and `docs/rubric.md` updated. No rule, threshold, query, seed or label was changed after the candidate existed (the candidate's
only edit to a frozen test is a type cast for the version comparison and a baseline reading of E1.4 in one judge check, so they run on
both engines). The orchestrator rebases it before its slot (after #187 and #176) and the replay is re-run as the page states. With
H171a and H171b, the notation of a Spanish specification no longer decides its identification and admission credit, which #172 depends
on; #171 can close with the recorded limits above.

### H173: ID ranges resolve every ID they cover — **fails gate 1; reverted and stopped (owner decision: H173a follows)**

Tracking: [#173](https://github.com/jayanez/spec-torque/issues/173). Pre-registered in [docs/precision-h173.md](precision-h173.md),
frozen in `c116465` on B173 = `develop` at `8c5fc8a` (merge of #199, engine 0.1.28). Candidate `8736859` (engine 0.1.29): the change
report's range grammar and bounds move into `src/core/references.ts`, the change report calls them unchanged, and the analysis cites
every ID an expandable range on a plan or tasks line covers, with a 200-ID budget per line (Amendment H173-2). Reverted in `96b8fa9`.

| Gate | Result |
|---|---|
| 1. Twins and checks | **fails**: twins 34/34 on the candidate, B173 meets exactly the 16 controls and limits, but the judge finds 2 violations on the twins (`other-spec-en/es`, a removed `I2.3.undefined-reference`, Amendment H173-3) |
| 2. History | holds: 0 of 36 observations and 0 of 220 metric groups changed; minimal pairs 0 rows changed |
| 3. Roots | not run: started and stopped unseen, kept for H173a |
| 4. Adjudication | not run: no packet, no model call |
| 5. Power | not run |

**Why it fails.** R4 reads a range's qualifier before its first ID. For `SPEC-002 FR-001-FR-003`, B173 reads `FR-003` as unqualified and
reports it undefined in the citing feature; the candidate reads it as cited from `SPEC-002` and removes that error. The behaviour is
the one the policy states (and arguably more correct), but prediction 3c said no finding is removed, so the frozen gate fails.

**Found before any gate (Amendment H173-2).** Expansion bounded only per range exhausted memory on a 1 MB line of 80,000 ranges; the
candidate bounds a line to 200 expanded IDs in all. The change report has the same exposure on such a line today (its occurrences are
expanded before matching changed IDs); not changed here.

**Decision.** H173 stops: the candidate is reverted and `ENGINE_VERSION` stays 0.1.28. The owner accepted the stop on 2026-12-08 and
asked for **H173a**: the same policy with the 200-ID budget, prediction 3c amended to allow removing an `I2.3.undefined-reference` for an
ID inside a range qualified by another `SPEC-<n>`, frozen on the `develop` head after #189, with the same roots and the two authorized
labelers. The H173 judge, packet, twins and tests stay for it.

### H189: a reference defined outside the analyzed scope says where — **holds; lands in engine 0.1.29**

Tracking: [#189](https://github.com/jayanez/spec-torque/issues/189) (requested by #8 participants, sessions F and G, 0.3.1). Pre-registered in
[docs/precision-h189.md](precision-h189.md) (frozen in `769d265` before the candidate; Amendment H189-1 records the power check, the run and
two candidate deviations). A `develop`-only change: no 0.3.2 backport. No model call: every change is a mechanical replacement the judge
checks against the documents.
- Baseline B189 = `develop` at `7729904` (engine 0.1.28; #213 changed only workbench strings since H171b). H173 stopped at its gate 1, so this
  slot came before H173a.
- Design: where a scope of the work tree reports `I2.3.undefined-reference` for an ID that an active specification outside the scope defines,
  report `I2.3.defined-outside-scope` instead (a warning; params `id`, `path`, `line`, the first such definition by path then line), on the
  same line and at the same position. The node layer (`discoverWorkspace`) and `selectFeature` list the definitions of the active
  specifications a scope leaves out in `ArtifactSet.outside`; the assessment ID covers them. Artifacts, practices, scores, decisions and
  traceability do not change.
- Candidate `bc6a0ab`, with the review fixes `b29583b` and `288ca4f` (gates run on `288ca4f`), engine 0.1.29; after the rebase on `develop`
  `1cd9797` these are `a0aff32`, `71fbf23` and `c0a2c2e`, and the freeze `769d265` is `21b0f8f` (Amendment H189-1).

| Gate | Result |
|---|---|
| 1. Twins | holds: 24 of 24 both ways; B189 meets exactly the 16 controls and limits; parity across the CLI, MCP, the bound workspace, `selectFeature` and the workbench; `npm run check`, `npm run package:integrations` and `claude plugin test integrations/claude` pass |
| 2. 716 historical predictions | holds: 0 of 36 observations and 0 of 220 metric groups changed; `replay.ts synthetic` 0 rows |
| 3. Roots (250) and development roots (17) | holds: 11,750 features, 196 changed, 870 references replaced, **0 violations**; development roots 10 changed, 15 replaced, 0 violations |
| 4. Evidence | holds: 0 invalid evidence items |

**Measured effect.** Of the 3,268 undefined references of the 250 roots (273 features), 870 now name where the ID is defined (39 roots).
The rest keep `I2.3.undefined-reference`: 333 whose only outside line is an `R-` item without a modal (not a definition in a scope either)
and the IDs no active specification defines.

**Known limits.** A feature that numbers its IDs on its own can share a number with a sibling: the warning then names the sibling's
requirement, and its suggestion says to correct the reference if that is not the one meant; the finding's severity is `warning`, not
`error`, so such a typo is less prominent than before. With several features in a scope (`--changed`), an ID that an in-scope sibling defines
is still reported against the citing feature, and if a document outside defines it too the message names that one. A whole-tree read, a
supplied set and the change report have no outside definitions. Every scoped read now reads each active specification outside it, one at a
time under the 1 MB limit (0.53 s → 0.86 s for one feature of a 3,000-feature tree).

**Decision.** H189 holds every gate and lands: `ENGINE_VERSION` 0.1.29, with `docs/architecture.md`, `docs/es.md`, `CHANGELOG.md`, the README
and `docs/rubric.md` updated. No rule, prediction or gate was changed after the candidate existed. #189 can close.

### H173a: ID ranges resolve every ID they cover, second attempt — **fails gate 1; reverted and stopped (owner decision: H173b follows)**

Tracking: [#173](https://github.com/jayanez/spec-torque/issues/173). Pre-registered in [docs/precision-h173a.md](precision-h173a.md),
frozen in `2ce28e7` on B173a = `develop` at `9c91591` (merge of #220, #189, engine 0.1.29), with Amendment H173a-2 (`e405fa5`, before the
candidate: H189's `I2.3.defined-outside-scope` warning stands for an `I2.3.undefined-reference` error in R4 and prediction 3c).
Candidate `f6d0d5f` (engine 0.1.30): H173's policy with the 200-ID budget per line, ranges read at word boundaries in the analysis, and
prediction 3c allowing the removal of an unresolved-reference finding for an ID inside a range qualified by another `SPEC-<n>`.
Reverted in `1ec0d7a`.

| Gate | Result |
|---|---|
| 1. Twins and checks | **fails**: twins 36/36 on the candidate, B173a meets exactly the 18 controls and limits, judge on the twins 0 violations, `package:integrations` and `claude plugin test` green; but `npm run check` fails three earlier tests that encode the limit H173a removes (H9 `REQ-001-REQ-003` in `tests/definitions.test.ts`; `range-end-undefined-en/es` in the H171 and H171a twins), which prediction 1c did not list (Amendment H173a-3) |
| 2. History | holds: 0 of 36 observations and 0 of 220 metric groups changed; minimal pairs 0 rows changed |
| 3. Roots | not run: started and stopped unseen, kept for H173b |
| 4. Adjudication | not run: no packet, no model call |
| 5. Power | not run |

**Why it fails.** The three earlier tests pinned the reading B173a gives a range (its inside not expanded), each noted as waiting on
#173. Expanding ranges changes them exactly as the policy states, but the frozen prediction 1c said every earlier twin and test stays
unchanged, with no exception list (H171b's and H176's 1c list theirs). As for H173, the prediction was incomplete, not the harness.

**Decision.** H173a stops: the candidate is reverted and `ENGINE_VERSION` stays 0.1.29. The owner chose the strict reading on 2026-12-08
(option A) over amending prediction 1c after the candidate existed, and asked for **H173b**: H173a's policy, harness and twins, with
prediction 1c listing exactly those three expectations as changing by design, frozen on the `develop` head that includes this record,
with the same roots (still unseen) and the two authorized labelers.


### H173b: ID ranges resolve every ID they cover, third attempt — **holds every gate; engine 0.1.30**

Tracking: [#173](https://github.com/jayanez/spec-torque/issues/173). Pre-registered in [docs/precision-h173b.md](precision-h173b.md),
frozen in `1f5e773` on B173b = `develop` at `85d1bdca0e16e98ac424a185f3d2a30b690025c1` (engine 0.1.29, after the H173a stop record),
before the candidate. Candidate `4e6c191`: H173a's policy (200-ID budget per line, word boundaries in the analysis, prediction 3c
allowing the removal of an unresolved-reference finding for an ID covered by a range qualified by another `SPEC-<n>`) and prediction 1c
listing exactly three expectations as changing by design (`tests/definitions.test.ts` H9; `range-end-undefined-en/es` in the H171 and
H171a twins). The range grammar and bounds move to `src/core/references.ts`, shared with the change report (output unchanged).

| Gate | Result |
|---|---|
| 1. Twins and checks | holds: twins 36/36 on the candidate, B173b meets exactly the 18 controls and limits, judge on the twins 0 violations, `npm run check` 649 pass, `package:integrations` and `claude plugin test integrations/claude` green (25 tests) |
| 2. History | holds: 0 of 36 observations and 0 of 220 metric groups changed; synthetic replay 0 changed rows, 0 regressions |
| 3. Roots | holds: 250 roots, 17,963 features, 2,513 range lines, 719 changed features, 0 violations; 13,561 traceability entries added, 12,844 resolved, 507 unresolved (each an added unresolved-reference finding, in 49 features), 0 findings removed; 0 lines cut by the budget. 3 features over the 500-document limit and 6 Markdown files over 1 MB listed, not dropped. 17 development roots, reported apart: 9 with a range, 68 entries added, all resolved, 0 violations |
| 4. Adjudication | holds: 100 items (seed 17317, from 2,616 distinct citations); both labelers `positive` on 97; 3 fail (R052 and R081 by both, R085 by one), limit 5. R052 `R-01 – R-04` are research notes, not requirement IDs; R081 `R-1 to R-6` are runtime "seams", unsettled; R085 `FR-001–FR-052` is a mis-stated count the text criticizes |
| 5. Power | holds: 100 items drawn (minimum 20); power check 75 roots with a range, 2,488 distinct range lines |

**Labelers.** Two new Sonnet sessions, one packet each, no other model call (Amendment H173b-1). They read only the packet.

**Reviews before the PR:** see the pull request body for each reviewer's findings and their outcomes.

**Decision.** H173b lands: engine 0.1.30. A range cited on a plan or tasks line cites every ID it covers (references, traceability, I2.3);
malformed, reversed, oversized or namespaced ranges are read as before. Limits recorded: the Spanish `a` and English `to` share one grammar;
a range on a spec line defines only the IDs written; a research-note or label series such as `R-01 – R-04` expands like any other
(3 of 100 draws, within the threshold).

### H188: project decision markers and headings — **fails gate 4; reverted and stopped (owner decides)**

Tracking: [#188](https://github.com/jayanez/spec-torque/issues/188), part 2 (part 1, the "recognized markers" label on every surface, landed
as #215 and is unaffected). Pre-registered in [docs/precision-h188.md](precision-h188.md), frozen in `f08f0bd` on B188 = `develop` at
`a4e68ac` (merge of #231, engine 0.1.30). Candidate (engine 0.1.31): `specs.decisions` in `.spectorque.json` declares markers and
headings; a matching line, or a line in a section under a listed heading, is listed in `decisions`, is no requirement line (I1.2 and the
other requirement rules skip it) and is E1.1 and P2.5 evidence. Kept at `claude/188-decision-markers-engine` (`31362f1`); reverted here.

| Gate | Result |
|---|---|
| 1. Twins and checks | holds: the twins fail on B188 apart from their controls and pass on the candidate (28/28, plus 8 unit tests); `npm run check`, `package:integrations` and the plugin test pass |
| 2. History | holds: 0 of 716 units, 0 of 36 observations and 0 of 220 metric groups changed; minimal pairs 0 rows changed |
| 3. Roots, no configuration | holds: 30 roots, 1,130 features, no difference from B188 apart from `engineVersion` |
| 4. Roots, synthetic configuration | **fails: 40 violations of prediction 4c**, all in E1.1 and P2.5 evidence (20 features, 2 roots) |

With the synthetic configuration the judge read 284 decision lines in 26 features; the candidate lists exactly those, removes no decision,
removes 30 findings (all on decision lines), and changes no practice status, traceability entry or dimension score (0 invalid evidence).

**Why it fails.** The frozen judge tests the cap of E1.1/P2.5 evidence (4 items) on the baseline's list, but the engine truncates the
candidate's list, so decision lines that fill it push baseline items out (a judge defect, all 40). With that corrected in a scratch copy,
22 remain, and they are a candidate defect: a heading that matches the E1.1/P2.5 pattern (`## Open questions`) stops counting when the lines
under it are decision lines, which the prediction does not allow. Details and the review findings in Amendment H188-1.

**Decision.** H188 stops: the candidate is reverted and `ENGINE_VERSION` stays 0.1.30. If the owner wants **H188a**: the same policy with
prediction 4c's cap rule on the candidate's list, a heading hit kept for E1.1 and P2.5 above decision lines, and the limits the reviews
recorded (Amendment H188-1), frozen on the `develop` head after the engine chain.


### H172: rubric `epic-heuristic-2`, levels plus verification — **holds every gate; engine 0.1.31**

Tracking: [#172](https://github.com/jayanez/spec-torque/issues/172), increment 1. Pre-registered in [docs/precision-h172.md](precision-h172.md),
frozen against B172 = `develop` at `a4e68ac44a6693d8219205a46beeaa03fd4e0db3` (engine 0.1.30, after H173b), before the final run.
A rubric change, not a detector change: no status, finding, reference or decision moves; only dimension scores, the total, `reachable`,
`rubricVersion` and `engineVersion` do. A dimension with `n` applicable practices, `s` with a signal and `v` verified scores `2 × s / n`
while `s < n` and `2 + v / n` once `s = n`; verified is automatic only (`supported`); an unknown practice still means no score and no total.

| Gate | Result |
|---|---|
| 1. Formula | holds: boundaries pinned (`s < n`, `s = n` with `v = 0`, `0 < v < n`, `v = n`, unknown, not applicable), engine and judge agree for every combination up to five practices |
| 2. Scopes | holds: 95 scopes (75 calibration + 20 golden; the issue's 84 was never a defined set), 0 violations; 24 totals changed (8 raised, 16 lowered), 446 dimension scores, maximum 20 → 20.4 |
| 3. History | holds: 0 of 36 observations and 0 of 220 metric groups changed; synthetic replay 0 changed rows, 0 regressions |
| 4. Hosts | holds: the same segmented bar (signal, verified, missing) in every host, EN and ES |
| 5. Earlier judges | holds: historical judges recompute under the rubric their assessment names |

**Decision.** H172 lands: engine 0.1.31, rubric `epic-heuristic-2`; the highest reachable total for a full scope is 21.2/30 (was 20).
Raising presence credit, human confirmation (#216), automatic checks one at a time (#217) and the E3.1 outcome predicate (#218) are later increments.

**Reviews before the PR:** see the pull request body for each reviewer's findings and their outcomes.


### H217a: C2.3 and C1.3 trace directions are supported when every unit holds — **holds every gate; engine 0.1.32**

Tracking: [#217](https://github.com/jayanez/spec-torque/issues/217), increment 3 of #172, check 1 of 5. Pre-registered in
[docs/precision-h217a.md](precision-h217a.md), frozen in `49e84a4` against B217a = `develop` at `10e4a6c27524cf134a0bcf753ae300bb4495a90d`
(merge of #236, engine 0.1.31), before the candidate. Candidate (engine 0.1.32): C2.3 is `supported` when every task (a checkbox list item with its
wrapped lines, outside fences) has a reference that resolves on one of its lines; C1.3 when every requirement the specification defines is named by a
resolving reference on a tasks line (ranges count; a plan citation, a heading above a task and a sub-item below it do not; FR, NFR, REQ, R, RF and RNF
alike). Otherwise the status is what it was. Both become `supportable`; the reachable maximum for a full scope is 21.8/30 (was 21.2). No finding,
reference, decision or evidence item changes, and no score goes down.

| Gate | Result |
|---|---|
| 1. Twins and checks | holds: 32 twins (16 constructs, EN/ES): 30 fail on B217a (the two no-citation controls pass) and all 32 pass on the candidate (one construct added by the review, Amendment H217a-3); `npm run check` 810 pass, 0 fail; `package:integrations` and the Claude plugin test (28/28) pass |
| 2. History | holds: 0 of 716 units, 0 of 36 observations and 0 of 220 metric groups changed; synthetic replay 0 changed rows, 0 regressions |
| 3. Scopes | holds: 1,225 scopes (36 calibration roots and their features, 20 golden sets, 1,130 features of the 30 earlier roots), 0 violations of P1–P3, 0 invalid evidence |

Power: C1.3 `partial` → `supported` in 176 scopes and C2.3 in 91; 184 scopes changed, 110 totals raised, none lowered; distinct totals 126 → 131, maximum
20.4 → 21.0. No fresh set and no blind labels (no model call is authorized for #217; the check reads positions, and its prediction is exact).

**Decision.** H217a lands: engine 0.1.32. Limits recorded: a task without a checkbox has no unit, so a tasks document of plain list items or table rows cannot make
C2.3 `supported`; a citation on a phase heading does not cover the tasks under it; every defined requirement is a unit, non-functional and removed ones included; a citation
shows that a task names a requirement, not that it implements it. Two more, from the reviews: a citation resolves as I2.3 resolves it, so an ID that a specification line only mentions counts for C2.3 (C1.3 still needs a defined requirement); and C1.3 accepts a citation on a tasks heading where C2.3 does not (R4 reads any tasks line), so one phase heading that cites a range reaches it. Next in the series: H217b (C2.2 task organization).

**Reviews before the PR:** see the pull request body for each reviewer's findings and their outcomes.


### H217b: C2.2 task organization is supported when every top-level task item is a checkbox task — **holds every gate; engine 0.1.33**

Tracking: [#217](https://github.com/jayanez/spec-torque/issues/217), increment 3 of #172, check 2 of 5. Pre-registered in
[docs/precision-h217b.md](precision-h217b.md), frozen in `bb814e2` against B217b = `develop` at `958f6c4d819c021ed3fa5e38dd7f3380239ec5cb`
(merge of #238, engine 0.1.32), before the candidate. Candidate (engine 0.1.33): C2.2 is `supported` when B217b reports it `partial` and every
top-level list item of the feature's tasks documents (the items at the least indentation of their document; wrapped lines, fenced lines, headings,
prose, tables and nested details are no units) is a checkbox task, with at least one. Otherwise the status is what it was. C2.2 becomes `supportable`;
the reachable maximum for a full scope is 22.0/30 (was 21.8). No finding, reference, decision or evidence item changes, and no score goes down.

| Gate | Result |
|---|---|
| 1. Twins and checks | holds: 36 twins (18 constructs, EN/ES; one added by the review, Amendment H217b-2): 20 fail on B217b (the ten target constructs) and all 36 pass on the candidate; `npm run check`, `npm run package:integrations` and the Claude plugin test pass |
| 2. History | holds: 0 of 716 units, 0 of 36 observations and 0 of 220 metric groups changed; synthetic replay 0 changed rows, 0 regressions |
| 3. Scopes | holds: 1,225 scopes (36 calibration roots and their features, 20 golden sets, 1,130 features of the 30 earlier roots), 0 violations of P1–P3, 0 invalid evidence |

Power: C2.2 `partial` → `supported` in 509 scopes; 40 totals raised, none lowered; distinct totals 131 → 131, maximum 21.0 → 21.2 (a dimension gains from verification only once every practice in it has a signal, so a C2 score moves only in scopes where C2.1 to C2.4 all do).
No fresh set and no
blind labels (no model call is authorized for #217; the check reads list markers, indentation and a checkbox, and its prediction is exact).

**Decision.** H217b lands: engine 0.1.33. Limits recorded: a plain bullet at the top level of a tasks document (a "Notes" list) keeps C2.2 `partial`; a `+` or numbered
task list alone leaves it `missing` (the signal reads `-` and `*`); a checkbox says a task is individually checkable, not that it is small, ordered or well-scoped. Next in the series:
H217c (I1.1 standardized document structure).

**Reviews before the PR:** see the pull request body for each reviewer's findings and their outcomes.

### H218: outcome-observability predicate for E3.1 — **stopped at gate 6 (blind labels); no engine change**

Tracking: [#218](https://github.com/jayanez/spec-torque/issues/218), increment 4 of #172. Pre-registered in [docs/precision-h218.md](precision-h218.md);
Phase A (Amendment H218-1) held gates 1 to 5 with no model call (48 twins; 20.1 % of 10,255 outcomes accepted on the earlier roots, 19.9 % of 8,026 on
the fresh set). Gate 6, run on 2026-12-09 under the owner's authorization (two Sonnet labelers, the pre-registered 100 outcomes, seed 218218, 50
accepted and 50 rejected; Amendment H218-2):

| Measure | Result | Threshold |
|---|---|---|
| Precision | 42/50 = 0.84 | ≥ 0.90: **fails** |
| Miss rate on rejected outcomes | 32/50 = 0.64 | ≤ 0.15: **fails** |
| Cohen's κ | 0.83 (94 of 100 items agree) | ≥ 0.6: holds |

**Decision.** The labels are conclusive, so stop rule 4 applies: H218 stops, Phase B (the E3.1 check in `src/core`) does not start, `ENGINE_VERSION` is
untouched and no word list is adjusted. The predicate's lists reject most outcomes that reviewers see as observable (a tool "returns" or "lists" a
thing, a state in other wording), and 8 outcomes were in neither English nor Spanish. A successor predicate would be a new hypothesis with its own
pre-registration and a new fresh draw. Limit: both labelers are Claude-family (same-model-family limit declared by the owner). Raw labels, key and
`h218-labels.ts` output: `fixtures/precision/h218-labels/`.


### H217c: I1.1 is supported when every work document opens with a title and keeps its headings in order — **holds every gate; engine 0.1.34**

Tracking: [#217](https://github.com/jayanez/spec-torque/issues/217), increment 3 of #172, check 3 of 5. Pre-registered in
[docs/precision-h217c.md](precision-h217c.md), frozen in `894c6af` against B217c = `develop` at `590282c03dea84b3846ef57e2c62c429c72d587b`
(merge of #241, engine 0.1.33), before the candidate. Candidate (engine 0.1.34): I1.1 is `supported` when B217c reports it `partial` and every work
document (specification, plan or tasks, not archived) has a titled level-1 heading as its first non-blank line, at least one level-2 or level-3 heading,
and no heading more than one level deeper than the one before it (fenced lines are no headings; instructions and context documents are no units). Otherwise
the status is what it was. I1.1 becomes `supportable`; the reachable maximum for a full scope is 22.4/30 (was 22.0). No finding, reference, decision or
evidence item changes, and no score goes down.

| Gate | Result |
|---|---|
| 1. Twins and checks | holds: 30 twins (15 constructs, EN/ES; one added by the review, Amendment H217c-2): 12 fail on B217c (the six target constructs) and all 30 pass on the candidate; `npm run check` 888 pass, 0 fail; `package:integrations` and the Claude plugin test pass |
| 2. History | holds: 0 of 716 units, 0 of 36 observations and 0 of 220 metric groups changed; synthetic replay 0 changed rows, 0 regressions |
| 3. Scopes | holds: 1,225 scopes (36 calibration roots and their features, 20 golden sets, 1,130 features of the 30 earlier roots), 0 violations of P1–P3, 0 invalid evidence |

Power: I1.1 `partial` → `supported` in 629 scopes; 152 totals raised, none lowered; distinct totals 131 → 132, maximum 21.2 → 21.5. No fresh set and no blind labels
(no model call is authorized for #217; the check reads the first line, heading markers and their levels, and its prediction is exact).

**Decision.** H217c lands: engine 0.1.34. Limits recorded: front matter or a comment before the title leaves a document without a title; a Setext heading is not a heading;
an empty work document blocks credit; the wording of a heading is not read, so the check says the shape is regular, not that the sections are the right ones. Next in the series:
H217d (C1.1 behavioral product specification).

**Reviews before the PR:** see the pull request body for each reviewer's findings and their outcomes.


### H217d: C1.1 is supported when every normative specification line names who acts — **holds every gate; engine 0.1.35**

Tracking: [#217](https://github.com/jayanez/spec-torque/issues/217), increment 3 of #172, check 4 of 5. Pre-registered in
[docs/precision-h217d.md](precision-h217d.md), frozen in `91cb138` against B217d = `develop` at `59125aff830a0414d83dd40233a0abd658c99842`
(merge of #242, engine 0.1.34), before the candidate. Candidate (engine 0.1.35): C1.1 is `supported` when B217d reports it `partial` and every normative
line of the specification documents (outside fences, not a heading or a quote, carrying a normative modal) names an actor or system from a closed English and
Spanish word list; at least one such line must exist. Otherwise the status is what it was. C1.1 becomes `supportable`; the reachable maximum for a full scope is
22.8/30 (was 22.4). No finding, reference, decision or evidence item changes, and no score goes down.

| Gate | Result |
|---|---|
| 1. Twins and checks | holds: 36 twins (18 constructs, EN/ES; two added by the review, Amendment H217d-2): 20 fail on B217d (the ten target constructs) and all 36 pass on the candidate; `npm run check` 900 pass, 0 fail; `package:integrations` and the Claude plugin test pass |
| 2. History | holds: 0 of 716 units, 0 of 36 observations and 0 of 220 metric groups changed; synthetic replay 0 changed rows, 0 regressions |
| 3. Scopes | holds: 1,225 scopes (36 calibration roots and their features, 20 golden sets, 1,130 features of the 30 earlier roots), 0 violations of P1–P3, 0 invalid evidence |

Power: C1.1 `partial` → `supported` in 35 scopes; 7 totals raised, none lowered; distinct totals 132 → 132, maximum 21.5 → 21.9. No fresh set and no blind labels
(no model call is authorized for #217; the check reads modal words, fences and a closed word list, and its prediction is exact).

**Decision.** H217d lands: engine 0.1.35. Limits recorded: a unit is one physical line, so a wrapped requirement whose actor is on another line has none; the list is read anywhere in the
line, not in subject position ("Errors MUST be shown to the user" counts, "Passwords MUST be hashed" does not); a role noun outside the list does not count; the check says every obligation mentions
an actor, not that the behavior is observable or complete. Next in the series: H217e (C2.1 technical context and foundations).

**Reviews before the PR:** see the pull request body for each reviewer's findings and their outcomes.


### H217e: C2.1 is supported when every plan document has a technical-context section — **holds every gate; engine 0.1.36**

Tracking: [#217](https://github.com/jayanez/spec-torque/issues/217), increment 3 of #172, check 5 of 5. Pre-registered in
[docs/precision-h217e.md](precision-h217e.md), frozen against B217e = `develop` at `52fb15915da1ee2bfbc846da77b8cac19e27f4cc`
(merge of #245, engine 0.1.35), before the candidate. Candidate (engine 0.1.36): C2.1 is `supported` when B217e reports it `partial` and every active plan document
has a heading (outside fences) containing `technical context`, `architecture`, `tech stack`, `contexto técnico`, `arquitectura` or `tecnologías` as a whole word, followed by content rather
than another heading. Otherwise the status is what it was. C2.1 becomes `supportable`; the reachable maximum for a full scope is 23.1/30 (was 22.8). No finding, reference, decision or evidence item changes, and no score goes down.

| Gate | Result |
|---|---|
| 1. Twins and checks | holds: 34 twins (17 constructs, EN/ES): 16 fail on B217e (the eight target constructs) and all 34 pass on the candidate; `npm run check` 906 pass, 0 fail; `package:integrations` and the Claude plugin test pass |
| 2. History | holds: 0 of 36 observations and 0 of 220 metric groups changed; synthetic replay 0 changed rows, 0 regressions |
| 3. Scopes | holds: 1,225 scopes (95 calibration and golden, 1,130 features of the 30 earlier roots), 0 violations of P1–P3 and P5, 0 invalid evidence |

Power: C2.1 `partial` → `supported` in 173 scopes; 27 totals raised, none lowered; distinct totals 132 → 132, maximum 21.9 → 22.2. No fresh set and no blind labels
(no model call is authorized for #217; the check reads headings and positions, and its prediction is exact).

**Decision.** H217e lands: engine 0.1.36. Limits recorded: the section is found by its heading, so architecture stated only in prose or under another name ("Stack", "Foundations") has none; a heading that merely contains a term counts;
the check says every plan has a titled section with something under it, not that the content is accurate or states compatibility. This closes the five checks of #217.

**Reviews before the PR:** see the pull request body for each reviewer's findings and their outcomes.


### H52d: block-level requirement admission — **stopped at gate 5 (power, inconclusive); no engine change**

Tracking: [#52](https://github.com/jayanez/spec-torque/issues/52), Phase B. Pre-registered in [docs/precision-h52d.md](precision-h52d.md), re-pinned on B52d′ = `develop` at
`b597819` (merge of #247, engine 0.1.36; Amendment H52d-2) and frozen in `cdfadd2` (Amendment H52d-3), before the candidate. Candidate `468cfbe` (engine 0.1.37, branch
`claude/52-h52d-candidate`): an item or paragraph that the line rule does not admit is a requirement line when its identity is an `FR`, `NFR`, `REQ`, `RF` or `RNF` ID (its own, its
nearest ancestor item's or its heading's) or it sits under an OpenSpec `Requirement:` heading, read by the requirement-set practices only (it is identified, defines no ID and resolves no
reference). Not merged: `ENGINE_VERSION` stays 0.1.36 on `develop`.

| Gate | Result |
|---|---|
| 1. Twins and checks | holds: 42 twins (21 EN/ES pairs) pass on the candidate; B52d′ meets exactly the 22 recorded (the 20 it does not meet are the ten target pairs that add a unit); the judge finds 0 violations and 0 unread units on the twins; `npm run check` 915 pass, 0 fail; `package:integrations` and the Claude plugin test pass. The candidate needed versioned expectations in earlier tests: `label-only-es` (H171b) and the range and removed headings (H52), whose paragraph now inherits the heading's first ID |
| 2. History | holds as predicted: 0 of 36 observations and 0 of 220 metric groups changed; **12 of 716 units changed**, the six distinct lines of the calibration controls, descriptive paragraphs under an OpenSpec `### Requirement:` heading, each E1.2 and E1.4 `unknown` → `negative` (`The station code is WH-320.`, `El folio de ejemplo contiene 98A.`, `In May, the trial used bay 4.`, `El rótulo 4 señala la salida.`, `A dry-run in May used series 21.`, `Nota de versión 4.8 para el pluviómetro.`), the owner's list to review; `precision:replay synthetic` 0 changed rows, 0 regressions |
| 3. Earlier roots | holds: 250 roots, 17,963 features, 718 with an admitted unit (11,140 units), 369 changed, **0 violations** and 0 unread units; E1.4 `supported` → `partial` 281 and `unknown` → `missing` 38, I1.2/I2.2 `missing` → `partial` 145 each, E1.2 `missing` → `partial` 31, `unknown` → `missing` 27, `unknown` → `partial` 11, E2.1 `unknown` → `supported` 38 and `missing` → `partial` 2, C1.2 `missing` → `partial` 24 (features that had no requirement), P2.1/C1.1 `missing` → `partial` 21 each; findings added E1.2 50 and E1.3 45, none removed; **P2.1/C1.1 `partial` → `missing` in 9 features (0.05% of 17,963, under the 2% budget)**. 3 features over the 500-document limit (`gonzalezpazmonica/savia` `.claude/commands`, `phenobarbital/ai-parrot` `sdd/tasks/completed`, `raphaelmansuy/edgequake` `specs/001-benchmark`) and 6 Markdown files over 1 MB listed, not judged; 250 of 251 roots (UMMAYA no longer exists). Recorded with the run, Amendment H52d-4 Development roots (17): 0 violations, 422 features, 12 with an admitted unit (495 units), 10 changed (E1.4 `supported` → `partial` 9, I1.2/I2.2 `missing` → `partial` 3 each, E1.2 `missing` → `partial` 1), 0 `partial` → `missing` of P2.1/C1.1 |
| 4. Fresh set and labels | **not run**: the judge finds 0 violations and 0 unread units on T2 and T2b (43 roots, 2,053 features, 79 with an admitted unit, 1,552 units; E1.4 `unknown` → `missing` 25, `supported` → `partial` 45; I1.2/I2.2 `unknown` → `supported` 25 and `missing` → `partial` 45; P2.1/C1.1 `missing` → `partial` 8; findings added: E1.2 4, E1.3 7; 0 `partial` → `missing`), but the precision sample has **76 lineages** (75 after the distinct-text rule) and the acceptance sample 47, under the 100 each bound needs. No label or adjudication is made; no model call |
| 5. Power | **inconclusive**: 76 lineages with a newly admitted unit in T2 and T2b (fewer than 100); the Spanish count needs labels and is unmeasured |
| 6. Evidence | holds on what ran: every added finding cites a unit the judge found (0 violations on the twins, the development roots and the fresh set) |

**Decision.** H52d stops without an engine change, as the page fixes for a failed gate ("the candidate is reverted, `ENGINE_VERSION` stays at the comparator's"). T2 and T2b held too few lineages with
admitted units for gate 4's bounds to be reachable (the precision sample draws only the newly admitted units, and only 16 of the 43 roots have any); the frozen design had no reserve query for a short set (unlike H171b). The owner's one-attempt decision on T2 and T2b is used. Observed, for whoever picks it up (not gated): (a) five repositories hold 1,364 of the 1,552 admitted units; (b) the rule admits
the paragraph under a heading that names a range or a removed requirement, and the six lines of gate 2 above, which the calibration reviews read as descriptive text; labels would have measured both; (c) the unspent authorization (two blind Sonnet labelers, one Sonnet adjudicator, about 650 units per labeler)
could still measure precision on the drawn packet (75 lineages) as information, not as a gate result.

**Reviews before the PR:** see the pull request body for each reviewer's findings and their outcomes.


### H188a: project decision markers and headings, second attempt — **holds every gate; engine 0.1.37**

Tracking: [#188](https://github.com/jayanez/spec-torque/issues/188). Pre-registered in [docs/precision-h188a.md](precision-h188a.md), frozen in `d0ab458` on
B188a = `develop` at `62881d0` (merge of #248, engine 0.1.36) before the candidate. H188's candidate (`31362f1`) ported onto B188a, with the one change the
gate-4 diagnosis required: a heading that matches the E1.1 or P2.5 pattern (`## Open questions`) stays a hit above decision lines. The judge (`h188a-judge.ts`)
tests prediction 4c's cap on the candidate's list. Candidate `5fd2b2d` (engine 0.1.37), with two review fixes in `6103c0c` (a decision line that only starts with `#` is content, not a heading; `markers: null` is a `config` error); the gates were run on `5fd2b2d` and again on `6103c0c`, with the same results. No model call.

| Gate | Result |
|---|---|
| 1. Twins and checks | holds: 30 EN/ES twins (the 28 of H188's candidate and the 2 heading twins) and 8 matcher and parser tests pass on the candidate; on B188a 28 twins fail and the 2 controls pass; `npm run check`, `npm run package:integrations` and `claude plugin test integrations/claude` pass |
| 2. History | holds: 0 of 716 units, 0 of 36 observations and 0 of 220 metric groups changed (`corpus:report`); `replay.ts synthetic` 0 regressions, 0 rows changed |
| 3. Roots without configuration | holds: 30 roots, 1,130 features, 0 differences from B188a apart from `engineVersion` |
| 4. Roots with the synthetic configuration | holds: **0 violations** of predictions 4 and 5. 284 decision lines in 26 features (4 roots; the same count H188 read), all listed as new decisions, none removed (4a); 30 findings removed, all on decision lines (4b); **no practice, traceability entry or dimension score changed** (4c to 4e); 0 invalid evidence items (5) |

**What changed from H188.** The 40 violations of H188 were 20 features × 2 practices. The judge's cap test moved to the candidate's list (a truncation by decision
lines is allowed), and the heading hit that the candidate dropped is kept: with both, every E1.1 and P2.5 list is unchanged on the roots.

**Known limits** (recorded, not defects; each is a decision for a later hypothesis): a decision section lists every non-blank line, table rules and bare list markers
included; an empty ATX heading and setext headings do not end a section; a checklist item (`- [ ] OD-01`) does not start with the marker; a heading preceded by a no-break
space does not open a section; a requirement heading above decision lines still counts as an identified unit in I1.2 and I2.2; R6's clause on clarification holds
vacuously (a decision line carries no E1.2 finding to anchor a question on); a hard-wrapped continuation of a marker line is still a requirement line (R2 is per line); a decision line shorter than 4 characters is listed but is no E1.1/P2.5 evidence (the engine's length guard). A supplied set (MCP `set`, `/api/analyze`) carries no configuration.

**Decision.** H188a holds every gate and lands: `ENGINE_VERSION` 0.1.37, with `docs/architecture.md`, `docs/es.md`, `docs/rubric.md`, the README badge and `CHANGELOG.md`
updated. The count is labelled as recognized markers on every surface since part 1 (#215); the empty states name the configured markers too (R6). No rule, prediction
or gate was changed after the candidate existed.

**Reviews before the PR:** see the pull request body for each reviewer's findings and their outcomes.

### #352: linear evaluation of seven practice signals — **no behaviour change; engine unchanged (0.1.37)**

Tracking: [#352](https://github.com/jayanez/spec-torque/issues/352). Profiling `analyze` on one long line found seven catalog patterns that backtrack: E1.3,
E2.5, E3.3, P1.1 and P1.4 quadratically, E2.4 and E3.1 cubically (one 4 KB line of `GIVEN WHEN ` took 187 ms). `practiceSignals` in `src/core/linear-match.ts`
evaluates them in linear time with the results of the catalog regexes, which stay verbatim as the public definitions: each term in order on one line segment, at
its earliest end. Blank lines skip the pattern and the P2.1/C1.1 actor check. Equal to the catalog regexes on more than 300,000 generated lines per practice; the analysis
JSON (without `createdAt`) was byte-identical on 683 sets in a local before/after comparison, not committed (its harness is not in the repository; the sets were the three
fixture directories, each fixture document under four roles, and 120 seeded random documents of the seven practices' terms);
`replay.ts synthetic --baseline origin/develop` 0 rows changed, 0 regressions; `corpus:report --baseline origin/develop` 0 of 36 observations and 0 of 220 metric groups
changed. `tests/analyze-growth.test.ts` fails if `analyze` grows more than 8× when its input grows 4×.

Follow-up after review of the merged PR (no behaviour change, engine unchanged; the 683-set comparison was repeated before and after it and stayed identical): the
seven catalog patterns that `practiceSignals` replaces are pinned in `tests/linear-match.test.ts` by source and flags, so a term added to a catalog regex fails the
test until `practiceSignals` and the test parts are updated together (the catalog entries carry a comment saying so); `practiceSignals` is a frozen object without
prototype; the E3.1 random parts hold the acceptance and success phrases together with the three-term sequence and its own separators, and both the phrase branch and the sequence branch have a floor of 500 positive cases; the shared parts include
`ſ`, `K` (Kelvin) and `İ`; `tests/analyze-growth.test.ts` first runs the 8 KB input alone and, if that takes over 250 ms, skips the 32 KB input for that attempt; a later run bound to take over a second is likewise one failed attempt (the other attempts still run), and the shape stops at once only when a run is bound to take over ten seconds (a lost cubic evaluator, E2.4 or E3.1, would otherwise run for
minutes; a lost quadratic one, E1.3, E2.5, E3.3, P1.1 or P1.4, is caught by the 8× ratio), reports every failing shape together, and says when its 5 ms floor decided.

**Reviews before the PR:** see the pull request body for each reviewer's findings and their outcomes.


### H366: C1.3 is not supported while a requirement has an unrecognized identifier — **gates 1–3 hold (gate 1's suite checks on the merge with `develop`, [H366-5](precision-h366.md#amendment-h366-5-2026-12-22-gate-1-suite-checks-on-the-owners-machine)); engine 0.1.38**

Tracking: [#366](https://github.com/jayanez/spec-torque/issues/366), follow-up to H217a ([#217](https://github.com/jayanez/spec-torque/issues/217)). Pre-registered in
[docs/precision-h366.md](precision-h366.md), frozen in `b93aba4` against B366 = `develop` at `081fa79edf42ea0e91452638f834c178b9d8afd9` (merge of #417, engine 0.1.37),
before the candidate. Candidate `3ec16c3` (engine 0.1.38): C1.3 is `supported` when H217a's rule holds and no specification requirement line or heading carries, in its
defining position, an ID outside FR, NFR, REQ, R, RF and RNF followed by a separator (`PERF-1:`, `**SEC-1**:`, `NF-1.2 —`); where it does, a C1.3 with a signal reads
`partial` with the new public reason `reason.unrecognized-requirements` (`count`, and the first five `ids`), in English and Spanish. The only move is C1.3 `supported` →
`partial`; no finding, reference, decision, evidence item or other practice changes, and `summary.reachable` does not move.

| Gate | Result |
|---|---|
| 1. Twins and checks | holds. Suite checks on the owner's machine ([Amendment H366-5](precision-h366.md#amendment-h366-5-2026-12-22-gate-1-suite-checks-on-the-owners-machine)), on `6fc2192` merged with `develop` `2dea8a8`: `npm run check` 1,299 tests, 1,246 pass, 0 fail; `claude plugin test integrations/claude` 31/31 after `npm run package:claude`. In the run's container, recorded before (H366-2): 44 twins (22 constructs, EN/ES): 18 fail on B366 (the nine targets) and all 44 pass on the candidate; the H217a twins and `package:integrations` pass. There, the same unrelated tests failed on B366 and on the candidate: a git date format in `tests/directory-artifacts.test.ts` (the environment) and two Spanish-pane tests of `claude plugin test`, 26/28 (a stale expectation, corrected by #418; [Amendment H366-6](precision-h366.md#amendment-h366-6-2026-12-22-why-the-pane-tests-failed-in-the-runs-container)) |
| 2. History | holds: 0 of 36 observations and 0 of 220 metric groups changed; synthetic replay 0 changed rows, 0 regressions |
| 3. Scopes | holds: 1,226 scopes (96 calibration and golden, 1,130 features of the 30 earlier roots), 0 violations of P1–P3 and P5, 0 invalid evidence |

Power: C1.3 `supported` → `partial` in 47 scopes (the golden set of #366 and 46 features of five earlier roots); 46 totals lowered, none raised; distinct totals 132 → 130,
maximum 22.2 → 22.2. All 46 are decided by requirement lines with a modal: `TG-00n` governance requirements in one root (40) and Spec Kit success criteria `SC-00n` written
with a modal (6); no heading alone moved a scope. No fresh set and no blind labels (no model call is authorized for #366; the check reads positions and an ID's shape, and its
prediction is exact).

**Decision.** H366 lands on condition that the suite checks of gate 1 (`npm run check`, `claude plugin test integrations/claude`) pass on the owner's machine before the merge,
recorded as a dated amendment. They passed on the merge with `develop` (Amendment H366-5). Engine 0.1.38, rubric `epic-heuristic-2` unchanged. Limits recorded: a line led by an unrecognized ID without a normative modal (or an FR, NFR or
REQ ID) is no requirement line and does not block; nor does a requirement line with no ID (I1.2 reports it); a token without the separator, in lower case or outside the
defining position does not count, nor does one in a plan or tasks document; a Kiro decimal reference (`1.1`) is out of scope. A success criterion written with a modal and an
`SC-` ID now keeps C1.3 `partial` until tasks can reach it under a recognized ID, which the reason says; whether success criteria belong among the units of C1.3 is left to
a later decision. From the independent review ([Amendment H366-2](precision-h366.md#amendment-h366-2-2026-12-22-independent-review)): the false credit of #366 survives when the
modal of an unrecognized requirement is on a hard-wrapped continuation line (the first line is not admitted, the continuation is not read), followed up by [H366a](#h366a-the-modal-of-a-requirement-with-an-unrecognized-identifier-is-read-over-its-whole-unit--gates-13-hold-engine-0139) below; the rule also blocks on
admitted lines that are not requirements: open-decision lines (R1 reads `admitted`, not `requirement`), assumptions and risks with a modal word (`A-1: … may …`), standards names
(`TLS-1.3: … MUST …`) and headings with no modal (`### US-1: Login story`), always towards `partial`, never towards credit, and the reason names them as IDs in no recognized form on requirement lines or headings;
an FR, NFR or REQ mention admits an unrecognized-ID line, an RF or RNF mention does not (H171b admission, an EN/ES asymmetry); an ID's length is not capped, and `FR-2a:`,
`PERF-1a:`, `PERF-1 -- text`, `PERF-1. text`, `*PERF-1*:`, `PERF-1—text` and a full-width colon neither define nor block. From the second review
([Amendment H366-3](precision-h366.md#amendment-h366-3-2026-12-22-second-review-namespaced-ids-and-reason)): a namespaced recognized ID (`VPC-REQ-01`, `SRS-RF-01`) no
longer blocks, as R1 reads "family"; an uncited one still earns credit, a follow-up. The builder's `SC-00n` success criteria block, and so does Spanish `puede`, where
English *can* is no modal. Gates 2 and 3 hold again on the corrected candidate, with the stricter judge. The independent review of that delta
([Amendment H366-4](precision-h366.md#amendment-h366-4-2026-12-22-independent-review-of-h366-3)) approved it. It reran gates 2 and 3 on `8bbc403` with the same results.
Its nits are resolved: the reason ends "use one of those forms", the judge's tests catch nine mutations, and the uncited-credit limit covers any hyphen-joined prefix
(`SEC-R-1`, `US-1-R-2`).

**Reviews before the PR:** see the pull request body for each reviewer's findings and their outcomes.


### H366a: the modal of a requirement with an unrecognized identifier is read over its whole unit — **gates 1–3 hold; engine 0.1.39**

Tracking: [#366](https://github.com/jayanez/spec-torque/issues/366), follow-up to [H366](precision-h366.md) (finding S2 of its independent review). Pre-registered in
[docs/precision-h366a.md](precision-h366a.md), frozen in `bca9d7b` against B366a = `171901b8365404aaa4ef360bdb8282825701a6fe` (the head of #425, engine 0.1.38), before the candidate.
Candidate `c13f7b9` (engine 0.1.39): a line led by an unrecognized ID also counts for C1.3 when its only modal is on an indented continuation directly after it, so a hard-wrapped
requirement (`PERF-1: Page load under 2s for the` / `  dashboard MUST hold at p95.`) blocks like the same requirement on one line. Only the modal is read over the unit, not an FR, NFR or REQ
mention. What the engine admits as a requirement line does not change, nor does any finding, reference, evidence item, other practice, reason code or text.

| Gate | Result |
|---|---|
| 1. Twins and checks | holds. Suite checks on the owner's machine ([Amendment H366a-6](precision-h366a.md#amendment-h366a-6-2026-12-22-gate-1-suite-checks-on-the-owners-machine)), on `553baa8`: `npm run check` 1,311 tests, 1,257 pass, 0 fail; `claude plugin test integrations/claude` 31/31 after `npm run package:claude`. In the run's container, recorded before (H366a-1): 42 twins (21 constructs, EN/ES): 14 fail on B366a (the seven targets) and all 42 pass on the candidate; the H366 and H217a twins and `package:integrations` pass. There, the same three unrelated tests as for H366 failed on B366a and on the candidate: a git date format in `tests/directory-artifacts.test.ts`, only in the run's container, and two Spanish-pane tests of `claude plugin test` (26/28) that expect a severity word the pane no longer uses, corrected by #418 |
| 2. History | holds: 0 of 716 line predictions, 0 of 36 observations and 0 of 220 metric groups changed; synthetic replay 0 changed rows, 0 regressions |
| 3. Scopes | holds: 1,227 scopes (97 calibration and golden, 1,130 features of the 30 earlier roots), 0 violations of J0, P1–P3 and P5, 0 invalid evidence |

**Replayed on each later head of #425** ([Amendments H366a-2 and H366a-3](precision-h366a.md)): `8bbc403`, where a recognized ID behind a namespace (`VPC-REQ-01`) is recognized, `6fc2192` and `6a338a7`. The last candidate is
`c9b28d5`. Gates 2 and 3 and the power are the same in all four runs. Four twins were added; the judge now also reads the namespace and judges the reason's text, the schema and rubric versions and `summary.notApplicable`.
On the candidate merged with `develop` `2dea8a8`, which contains #418, `claude plugin test` passes 31 of 31. An independent review of `c704a1c` approved it with changes to the texts and records, all made (H366a-3). The branch now contains `develop` `5dff684`, with #425 merged and the same engine (H366a-4).

Power: C1.3 `supported` → `partial` in 4 scopes (the new golden set and 3 features of two earlier roots); only its reason changes in 2 more, and its list of IDs grows in 6; 3 totals lowered by 0.3, none
raised; distinct totals 130 → 130, maximum 22.2 → 22.2. Twelve IDs are newly read, one per scope: eight `SC-`, three `TG-` and the `PERF-1` of the golden set. **The three public features that lose
credit are all decided by a Spec Kit success criterion whose `MUST` is in a wrapped side note** (`SC-004: … (regression coverage …, which this feature MUST NOT modify)`), not by a requirement in a family such
as `PERF-`. The earlier roots therefore show that the rule moves only what it predicts, and rarely; they do not show how often it corrects a false credit, nor whether those three moves are right.

**Decision.** H366a lands after #418 and H366, both now in `develop`, and on H366's condition: the suite checks of gate 1 (`npm run check`, `claude plugin test integrations/claude`) pass on the owner's machine before the merge, recorded as a
dated amendment. They passed on `553baa8` (H366a-6). Engine 0.1.39, rubric `epic-heuristic-2` unchanged. Limits recorded: a modal on an unindented (lazy) continuation, a common way to wrap a paragraph, still leaves C1.3 `supported`; one after a blank line, in a nested list item or on an indented line that starts a block (`>=`, `<`, `|`, `2027.`) is not read, nor is an ID on a
continuation line; success criteria, assumptions, risks, open decisions, user stories and standards names led by such an ID, and text in HTML comments, now also block when the modal is on an indented continuation, always towards `partial`. Whether success criteria belong among
the units of C1.3 stays open, as H366 left it, and now decides every public move of both hypotheses except the `TG-` ones.

### H429: a success criterion with a normative modal is a requirement that tasks must cite — **gates 1–3 hold; engine 0.1.40**

Tracking: [#429](https://github.com/jayanez/spec-torque/issues/429), follow-up to [H366](precision-h366.md) and [H366a](precision-h366a.md), which left the question open. Pre-registered in
[docs/precision-h429.md](precision-h429.md), frozen in `6d8f618` before the candidate `b7cd1f9`, against two baselines: `d4eafb3` (engine 0.1.39) and `081fa79` (engine 0.1.37, before H366). The owner decided the
product reading (decision D, 2026-12-22): `SC-<digits>` with a normative modal in its unit counts, and a tasks line must cite it; without one it neither counts nor blocks.

| Gate | Result |
|---|---|
| 1. Twins and checks | holds: 84 twins (42 constructs, EN/ES), 63 fail on 0.1.39 and all pass on the candidate; `npm run check` 1,316 tests, 1,261 pass, 0 fail; `package:integrations` passes; `claude plugin test integrations/claude` 31/31 |
| 2. History | holds: 0 of 716 line predictions, 0 of 36 observations and 0 of 220 metric groups changed; synthetic replay 0 changed rows |
| 3. Scopes | holds: 1,228 scopes against each baseline, 30 of 30 roots read, 0 violations of J0 and P1–P5, 0 invalid evidence |

Power: against 0.1.39, C1.3 rises to `supported` in 10 public features (5 with every criterion cited, 5 with no criterion that counts) and falls in none; against 0.1.37 it rises in none and falls in 42 scopes. The new reason
`reason.uncited-success-criteria` is given in 4 scopes.

**Decision.** Engine 0.1.40, rubric `epic-heuristic-2` unchanged. The gates show that the engine does what the owner decided, within the bounds of both baselines; they do not show that the 10 features that rose are well traced, nor that a cited criterion is
met. Limits recorded: a heading whose modal is only in the text below it does not count; a modal in a side note, or a lower-case `may`, makes a criterion count; a citation qualified by another specification counts; a task that cites only a criterion
leaves C2.3 `partial`; a draft of the builder with a modal in a criterion leaves C1.3 `partial` where the
repository already numbers its criteria (elsewhere the builder gives them no ID); a criterion under a configured open-decision heading counts.

**Independent review** of `dc77a1c` by a model other than the author: approve with changes, no blocker. It reran gates 2 and 3 with the same figures and found 0 violations on 36,900 generated scopes. Resolutions in
[Amendment H429-2](precision-h429.md#amendment-h429-2-2026-12-22-independent-review).

### H367: Kiro acceptance criteria and their citations count for C1.3 and C2.3 — **holds every gate; engine 0.1.41**

Tracking: [#367](https://github.com/jayanez/spec-torque/issues/367). Pre-registered in [docs/precision-h367.md](precision-h367.md), frozen in `48906992` (fresh sources `563e989c`) against
B367 = `develop` at `230667b8852142192d896a7bf2b6a4c7180fdcb5` (engine 0.1.40), amended in `b9650614` (A1) and `94abbc3f` (A2), all before the candidate and before any content of the fresh set was read.
Candidate `0740078de7304e43b4953f01f7bb03965b62d828` (engine 0.1.41): in `.kiro/specs/`, numbered acceptance criteria and the `_Requirements: …_` annotations that cite them are read, so they count for
C1.3 and C2.3, with three new public reasons, `reason.uncited-kiro-criteria`, `reason.unread-kiro-criteria` and `reason.unresolved-kiro-references`. The candidate was first `4e1d813d`; `22b0f039`,
`880b9349` and `0740078d` revised it before the fresh set was read. Gate 4 ran once, on the last of them.

| Gate | Result |
|---|---|
| 1. Twins and checks | holds: 137 constructs, EN/ES: on B367 every case reads as its pin says and the candidate expectations fail; on the candidate all pass; the H217a, H366, H366a and H429 twins pass; `npm run check` 1,734 tests, 1,678 pass, 0 fail, 56 skipped; `package:integrations` passes; `claude plugin test integrations/claude` 31/31 |
| 2. History | holds: 0 of 36 observations and 0 of 220 metric groups changed; synthetic replay 0 changed rows, 0 regressions |
| 3. Earlier scopes | holds: 1,232 scopes (102 calibration and golden, 1,130 features of the 30 earlier roots), 30 of 30 roots read, 0 violations of P1–P4, 0 invalid evidence, 0 moves outside `.kiro/specs/`; the four scopes that change are the golden sets of #367, and no total moves |
| 4. Fresh Kiro scopes | holds: 0 violations; 936 scopes (102 of them calibration and golden), 40 of 40 repositories read, 516 features with a native criterion and an annotation, 479 with a native citation that resolves, no Kiro feature skipped for size |

```sh
SPECTORQUE_H367_BASELINE=1 npx tsx --test tests/precision-h367.test.ts     # on a B367 engine
SPECTORQUE_H367_TESTS=1 npx tsx --test tests/precision-h367.test.ts
npx tsx --test tests/precision-h217a.test.ts tests/precision-h366.test.ts tests/precision-h366a.test.ts tests/precision-h429.test.ts tests/precision-h367.test.ts
npm run corpus:report -- --baseline 230667b8
npm run precision:replay -- synthetic --baseline 230667b8 --candidate 0740078d
npx tsx scripts/precision/h188-roots.ts
npx tsx scripts/precision/h367-judge.ts --baseline 230667b8 --candidate 0740078d --roots .spec-torque/precision/h188-roots.json
npx tsx scripts/precision/h188-roots.ts --sets h367
npx tsx scripts/precision/h367-judge.ts --baseline 230667b8 --candidate 0740078d --roots .spec-torque/precision/h367-roots.json
npm run check
npm run package:integrations
npm run package:claude && claude plugin test integrations/claude
```

**Power (fresh set).**

- Scopes: 936, of which 480 change; 760 scored before and after.
- Moves: C1.3 `missing` → `supported` 141 and → `partial` 337, `supported` → `partial` 1, `partial` → `supported` 1; C2.3 `missing` → `supported` 43 and → `partial` 435.
- Totals: 474 raised, 1 lowered, none from no total; distinct totals 107 → 114, maximum 22.2 → 22.2.
- The total that went down is `3fn__DesignerPunk#.kiro/specs/044-badge-base`, 15.8 → 15.5: its C1.3 goes from `supported` to `partial`, the one move of that kind.
- Features: 516 with a native criterion and an annotation, 479 with a native citation that resolves, in 40 repositories.

| Reason before → after | C1.3 | C2.3 |
|---|---|---|
| `no-evidence` → `check-satisfied` | 141 | 43 |
| `no-evidence` → `signals-found` | 1 | 279 |
| `no-evidence` → `uncited-kiro-criteria` | 178 | |
| `no-evidence` → `unresolved-kiro-references` | 264 | 264 |
| `no-evidence` → `unread-kiro-criteria` | 2 | |
| `signals-found` → `check-satisfied` | 1 | |
| `signals-found` → `uncited-kiro-criteria` | 1 | |
| `signals-found` → `unread-kiro-criteria` | 2 | |
| `signals-found` → `unresolved-kiro-references` | 1 | 1 |
| `check-satisfied` → `uncited-kiro-criteria` | 1 | |

- Unresolved parts by form: missing criterion 6,166, other 3,782, whole requirement 489, no task 233, range 221, all 52, ambiguous 13.
- Annotation-like lines that R4 does not read: `Validates` 1,260, other underscores 80, on the checkbox line 56, no underscores 52, bold 16.
- Unread requirement and criteria headings: criteria heading outside a requirement 974, no criterion and no definition 274, list item not read 177.
- Numbered lists under headings the rule does not recognize: other heading 344, another requirement form 38, another criteria form 25, numbered heading 19, no heading 1.

**Readings fixed before the fresh set was read**, with the frozen text open:

- only spaces and tabs are indentation, so a line that starts with a no-break space is not indented, and a bullet preceded by a no-break space is wrapped text of the line above;
- a range that carries another specification's prefix is left unresolved.

**Known differences between the engine and the judge, written down before the fresh set was read:**

- the engine is more lenient: it ignores hyphen-chained IDs that start with an external ID, which the judge counts as unresolved (`SC-001-1.1`, `SC-001-PERF-1`, `AUTH-FR-001-PERF-1-NFR-1`, `SPEC-2/RF-9-OTHER-FR-009`);
- the engine is stricter on `PERF-1-RNF-02` and `PERF-1-RF-001`;
- the engine is stricter at the limit of 200 IDs with a mixed part (`RF-33–34 1.103..1.304, 1.102 to 1.252, RF-21..RF-219`: 3 against 2).

**Sample of unresolved citations (after gate 4).** 104 parts, seed 367, drawn by feature; the counts are not weighted by part. Its extraction leaves out the calibration and golden scopes, so it counts
264 features with unresolved references where the gate's figures count 265. No part read contradicts the frozen text.

| Unresolved form | Parts read | Valid for a person, outside the rule | Not a resolvable citation |
|---|---|---|---|
| missing criterion | 45 | 28 | 17 |
| other | 40 | 32 | 8 |
| whole requirement | 15 | 15 | 0 |
| no task | 4 | 4 | 0 |

- Forms seen: prefixes (`AC3.2`) 10, semicolon lists 8, headings in other languages 6, numbering of another document 6, lines `N.k` 5, "All requirements" 5, a heading for each criterion 4, full-width colon 4,
  `N.M.k` 3, trailing notes 3, external IDs 2, bullets 2, `- (done)` 2, the escaped `- [ ]\*` 2, no criteria heading 1, trailing dot 1.
- "All", by a pattern count: 70 of 264 features (25 to 144 when the repositories are resampled), in 19 repositories; it is the only unresolved form in 47.
- The total that went down and the C1.3 `supported` → `partial` are the same scope, and the move is right: 10 of its 78 criteria are cited by nothing.
- 10 of 10 features that became `supported` are really traced.

**Limit: false credit.** A specification that cites the numbers of a central document is credited for the local criterion with the same number. Seen in four of five features inspected in one repository, none of
them `supported`. The follow-up is [#514](https://github.com/jayanez/spec-torque/issues/514), which also covers reading more citation forms.

**Correction after gate 4, by decision of the owner.** The text of `reason.unresolved-kiro-references` said "resolve to no single criterion, or belong to no task … Correct them in tasks.md". Most sampled
citations are valid for a person, so asking to correct them was wrong. It now reads: "Kiro requirement references that SpecTorque could not match to a single criterion or to a task: {count} (up to five shown:
{ids}). Check that they exist, and write each number in full, for example 1.2, 1.3." (and in Spanish accordingly). The rule, every status, score and evidence item are unchanged: the golden set of #367 changes
only in that sentence, and the judge's scopes, moves and totals on the known roots are the same. The frozen text of [precision H367](precision-h367.md) and the frozen judge keep the old sentence, so a run of
the judge on an engine with the new one reports the reason's text, and nothing else, as a difference in the scopes that carry that reason.

**Decision.** H367 lands: engine 0.1.41, rubric `epic-heuristic-2` unchanged. A Kiro specification can now rise or fall in C1.3 and C2.3, and most of what moves from `missing` ends `partial`. The gates show
that the engine and an independent judge read the frozen rule alike on these files; a pass cannot reveal a blind spot that they share. The fresh set is not labelled, so it does not show that a trace is
good, that a move is right, or how often a citation in another form is missed. The limits recorded in [precision H367](precision-h367.md#amendments) stand.

**Reviews before the PR:** see the pull request body for each reviewer's findings and their outcomes.
