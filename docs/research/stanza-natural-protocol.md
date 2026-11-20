# Public natural-document pilot protocol

Status: frame and candidate frozen before reserve access. Development labels,
sample-size approval and reserve run are pending. This protocol follows
[issue #38](https://github.com/jayanez/spec-torque/issues/38) and the pinned
[corpus annotation guide](https://github.com/jayanez/spec-torque/blob/3fb4914cbe508e4c1b603d24f919d55a348e6935/docs/corpus-labeling.md).

## Population and split

The population is naturally authored MDN HTTP reference Markdown for headers,
methods and status codes. It includes technical prose and examples with
different degrees of normativity. Its inference population is HTTP technical
reference prose. Its result has limited applicability to requirements written
for specific projects and to native Spanish authoring. Treat translation
availability as a design stratum and report Spanish coverage separately.
The lab assigns the spec role to all sampled source pages for the two cue
questions. Keep original bytes, path and lines, and record this explicit role
assignment alongside the paired report. This design estimates cue and
admission performance given the role assignment.

The [frozen frame](../../fixtures/research/natural-frame.json) stores both
repository commits, topic lineage, paths and pinned Git tree IDs. The same
canonical HTTP topic owns every locale version. Rank each topic by SHA-256
of `spectorque-38-natural-v1/<topic>` within section and bilingual
availability. Every fifth lineage starting with rank zero goes to
development. The split has 52 development lineages (52 EN documents, 16 ES)
and 190 reserve lineages (190 EN, 54 ES). No reserve text has been opened.
Record duplicate or derived topic sources found by a reserve custodian blind
to predictions. Cluster them as one lineage and quarantine cross-partition
duplicates before any evaluation. Preserve an exclusion ledger. The MDN
[attribution and licensing guide](https://developer.mozilla.org/en-US/docs/MDN/Writing_guidelines/Attrib_copyright_license)
governs reuse, including per-source exceptions. The frame contains metadata.

Download only development source when preparing the initial blind packet:

```sh
python3 scripts/research/prepare_natural_pilot.py fixtures/research/natural-frame.json "$PILOT_JSON"
```

The initial packet contains 68 source files and 1,630 unlabeled targets.
Rank eligible physical lines independently of engine predictions using
SHA-256 of `spectorque-38-line-v1/<locale>/<topic>/<line>`. An eligible
line contains two adjacent Unicode letters. Select up to 12 per document
and apply both cue questions at each location. Preserve the document and
all enclosing context for review. Include headings, quotations, examples
and unflagged lines in the sample. Reviewers resolve structural applicability
from the original source. The primary population is the resulting fixed
number of eligible lines per document.

## Reference workflow

The packet contains target IDs, exact source URLs, content hashes and
original documents. Send the same packet independently to two advanced
bilingual model reviewers only after provider and resource authorization.
Keep their model IDs, versions, prompts, batch and evidence records. Each
returns target ID, label, rationale and exact original source span. The
third reviewer sees conflicting labels and source context and records a
decision and evidence for each disagreement. Preserve two original
annotations and adjudication in separate files. A missing answer or
unresolved dispute remains pending for sizing purposes. A reasoned
`unknown` or `unsupported` remains in the dataset and outside the known
denominator. Preserve reviewer blindness to arm predictions and to other
reviews until adjudication. Treat the resulting labels as provisional.
Run an independently referenced bilingual human review when the release
for colleagues is prepared.

Each labeled development document can be submitted to the lab by joining
adjudicated labels on unit ID and passing the document array. Do not
fabricate labels or convert unresolved questions to negatives. The
runner accepts the development split. An evaluation invocation must be
versioned and reviewed before opening the reserve.

### Annotation receipts

Split the blind source by whole lineage. Every reviewer receives the same
13 batches and the original annotation propositions. The manifest
identifies each batch by its content hash. Keep each review in a separate
directory, with one JSON receipt per batch. Give each receipt
`packetSha256`, `reviewer`, `model` and an `annotations` array. Each
annotation has `id`, `label`, `reason` and `evidence`. Evidence is an
array of exact source excerpts, each with the one-based `line` and
verbatim `quote`. Preserve a provider run record for each receipt.

```sh
python3 scripts/research/natural_annotations.py "$PILOT_JSON" split "$BATCHES"
python3 scripts/research/natural_annotations.py "$PILOT_JSON" adjudication \
  "$REVIEW_A" "$REVIEW_B" "$DISAGREEMENTS"
python3 scripts/research/natural_annotations.py "$PILOT_JSON" join \
  "$REVIEW_A" "$REVIEW_B" "$LAB_INPUT" --adjudicated "$REVIEW_C"
```

The dispute packet sends the adjudicator only paired disagreements and
their source documents. The join operation requires both reviews for
every target and third-review decisions for all conflicts. It rejects
evidence excerpts that cannot be located on their cited line.

## Endpoint and sizing

Freeze C0 versus B as primary and C1 versus B as descriptive. B and C
share context, structural exclusions, EARS admission and bounded
quantity rules. C0 adds the single aligned English May POS criterion.
C1 requires dependency evidence as well. Record the code, executable,
resource, source, reference and packet hashes before evaluation. Treat
the existing #2/#37 sample as historical regression evidence and the
23 constructed targets as a separate diagnostic packet.

For each known E1.4 EN reference define loss as one for a false positive,
false negative, or positive-reference abstention. Compare B loss minus
C0 loss over the same set of known references. Resample whole document
lineages with replacement and recompute the ratio for 10,000 paired
replicates. Report the equal-tailed 95% interval and the number of
independent lineages. Report TP, FP, TN, FN, abstentions by reference
polarity, coverage, positive predictions on unknown references and
unsupported references by rule and language. Keep admission count and
whole-document finding changes alongside the endpoint. Record depth of
context, offsets and reasons for every failed or truncated passage.

Use the adjudicated natural development pilot to size the reserve. For
each EN lineage let `m` be known targets and `d` be the total paired
loss reduction. Estimate the standard deviation of `d - pilotDelta*m`
across lineages, divide by mean `m`, and use that cluster standard error
scale in planning. Simulate draws of whole pilot lineages at each proposed
reserve size, including their unknown and unsupported rates. Use a design
alternative of 5 percentage points of loss reduction, 80% joint planning
power and a two-sided 95% interval. Plan against both requirements
simultaneously: at least 3 points observed and a lower interval bound
above zero. As a sensitivity calculation under a normal approximation,
a cluster standard error scale of 0.10, 0.20, or 0.30 requires roughly
32, 126, or 283 independent lineages respectively. Use at least 20
independent English lineages for the interval. Pilot variability and
actual sample-size estimates are still unknown. If the frozen frame
cannot support the required size or the language/rule denominators,
record an inconclusive design and extend the frame under a new
pre-registration before opening either reserve.

Proceed only if C0 clears the primary threshold and interval, loses at
most two points of known coverage per rule and language, adds no false
positives in the other cells, and meets the validity and isolation
safeguards. Inspect the severity of unknown promotions and adverse
admission changes separately. Iterate when the evidence is inconclusive
or confined to constructed cases. Stop the integration proposal when
adequately sized evaluation supports parity with B, or when recurring
coverage, stability, or isolation regressions outweigh the improvement.

## Feedback dependency

For #39, a favorable #38 result supports a narrow F2 replay experiment
on the demonstrated cue, with independently grouped feedback cases and
the same B policy. F2 needs its own evidence of actionable errors and
review effort. The current construction-only improvement keeps F2 gated.
The deterministic feedback and replay design can proceed independently.
