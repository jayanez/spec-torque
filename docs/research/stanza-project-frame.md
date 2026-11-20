# English project specification frame

This is a separate extension of the [MDN natural development pilot](stanza-natural-protocol.md).
It adds engineering specifications and enhancement proposals to investigate
how often an English modal cue can change a decision in project documents.
The selected projects cover observability, infrastructure and programming
languages. The extension is English only. Spanish estimates remain tied
to the original MDN stratum.

The [frame](../../fixtures/research/project-frame.json) records exact Git
revisions, paths and blob IDs. Define lineages by KEP number, Rust RFC
number, or OpenTelemetry specification module, with a shared lineage for
OpenTelemetry foundation pages. In each project rank lineages by SHA-256
of `spectorque-38-project-frame-v1/<repository-name>/<lineage>`. Assign the
earliest fifth, capped at 12, to development, then assign up to 80 to
reserve. Keep the projects and the MDN frame as separate strata. Retain
the same physical-line target rule and 12-line maximum per document. The
role assigned for analysis is spec. KEP and RFC entries may include
historical proposals. Any claim is limited to this sampled population.

| Source | Development lineages | Reserve lineages |
| --- | ---: | ---: |
| [OpenTelemetry specification](https://github.com/open-telemetry/opentelemetry-specification/tree/c216b8227a6c893fdb148135a780fc4e7762d0b3) | 3 | 11 |
| [Kubernetes enhancements](https://github.com/kubernetes/enhancements/tree/cac930cb9d7c70192016865425f943c339414011) | 12 | 80 |
| [Rust RFCs](https://github.com/rust-lang/rfcs/tree/f43d5789b838fb0d80962e3d4b45fb9ddfcc9a07) | 12 | 80 |

The extension freezes 171 candidate reserve lineages by metadata. The
development packet contains 35 original Markdown documents and 840
unlabeled targets. Each downloaded document matched its pinned Git
blob. OpenTelemetry and Kubernetes declare Apache-2.0. The Rust RFCs
repository describes a transition to Apache-2.0 or MIT and repository-level
metadata does not establish per-file terms. Retain upstream provenance
and notices. The versioned frame contains source pointers, not prose.

```sh
python3 scripts/research/freeze_project_frame.py "$PINNED_LISTINGS" "$PROJECT_FRAME"
python3 scripts/research/prepare_natural_pilot.py "$PROJECT_FRAME" "$PROJECT_PILOT" --project-frame
python3 scripts/research/natural_annotations.py "$PROJECT_PILOT" split "$PROJECT_BATCHES"
```

The scope of the C0 policy is narrow. A development-only lexical screen
identified at most 18 of 624 E1.4 EN targets in MDN and 10 of 420 in the
project extension that could change through the linguistic May rule.
A candidate still needs contextual admission and the selected Stanza
part-of-speech result. These counts do not assign reference labels or
estimate precision. Keep the screen blind to the reference reviewers.
Use the screen to decide how much of the development packet merits
labeling before committing resources to a full evaluation.

Use the [issue #38](https://github.com/jayanez/spec-torque/issues/38)
thresholds and the original paired endpoint. Review the development
evidence before selecting a powered reserve sample. Define any pooled
target population and stratum weights before opening reserve text. Until
then, the project and MDN results have separate denominators.
