# Low-effort annotation calibration

Two independent Codex review sessions used Luna Latest (`gpt-6-luna`, low
reasoning effort) with identical blinded packets and the original
annotation propositions. The calibration used the Codex resources
authorized for this task. The reviewers had no access to predictions,
reference labels, or each other's receipts.

| Local packet | Targets | Agreements before adjudication |
| --- | ---: | ---: |
| Two bilingual MDN lineages, six lines per source | 48 | 48 |
| Selected challenge cases | 12 | 11 |

The first packet produced 47 negative labels and one positive label.
The second packet combined three natural targets (including the two C0
changes discussed below) and nine constructed cases. The single dispute
was the Spanish possibility/permission example, with initial labels
`unknown` and `negative`. A third Luna session reviewed the disputed
source and retained `unknown`. The evidence validator rejected the first
adjudication receipt for a nested row and annotation-guide citations. The
same adjudicator corrected the schema and cited the original source. Agreement between sessions using the same model may reflect
shared errors. These packets assess receipt workflow and feasibility.
They do not establish model accuracy, a bilingual human reference, or
the expected agreement for a full labeling run.

Packet SHA-256 values are
`d28958ea49214187dca5cc0524b1bfefe4b1bffc9dbb956b2a9e9dcd34a67a52`
and `9efe4873928190e72b915f335682e83d0c400ef665cd0fe92d74fa83fed45875`.
Local evidence preserves both original reviews and the adjudication.
The [pilot protocol](stanza-natural-protocol.md) describes evidence
validation and separation between review and prediction.

## Implication for Stanza

The no-network development screen used the exact frozen B/C0/C1 cue
policy. The 18 lexical candidates from 624 sampled MDN E1.4 EN targets
produced two B-positive to C0-negative changes. C1 made one of the same
changes. Both review sessions independently labeled both changed E1.4
targets negative. The original lines list month names in documentation
for HTTP dates, with similar wording in both documents. This supports
testing a bounded deterministic handling of month lists on development
examples. It leaves the incremental value of a model for broader
ambiguity unresolved.

A target-passage-only repeat produced the same MDN unit results and ran
on the 10 lexical candidates among 420 E1.4 EN targets in the
[project extension](stanza-project-frame.md). Neither C variant changed
the selected project decisions. Passage and structural handling were
the same for these targets. The shorter repeat provides unit-level
evidence. Whole-document effects rely on the full-document run.

The two changes across 624 sampled MDN targets are 0.32% of sampled
targets. This is a development screening rate. The known-reference
denominator and paired interval required by [issue #38](https://github.com/jayanez/spec-torque/issues/38)
are still unavailable. Neither reserve was opened. Keep F2 gated and
avoid committing to a full labeling run for this narrow C0 policy.
Low-effort Luna is a workable provisional first pass when scope and
evidence are explicit. Preserve independent sessions, verify each
receipt and budget adjudication for ambiguity or incomplete context.

## Disposition after the deterministic replay

Stop the current C0/C1 integration candidate. The proposed shared engine
correction at local commit `dd3e5313bb44e33e608877013eded3d257e6de2e`
covers the two adjudicated month-list cases through deterministic
April–May–June context. On both original MDN documents, analyzed as
spec artifacts, engine 0.1.3 produced the spurious cue and an I1.2
finding. Engine 0.1.4 removed both. With the resulting empty requirement
sets, E1.2, E1.4, E2.1, I1.2 and I2.2 moved to unknown. The historical
EN/ES corpus retained all 716 predictions. These are local regression
results.

Keep both #38 reserves unopened. The observed development gain is
concentrated in the scoped pattern above. A future linguistic proposal
needs a new failure pattern, an explicit deterministic comparator and
the original [#38 continuation gates](https://github.com/jayanez/spec-torque/issues/38).
F2 remains gated. The deterministic [#39](https://github.com/jayanez/spec-torque/issues/39)
replay can collect and verify this class of feedback independently.
