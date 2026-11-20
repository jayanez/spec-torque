# Local feedback and guarded refinement spike

[Issue #39](https://github.com/jayanez/spec-torque/issues/39) tests explicit,
local feedback and two independent outcomes. The detector experiment covers
E1.2 line findings in English and Spanish OpenSpec fixtures. The clarification
experiment covers questions about actors, obligations, exclusions, quantities,
units, identifiers and open decisions. The product engine and its scores use
the existing rules throughout.

## Record and remove voluntary feedback

Use a source checkout with Node.js 22.20+ from the 22 series and the locked
dependencies. The commands are local research tools. Manual intake can stop
at `validate`. Persistence requires an explicit `record` with a private
directory. Development selections show the full version 2 event format in
[replay-selection.json](../../fixtures/research/replay-selection.json).

`revision`, `unit` and `set` are opaque UUIDs assigned by the operator.
`sourceHash` is the SHA-256 of the UTF-8 source document and `line` is its
one-based review location. The engine commit, runtime engine version, rule,
language and format identify the evaluated context. A flagged finding can be
correct, false positive or uncertain. An unflagged review can report a miss or
record uncertainty. Operator and synthetic provenance remain explicit. The
schema has no free-text or source-path field.

```sh
node --import tsx scripts/research/feedback.ts validate --input "$EVENT"
node --import tsx scripts/research/feedback.ts record --input "$EVENT" --store "$STORE"
node --import tsx scripts/research/feedback.ts list --store "$STORE"
node --import tsx scripts/research/feedback.ts export --store "$STORE"
node --import tsx scripts/research/feedback.ts delete --store "$STORE" --id "$EVENT_ID"
node --import tsx scripts/research/feedback.ts delete-set --store "$STORE" --set "$SET_ID"
node --import tsx scripts/research/feedback.ts purge --store "$STORE"
```

Repeated submission of the same live event returns its original ID without
extending retention. Conflicting dispositions remain distinct. Live records
expire 30 days after creation. List and export omit expired records, and
`purge` removes their files. Set deletion includes expired records in the same
set and is repeatable. Legacy v1 files support inspection, expiry and
individual deletion. Only v2 has set and revision binding for replay.
A process lock serializes commands. After an interrupted process, confirm it
has exited before removing a stale `.feedback-lock` or abandoned temporary file.

Export prints only schema and engine versions, rule, language, format, source
kind and disposition. Preview the allowlisted output before sharing because
even categorical rows may identify a small sample. Deletion applies to the
store. Previously exported copies and backup retention require their own
handling. No automatic network calls or scheduled tasks run.

## Reproduce development

Run from the source root. The historical corpus command also requires its
baseline revision in local Git history.

```sh
run_dir=$(mktemp -d)
node --import tsx scripts/research/replay.ts \
  --development fixtures/research/replay-development.json \
  --selection fixtures/research/replay-selection.json \
  --freeze fixtures/research/replay-freeze.json \
  --labels fixtures/research/replay-development-labels.json \
  --out "$run_dir/results.json"
node --import tsx --test scripts/research/qualification.test.ts
npm run corpus:report -- --baseline 8c1ace3cf0e8b562af4f3bf99c4bc16220ac98b8 \
  --labels fixtures/calibration/agent-reviews.json
```

The replay verifies the shared core against the source digest of the named
Git revision and pins development inputs, selected feedback and synthetic
labels by SHA-256.
Select a record deliberately from local inspection. Put its ID and event fields
in a selection entry, omitting the list-only `expiresAt` field, and record a
separate maintainer decision and rationale. The example selects one verified
miss per language. Replay checks that the source hash, unit, rule, location,
engine, language, format and timestamp match the frozen development case and
that the baseline actually missed the candidate. The selection and rationale
are distinct from evaluation labels. This candidate accepts only selected
unflagged misses. The intake supports the other dispositions for triage.

F0 uses unchanged engine findings. For the clarification comparison, the
existing E1.2 suggestion is represented as one generic question about the
verification limit per flagged unit. F1 groups alerts for the same line and
rule while retaining their original messages, then replays one candidate that
recognizes a narrow EN/ES phrase about an unspecified duration. A probe checks
phrase scope through the same engine on an in-memory copy. Evidence always comes
from the original document. F1 matches bilingual cues in source lines linked as context by the operator
and drafts questions with the source evidence. The packet carries line
locations and has no question-category field. F1 abstains when supplied
context has no recognized cue. Detector outputs and documentary questions are evaluated
separately.

The per-rule and per-language report includes both baseline-alerted and
baseline-unalerted cases. Coverage is the proportion with a known label and a
classified result. Engine abstentions and unknown reference labels are visible
outside the confusion matrix. A true positive with valid source evidence counts
as actionable. Valid evidence matches path, line and source prefix. Human
review must still assess semantic sufficiency. The effort proxy counts one
source inspection per sampled unit, plus each alert and question shown for
review. It excludes selecting context lines, consent and adjudication and does not
measure time or human effort.

## Development decisions

Each language has seven synthetic units and yields the same counts.

| Outcome per language | F0 | F1 |
| --- | ---: | ---: |
| True positives with valid evidence | 1 | 2 |
| False positives | 0 | 1 |
| True negatives | 3 | 2 |
| False negatives | 1 | 0 |
| Duplicate alerts | 1 | 0 |
| Valid alert evidence / alerts | 3/3 | 4/4 |
| Confusion-matrix coverage | 5/7 | 5/7 |
| Unknown detector labels | 2 | 2 |
| Engine abstentions | 1 | 1 |
| Newly alerted unknown labels | 0 | 0 |
| Relevant questions on known labels | 1 | 8 |
| Extra questions on known labels | 1 | 0 |
| Missing question categories on known labels | 7 | 0 |
| Review items | 12 | 19 |

- **Feedback and detector**. Continue testing the opt-in lifecycle and
  maintainer-directed replay. Keep the detector candidate research-only. It
  finds one omitted duration and introduces one false positive per language
  where the same phrase has a numeric bound. Alert grouping retains all
  messages. One alert on an unknown reference label persists in each arm.
- **Document refinement**. Continue evaluating evidence-linked questions as an
  editable review aid. The cue patterns were designed on the same synthetic
  development examples, so the question counts establish behavior on
  development only. A question is an open decision and confers no new product fact.
  The runner never edits source. The disposable-fixture qualification previews
  the exact replacement and source hash before testing a reviewed write through
  the existing workspace guard. It checks stale revisions and rejects changes
  to tested obligations, exclusions, quantities, units and identifiers. Actor
  identity and open decisions still require explicit review by the document owner.

## Blind evaluation protocol

Freeze the candidate commit and development manifest before giving a custodian
the evaluation instructions. The custodian assigns documents to a new reserved
set by source lineage, keeping translations, derivatives, examples from the same
upstream document, and template variants together. Include flagged and unflagged
lines, ambiguous and insufficient-context examples, and both languages. Record
source license, revision, transformation history and sampling decisions.
The supplied manifest has a null holdout hash. It reserves the evaluation step
and refuses holdout input until a custodian commits its hash. Replay also rejects
known lineage, revision, exact text or unit overlaps. The custodian is
responsible for detecting shared ancestry beyond those checks.

For eligible public text, once provider resources are approved, send the same
source units and labeling rubric to two independent advanced models without
predictions, each other's judgments, development labels or feedback decisions.
Each returns issue, clear or unknown for the detector and question categories
or unknown for clarification, with exact source locations and a rationale.
Keep the original judgments, model identifiers and versions, prompt version,
public corpus revision and evidence in the evaluation record. Have a separate
adjudicator review disagreements against the source, preserve unresolved
unknowns, and freeze final labels with `independent_adjudication` provenance.
The label schema is exercised by the synthetic labels and requires a case ID,
rule, SHA-256, detector disposition, clarification categories or null, source
line references and rationale. Model labels are provisional. Human bilingual
validation belongs to a later release evaluation.

The custodian runs `--holdout` without `--labels`, selects the context lines
before adjudication and seals the prediction receipt before labels are
revealed. Record its SHA-256 independently. To score, use the same frozen
inputs and add `--receipt "$BLIND_RECEIPT" --receipt-sha256 "$SEALED_SHA256"
--labels "$ADJUDICATED_LABELS"` with a new output path. The runner verifies
the receipt hash and byte-for-byte recomputed predictions before reading
labels. Keep the blind receipt and resulting scored report.
Historical #2 and PR #37 labels are agentic regression controls. The #8 pilot
is separate and voluntary. Any F2 run requires reproducible evidence from #38,
a frozen F2 configuration and a still-blind #39 reservation. This package
contains original synthetic material and records no provider, human or F2
evaluation.

## E1.4 month enumeration replay

A separate synthetic development packet selects a false-positive English
modality cue. F0 uses the baseline shared engine. F1 uses the exact local
candidate at `dd3e5313bb44e33e608877013eded3d257e6de2e` (engine 0.1.4).
Build that revision on Node 22.20+ in the Node 22 series with the locked
dependencies. Pass its `dist/core.js` as the frozen bundle:

```sh
run_dir=$(mktemp -d)
node --import tsx scripts/research/replay.ts \
  --development fixtures/research/replay-month-development.json \
  --selection fixtures/research/replay-month-selection.json \
  --freeze fixtures/research/replay-month-freeze.json \
  --labels fixtures/research/replay-month-labels.json \
  --month-engine "$CANDIDATE/dist/core.js" --out "$run_dir/results.json"
SPECTORQUE_MONTH_REPLAY_BUNDLE="$CANDIDATE/dist/core.js" \
  node --import tsx --test scripts/research/qualification.test.ts
```

The replay verifies the bundle hash, engine version and shared rubric
before using candidate evidence. For E1.4, the `issue` label denotes a
legitimate normative cue. Review and scoring treat a reported cue as an
alert. Documentary clarification remains separate. The original source
hash and evidence text are retained. If the report's four-span limit
could hide the target, the replay abstains. An empty requirement set
also remains unknown after a spurious signal is removed.

The sibling feedback test records the same synthetic event in a private
store, finds it by ID, checks the export allowlist, replays the selected
source, purges an expired record and deletes the live record. The fixture
covers two calendar lists, a real permission and an unresolved quoted
Spanish case. F0 produces two false positives. F1 removes both, retaining
one classified clear case and one abstention due to lack of admitted
requirements. The permission keeps its valid evidence and the unresolved
Spanish case stays unknown. The E1.2 duration candidate stays research-only.

### First opened public reservation

The blind custodian prepared 32 E1.4 targets from eight pinned MDN Web
API documents in four EN/ES lineages. The research engine assigned
these original documents the spec role and retained their bytes.
The [provenance record](../../fixtures/research/replay-month-holdout-provenance.json)
contains exact source references, targets and hashes of the packet,
frozen inputs, sealed predictions, reviews and score. The raw source,
reviews and reports are in local evidence storage. The original #38
reservations stayed closed.

Two independently prompted Luna Latest sessions at low effort agreed
on 25 of 32 targets. A third Luna session adjudicated seven disputes
using the original text. All three receipts passed the source quote
validator. The resulting provisional labels contain one normative
target and 31 clear targets. The selection is small and targets were
deliberately drawn from several types of Markdown context. Agreement
and measured coverage apply to this sample.

| Language, per arm | Targets | TP | FP | TN | FN | Positive abstentions | Negative abstentions | Coverage | Review items |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| EN | 16 | 0 | 1 | 8 | 0 | 0 | 7 | 56.25% | 17 |
| ES | 16 | 0 | 4 | 0 | 0 | 1 | 11 | 25% | 20 |

F0 and F1 returned identical target evidence and statuses. The sole
normative target was an abstention in both arms. All five alerts had
valid original evidence spans. No new error appeared on this sample.
This reservation verified the sealed replay and exposed existing lexical
and admission limits. The case mix provides little evidence for the
effect of the month rule beyond the known development pattern. Document
clarification was outside this E1.4 reservation.

- **Local intake and replay — proceed as a research workflow.** Explicit
  submission, lookup, expiry, removal, redacted export and frozen replay
  passed. Product rollout and operator usefulness require separate evidence.
- **E1.4 month guard — proceed as a bounded product correction subject to
  release checks.** Scope the claim to the reproduced cases and
  regression results. Explore broader E1.4 failures as a distinct design.
- **E1.2 detector — stop the current duration phrase candidate.** It
  introduced known false positives in both languages during development.
- **Document clarification — iterate.** The existing guarded preview
  and source-hash tests passed. Semantic relevance and review effort
  need a separate study with operator-selected clarification context.
- **F2 — keep gated.** The current linguistic candidate lacked a
  material incremental result over the deterministic control in #38.
