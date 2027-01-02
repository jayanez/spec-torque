# Rubric reference

Rubric `epic-heuristic-2`, used by engine 0.1.41. Forty EPIC-derived practice concepts, paraphrased and adapted. See NOTICE for CC BY 4.0 attribution and docs/architecture.md for the original heuristic scoring policy. Textual signals are partial evidence; they do not establish complete semantic coverage.

| ID | Practice | Review action |
|---|---|---|
| E1.1 | Explicit clarification-seeking | Record unresolved decisions as specific questions, or explicitly state that none remain. |
| E1.2 | Quantified and measurable requirements | State the measurable outcome and operating conditions; ask for unknown values. |
| E1.3 | Bounded vocabulary and enumerations | Define domain terms and enumerate supported values. |
| E1.4 | Normative and structural consistency | Use intentional MUST, SHOULD or MAY wording consistently; preserve the chosen obligation. |
| E1.5 | Scope and verification boundaries | State explicit exclusions and the boundaries of verification. |
| E2.1 | Atomic behavioral statements | Split independent obligations while keeping conditions of the same obligation together. |
| E2.2 | Singular architecture and design facts | Record each design fact as a separate statement in the plan. |
| E2.3 | Isolated risks, assumptions and edge cases | Give each risk, assumption or edge case its own entry. |
| E2.4 | Singular definitions and scenarios | Define one behavior per scenario and one concept per definition. |
| E2.5 | Singular security and privacy properties | State applicable security and privacy obligations as separate, testable requirements. |
| E3.1 | Verification criteria and outcomes | Connect each requirement to observable acceptance criteria. |
| E3.2 | Validation methods | Describe an executable or manual method for checking each outcome. |
| E3.3 | Verification coverage | Cover normal, exceptional and boundary scenarios. |
| E3.4 | Verification completion and readiness | State what evidence is required to consider verification complete. |
| P1.1 | Declared assumptions and dependencies | Declare dependencies and assumptions, including an explicit absence where applicable. |
| P1.2 | Explicit constraints and scope | Document constraints that affect feasible solutions. |
| P1.3 | Requirement-level dependency traceability | Link each dependency or risk to the requirement or task it affects. |
| P1.4 | Dependency verification and failure handling | State how dependencies are checked and what happens when they fail. |
| P2.1 | Functional and user requirement coverage | Identify intended actors, capabilities and scope; completeness still needs domain review. |
| P2.2 | Exceptional behavior and scope definition | Describe relevant invalid input, failures, empty states and exclusions. |
| P2.3 | Operational and quality constraints | Describe applicable operational and non-functional expectations. |
| P2.4 | Dependency and delivery planning | Describe a delivery order and its prerequisites. |
| P2.5 | Completeness management | Track unanswered questions until a decision and owner are recorded. |
| I1.1 | Standardized document structure | Organize documents by purpose using recognizable headings. |
| I1.2 | Stable unique requirement identifiers | Give each requirement a stable, unique identifier. |
| I1.3 | Explicit template declaration | Declare the document convention and validate it. |
| I2.1 | Shared terminology | Use a shared glossary and consistent domain names. |
| I2.2 | Uniform identifiers and notation | Keep identifier syntax and references consistent. |
| I2.3 | Cross-artifact alignment | Reference requirement identifiers from plans and tasks, then inspect semantic agreement. |
| I2.4 | Consistent organization | Use a predictable organization across related artifacts. |
| I3.1 | Structured document organization | Group information in navigable sections with meaningful headings. |
| I3.2 | Cross-document navigation | Link related specifications, plans and tasks. |
| I3.3 | Comprehension support | Explain the product purpose and include a concrete example. |
| C1.1 | Behavioral product specification | State required behavior from the user or system perspective. |
| C1.2 | Separation of product and project concerns | Keep behavior identifiable and place implementation choices in supporting artifacts. |
| C1.3 | Traceable transition to implementation | Connect tasks to the requirements they implement. Automatic check since engine 0.1.32 ([H217a](precision-h217a.md)): every requirement the specification defines is named by a task; since engine 0.1.38 ([H366](precision-h366.md)), never while a requirement has an ID outside the recognized families, also when its modal is on an indented continuation line (engine 0.1.39, [H366a](precision-h366a.md)), nor (engine 0.1.40, [H429](precision-h429.md)) while a success criterion with a normative modal (`SC-001: … MUST …`) is cited by no task. Since engine 0.1.41 ([H367](precision-h367.md)) a Kiro feature's numbered acceptance criteria are requirements too, cited by `_Requirements: 1.2_` annotations; C1.3 is then `partial` while a criterion is uncited, a requirement's criteria cannot be read in full or an annotation part does not resolve. |
| C2.1 | Technical context and foundations | Document the technical context and required compatibility in the plan. |
| C2.2 | Task organization | Break delivery into individually checkable tasks. |
| C2.3 | Requirements-to-implementation traceability | Record the requirement IDs served by each task; links alone do not prove implementation. Automatic check since engine 0.1.32 ([H217a](precision-h217a.md)): every checkbox task cites a requirement that resolves. Since engine 0.1.41 ([H367](precision-h367.md)) a Kiro `_Requirements: 1.2_` annotation is a citation of its checkbox task; a part that resolves to no single criterion, or an annotation that belongs to no task, keeps it `partial`. Known limit: a number cited from another document, such as a central requirements file, is credited to the local criterion with the same number ([#514](https://github.com/jayanez/spec-torque/issues/514)). |
| C2.4 | Data models and evolution | Describe relevant data or interface contracts and evolution requirements. |

## Scoring and the reachable maximum

Rubric `epic-heuristic-2` (#172, since engine 0.1.31) scores each dimension by levels plus verification. With `n` applicable practices in the dimension, `s` of them with a signal (partial or supported) and `v` of them verified:

- while `s < n`, the score is `2 × s / n` (0.0–2.0, the share of practices with a signal);
- once `s = n`, the score is `2 + v / n` (2.0–3.0, the share of practices verified).

Dimension scores keep one decimal, and the total is their sum, out of 30. A dimension with an unknown practice has no score, and no total is produced while a dimension has none; a practice marked not applicable leaves the denominator. Verification counts only once every practice in the dimension has a signal: a supported practice in a dimension where another practice is missing counts as a signal, not as verification.

A practice is verified automatically when it is `supported`, which means a deterministic check holds for every unit, never a share of them. Only practices with such a check can be `supportable` (`src/core/catalog.ts`): E1.2, E1.4, E2.1, I1.2 and I2.2, and, since engine 0.1.32 ([#217](https://github.com/jayanez/spec-torque/issues/217), H217a), C1.3 and C2.3, the two directions of the trace, and, since engine 0.1.33 (H217b), C2.2, and, since engine 0.1.34 (H217c), I1.1, and, since engine 0.1.35 (H217d), C1.1, and, since engine 0.1.36 (H217e), C2.1: C2.3 is supported when every task (a checkbox list item with its wrapped lines, outside fences) cites a requirement that resolves in the feature, and C1.3 when every requirement the specification defines is named by a resolving citation on a tasks line and (since engine 0.1.38, [H366](precision-h366.md)) no requirement line or heading carries, in its defining position, an ID outside the recognized families (`PERF-1:`; a recognized ID behind a namespace, `VPC-REQ-01`, is recognized), which C1.3's reason then names (`reason.unrecognized-requirements`). This includes open-decision, assumption or risk lines and standards names led by such an ID; since engine 0.1.39 ([H366a](precision-h366a.md)) the modal may also be on one of the indented continuation lines directly after the line with the ID, but a modal on an unindented continuation, in a nested item or after a blank line is not read; since engine 0.1.40 ([H429](precision-h429.md)) a Spec Kit success criterion (`SC-` and digits) with a normative modal, read over the same lines, is a requirement that a tasks line must cite, and until one does C1.3's reason names it (`reason.uncited-success-criteria`), while a success criterion without a modal, or a heading without one on its own line, neither counts nor blocks, and at least one requirement of a recognized family must still be defined; Since engine 0.1.41 ([#367](https://github.com/jayanez/spec-torque/issues/367), [H367](precision-h367.md)), in a feature under `.kiro/specs/` each numbered acceptance criterion of `requirements.md` (`Requirement 1`, `Acceptance Criteria`, `2.` is criterion `1.2`) is a requirement and a `_Requirements: 1.2, 1.3_` annotation in `tasks.md` cites it for the checkbox task it belongs to. There both practices can fall as well as rise: C1.3 is not supported while a criterion is cited by no task or a requirement's criteria could not be read in full, and neither C1.3 nor C2.3 while an annotation part resolves to no single criterion or belongs to no task; `reason.uncited-kiro-criteria`, `reason.unread-kiro-criteria` and `reason.unresolved-kiro-references` count and name them. Where the two practices read `missing` before, they often read `partial` rather than `supported`: C2.3 while some checkbox task has no citation, C1.3 while anything above holds. C2.2 is supported when its checkbox signal exists and every top-level list item of the tasks documents (the items at the least indentation; headings, prose, tables, fences and nested details are not units) is a checkbox task; I1.1 is supported when its heading signal exists and every work document (specification, plan or tasks, not archived) opens with a titled level-1 heading, has a level-2 or level-3 section and never goes more than one heading level deeper than the heading before it (instructions and context documents are not units); C1.1 is supported when its signal exists and every normative line of the specification documents (a line outside fences that is not a heading or a quote and carries `MUST`, `SHALL`, `SHOULD`, `MAY` or the Spanish `DEBE` and `PUEDE` forms) names an actor or system from a closed English and Spanish word list (user, operator, system, service, API, usuario, sistema and the like), a line being one physical line; C2.1 is supported when its signal exists and every plan document (not archived) has a heading, outside fences, that contains `technical context`, `architecture`, `tech stack`, `contexto técnico`, `arquitectura` or `tecnologías` as a whole word and is followed by content rather than another heading. Each of the other practices reports partial at most, because a textual signal shows presence, not completeness; a citation shows that a task names a requirement, not that it implements it. Among the recognized families the notation never decides credit: FR, NFR, REQ and R read like RF and RNF, also behind a namespace (`VPC-REQ-01`); since engine 0.1.38 an ID outside them keeps C1.3 `partial` (H366). With every practice at its best status, E1 reaches 2.4, E2 2.2, I1 2.7, I2 2.3, C1 2.7 and C2 2.8, and every other dimension 2.0, so the highest reachable total for a full scope is **23.1/30**. Human confirmation in the workbench ([#216](https://github.com/jayanez/spec-torque/issues/216)), further automatic checks ([#217](https://github.com/jayanez/spec-torque/issues/217)) and E3.1 with an observability predicate ([#218](https://github.com/jayanez/spec-torque/issues/218)) are what can raise a dimension towards 3.0; raising the credit for presence alone is out of scope, because it would let signals without verification reach 3.

The Markdown report, terminal summaries, host panels and the workbench show this reachable maximum next to the score, and draw each dimension as a segmented bar: signal (the first two points), verified (the third point) and missing. The text hosts draw 15 cells, 5 per point (`▓` signal, `█` verified, `░` missing), followed by the score; the workbench draws the same segments in color and names them for assistive technology. The reachable maximum is computed from the catalog for the assessed scope (`summary.reachable` in the assessment, null when a dimension has no applicable practice), so a practice marked not applicable can change it. Choose a CI `--min` at or below it.

## Unread provider text

An assessment of a provider capture ([#276](https://github.com/jayanez/spec-torque/issues/276)) never lets text that was not read move a score. It runs the same engine and rubric, and then takes out what that text could change.

| Not read | Documents it could belong to |
| --- | --- |
| A mapped field that is unknown, forbidden or unsupported, or read in part: hidden or unknown content was left out, or the value is an excerpt that starts after line 1 | The one of its item |
| An item for which the profile maps no assessed field | The one of its item |
| A chosen member that the capture does not hold, or a card whose kind GitHub did not send: redacted, without content, or with an Issue that could not be read. Such a card gives no document and makes no role present | Specification, tasks, context |
| A chosen plan item that the capture does not hold, such a card chosen as the plan, or a chosen repository plan without content | Plan |
| Items that the capture counts or cannot count without naming them, except those outside the scope | Specification, tasks, context |
| A 1.0 capture that is not complete, which never recorded what it left out | Specification, tasks, context |
| The parent of an item that is a feature by default, when the capture does not know it: a specification above it may exist | Specification, tasks, context |

A field that is absent or not applicable is known to hold no text: it leaves its item read. A named item that the capture left out and that is not a member is only listed, as are Project fields of a GitHub card that were not received, as is design or plan text of a member that is not the chosen plan, and a card without a known kind that is not a member.

A GitHub Projects card that is a pull request, or that is archived, was read and cannot be part of a feature, whether it is chosen as a member or as the plan. It gives no document, makes no role present, defines no ID for other items and is not unread text: the result lists it apart with its reason, and no status, dimension, total or finding differs from those of a capture without the card. They can differ from those of the same card before it was archived, which counted then. A card outside the feature is listed too, with the IDs, when it defines an ID that the feature cites and does not define; the finding stays. While specification text of the feature is unread, what it does not define is not known, so no card is listed for that reason. An archived card whose content GitHub did not send, redacted ones included, stays unread text instead, which credits less. Drafts can be part of a feature. An imported capture without the card's item type is read by its type name. A limit: a card whose archive state was not received can be part of a feature.

A practice looks in one of those documents when the catalog gives it one of those roles. Then:

- `missing` and `supported` become `unknown`, with the reason `reason.unread-text`. A practice that the analyzer already leaves `unknown` takes that reason only when an unread role has no document at all.
- `partial` becomes `unknown` for I1.1, C1.1, C1.3, C2.1, C2.2 and C2.3, which more text can make `supported`.
- `partial` stays for I1.2, I2.2 and P2.1 only if the documents with no unread text also give `partial` by themselves.
- `partial` stays for every other practice only if the analyzer also gives `partial` without the documents that have a field read in part, because any line of them can be incomplete: a table row, a heading or a code block can lose a part. A field that was not received leaves the other lines as they are, but it could follow a heading that ends a field of the same item, so in that run such a heading is written as a bare `#`: it stays a heading and says nothing.

Dimensions and the total then follow the rules above. A total still needs the specification, the plan and the tasks.

Some findings are withheld and counted instead of reported:

- `I2.3.undefined-reference`, when specification text of the feature is unread, or an item outside the feature may define the ID in text that was not read: a specification or requirement with unread text, a card without a known kind, or a named item that the capture left out for a reason other than its type or the scope.
- `I2.3.defined-outside-scope`, when specification text of the feature is unread. The unresolved entries of `traceability` are then left out too.
- Those two, on a line of a field read in part: it may have lost the words that name another specification.
- `I1.2.duplicate-identifier`, when a specification line of a field read in part opens with the ID: a heading can lose what set the two definitions apart.
- `I1.2.missing-identifier`, in a document with unread text.
- `I2.3.opposite-obligations`, when either of its two lines comes from a field read in part: what was lost may set them apart, as two table rows that differ in a lost cell.

Limits. A plan item whose kind maps a design or plan field, and leaves it empty, gives an empty plan, as a blank `plan.md` does: its description is not read as the plan. The findings that name words on a line are reported also from a field read in part, although a table row, a heading or a code block can lose a part of its line: `E1.2.unbounded-wording` and `E2.1.compound-obligation` name words of a requirement line that were read, and `E1.3.pronoun-subject` needs a line that opens with the pronoun, while a row opens with `|`, a heading with `#` and a line of code is no requirement. The exception is a `[NEEDS CLARIFICATION: …]` marker split over two cells: if the cell that opens it or the one that closes it is lost, what is left of the marker is read as text, which can give a false `E1.2.unbounded-wording` or `E2.1.compound-obligation` warning, with no change of status or score.

### The default features of a capture

A person can choose the items of a feature and its plan. Until then ([#488](https://github.com/jayanez/spec-torque/issues/488)):

- A feature is the nearest specification (an epic or a feature) above its items. An item with none above is its own feature, with what is under it. There is no plan.
- A parent that the capture names and does not hold is the feature of its children, and counts as unread. A child that only its parent names is a member, unread too, and one whose parent the capture does not record and that several items name is unread in the feature of each of them.
- An item that was not read and whose parent the capture records goes where that parent is, so it leaves incomplete only that feature. One that has no parent, or whose parent is in none of these features, is only listed.
- An item that was not read, or a card without access, whose place is not known, also because the chain of its parents ends at an unread item whose own parent is not known, may belong to each feature whose children are not all known, and leaves it incomplete: one with an unread member, or a member whose links were not read in full. Jira never sends all the links of an issue, so there it leaves every feature incomplete. Mapping its type and capturing again, or choosing the items of the feature by hand, solves it. In a feature whose items a profile writes, such an item does not block the total and is said in a note; what the capture names for certain under or above the chosen items and does not hold still leaves it incomplete, also when a pull request, an archived card or an item outside the scope is in between. An item that was read and left out stops that: leaving it out was a decision. An item outside the scope is a member only if a member names it as a child.
- A pull request or an archived card is in no feature. What is under it belongs to what is above it.

The default profile reads the description of every kind of item and the acceptance criteria that the capture holds. The repro steps of an Azure bug are read after its description and count as it does; when both have text, both are kept, each with its own evidence. A description that a capture never recorded is unread, and so are the repro steps of a bug. Titles are shown and not assessed, so a task with only a title makes the tasks present and gives no evidence, as a blank `tasks.md` does.

### Practices that depend on the form of a file

I1.1, I1.2, I1.3, I2.4, I3.1, I3.2, C1.3, C2.2 and C2.3 look for headings, an ID on each line, a declared template, links to `.md` files, `- [ ]` tasks and IDs cited in tasks. A backlog says some of that with its own IDs, types and links, which are not evidence here. They are scored as in a local file, so the same text gives the same result in both places, and carry a label. The `I1.2.missing-identifier` findings of one item are one group that names its stable ID.

## Human confirmation of practices

Increment 2 of #172 (#216) lets a person verify what no deterministic check can: a reviewer confirms a practice in the workbench. A confirmation is a person's act, never a model's, and it changes no automatic result: an assessment without confirmations scores exactly as before, so neither `ENGINE_VERSION` nor `RUBRIC_VERSION` changed for it.

- **Record.** Practice ID, the cited evidence lines (path, line, text, read from the work tree), the reviewer, the time, the assessment revision the reviewer saw and the SHA-256 of each cited document. The records live in the work tree, in `.spectorque/confirmations.json` (schema `1.0`, validated whenever it is read: a malformed or unknown-version file is refused and named, never ignored), so they are versioned with the specifications they confirm. The canonical assessment never holds them.
- **Refused.** A practice that is not in the catalog, a confirmation without evidence or with more than 20 lines, a cited line that does not exist or is blank, a document outside the work tree, a reviewer name that is empty, longer than 100 characters or on several lines, and text the reviewer did not see (the hash of what the workbench showed differs from the file on disk).
- **Staleness.** A confirmation is stale when a document it cites has a different hash: it gives no credit, the workbench says so and asks for a new confirmation, and nothing carries over across an edit. A confirmation that cites a document outside the scope being read is not part of that scope: it gives no credit and the reports leave it out. Confirming a practice again replaces an earlier confirmation of it that cites the same documents.
- **Credit.** A current confirmation counts as verification for a practice with a signal (`partial`), and only once every applicable practice of its dimension has a signal (`s = n`), exactly as an automatic check would; it never raises the credit for presence. A confirmation of a practice that is already verified, has no signal, or sits in a dimension that is still missing a signal is kept and gives nothing yet. The score is then `2 + (v + c) / n`, with `c` the credited confirmations, and no other dimension moves.
- **Shown apart.** Every host and report shows automatic and confirmed credit separately: `21.3/30 (automatic 20.9 · +0.4 confirmed · highest automatic reachable 23.1)`. The text bars add a fourth glyph, `▤` confirmed, after `█` verified; the workbench draws a fourth segment and names the four in the bar's accessible name. A work tree without confirmations is drawn as before.
- **Exports.** The Markdown report (CLI `report`, MCP `export_report`, the workbench download) has a **Confirmations** section: each practice, whether it counts, who confirmed it, when, against which revision, the cited lines, and which are stale. `spectorque credit --json`, the workbench JSON download and the Codex JSON export carry the same data as `credit`; `analyze --json` and MCP `analyze_specs` stay the canonical English assessment.

The CLI gates `--min` and `--require-complete` read the automatic score only: a reviewer's confirmation never moves a gate without a decision to say so. Only the workbench writes confirmations, after an explicit action; the CLI, MCP and the other hosts only read them. A confirmation is evidence of a person's review, not of correctness.

### Earlier rubric

`epic-heuristic-1` (engines up to 0.1.28) scored a dimension `round(3 × mean)` over its applicable practices, with supported = 1, partial = 0.5 and missing = 0. Every dimension stopped at 2, so the reachable total was 20/30 and a supported status did not move the total at the ceiling. Assessments record their `rubricVersion`; a total from one rubric is not comparable with a total from the other.
