# Product requirements

Version 1.0 · Canonical language: English

| ID | Required behavior | Acceptance evidence |
|---|---|---|
| FR-001 | Create spec, plan and tasks from adaptive questions without invented facts. | EN/ES examples retain unanswered decisions and stable requirement references. |
| FR-002 | Import text, files, bounded local workspaces and public GitHub repositories. | Network/path failures are visible; GitHub content records a resolved revision. |
| FR-003 | Detect seven layout families and group by feature, role and archive state. | Fixture matrix covers role distinctions and independent ID namespaces. |
| FR-004 | Assess all 40 EPIC practices with five explicit states and source evidence. | Missing companions remain unknown; non-applicability needs a rationale. |
| FR-005 | Detect bilingual wording, simple consistency and requirement-reference issues. | Exact source lines; false-positive regression corpus. |
| FR-006 | Display radar, dimension scores, practices, findings and evidence navigation. | Keyboard and narrow-screen walkthroughs. |
| FR-007 | Ask concrete clarification questions and draft proposed refinements. | No invented limits; host-model prompt treats source as untrusted data. |
| FR-008 | Review, reject, accept, undo and reanalyze changes. | Stale hashes, altered obligations and concurrent edits reject safely. |
| FR-009 | Separate optional model judgments from deterministic analysis. | Basic flow works offline; provider errors preserve the document. |
| FR-010 | Export editable artifacts, Markdown/JSON reports and revision-bound badges. | IDs and feature paths survive export. |
| FR-011 | Offer CLI, skills and read-only MCP operations. | Protocol and command tests plus real host qualification. |
| FR-012 | Connect Claude Code, Codex, OpenCode and Pi to one motor and common panel by Dec 1. | Real client walkthrough: create/import → analyze → refine → export. |
| FR-013 | Complete the Claude Code Mod, Codex Desktop viewer, OpenCode TUI and Pi review widgets by Dec 4. | Select findings, inspect evidence and review refinements inside each supported client. Record installed-package evidence and any qualified local workbench handoff. |
| FR-014 | Keep session revision history and visible pending decisions. | Comparisons identify revision and rubric; drafts can be undone. |

| ID | Constraint |
|---|---|
| NFR-001 | Node.js 22, TypeScript, React/esbuild; local loopback server. |
| NFR-002 | No AI credentials, GPU or telemetry required for deterministic analysis. |
| NFR-003 | Test essential installation on macOS, Linux and Windows within host-supported surfaces. |
| NFR-004 | Bound document, traversal, request and provider output sizes. Reject symlink/path escapes. |
| NFR-005 | English canonical docs, Spanish guides, EN/ES analysis and examples. |
| NFR-006 | Apache-2.0 original work; preserve third-party attribution. |
| NFR-007 | Ship GitHub Releases/local packages; external directories are optional distribution channels. |

The release acceptance procedure is in [evaluation](evaluation.md). Requirements are commitments; [compatibility](compatibility.md) records what has actually been exercised. No requirement is accepted by an adapter file merely existing.

## Universal Specification Lifecycle

These requirements define the functional candidate under [#267](https://github.com/jayanez/spec-torque/issues/267). See the [milestone exits](roadmap.md#universal-specification-lifecycle) and [implementation order](../tasks/plan.md#lifecycle-implementation-order).

| ID | Required behavior | Acceptance evidence |
|---|---|---|
| FR-015 | Support local, external-only and hybrid projects. Bind an external or hybrid project to one Azure DevOps Services, Jira Cloud or GitHub Projects v2 backlog. Preview the account, origin, project, scope and field mappings before activation. | Refuse ambiguous bindings and require explicit rebinding on identity or scope changes. A local project opens without network traffic. An external-only project can complete the journey without a Git worktree. |
| FR-016 | Preserve stable item and field identities, revisions, original fragments, evidence locations, freshness and coverage across surfaces. | Rename a Jira key, inspect a GitHub item whose issue is inaccessible and retrieve a versioned Azure Wiki fragment. Partial reads stay visible. A work item type that was not read is listed with its count. Generated scaffolding contributes zero EPIC credit. |
| FR-017 | Create, clarify, relate, plan, update, transition, close, reopen and consolidate requirements and work under the provider's effective rules. Link externally produced branch, commit, pull request and test evidence. | Run the same booking and billing journey on all three providers. Display declared state, implementation evidence and heuristic quality separately. A closed item with an open task still calls for review. |
| FR-018 | Reconcile fields against the last verified common revision. In hybrid mode the backlog owns requirements, criteria, functional dependencies, priority and execution state by default. Git owns technical design and planning. Explicit mappings may override field ownership. External-only projects bind design and planning to configured remote locations. | Compare base, local and remote values. Identical concurrent edits converge. Different edits conflict. Missing access stays unknown. First binding requires explicit confirmation. Consolidation preserves the current behavior separately from its change history. |
| FR-019 | Approve exact selected operations, destinations, actor, mode, evidence, before and after values and required predecessors through the CLI or workbench. | Changing a bound input invalidates affected approvals. Selecting a child without a required parent fails. Direct execution requires demonstrated protection for the operation. Assisted execution pauses for the user's provider action and completes only after a matching readback. Explicit denial blocks both routes. An update that removes a sentence, or alters an obligation, a quantity, a prohibition or an identifier in it, needs a typed acknowledgement of that change before the batch is approved. |
| FR-020 | Record private per-operation receipts and resume interrupted work from verified observations. | Reconcile a lost create acknowledgement before permitting any retry. Suspend affected successors when an outcome is ambiguous. Advance the baseline only for verified changes. Compensation requires a newly approved plan. |
| FR-021 | Expose equivalent evidence through CLI, workbench, MCP, supported native clients and the optional Spec Kit extension. | Installed routes display original citations and transfer the selected scope to the trusted reviewer. MCP can inspect authorized data and propose changes. Only the CLI or workbench accepts approval and executes operations. Existing offline Markdown and `issues.json` workflows still work. |
| FR-022 | Read standard work item types and custom types mapped in the project profile, with their hierarchy. Let each project choose its milestone object from a closed list, with a default per provider. | Read an epic, feature, story, bug and task where the provider has them. Map a custom type and show an unmapped one as not read. Show the progress of an iteration, a version and a GitHub milestone. Offer closing and reopening separately, each only where the object allows it. |
| FR-023 | Evaluate the items of a provider with the same engine and rules as local specifications. The user chooses the items that form a feature and its plan, from the repository or from an item. Show findings, practices, dimensions and evidence, and name what is missing. | The same text gives the same findings from a local file and through HTML, ADF and Markdown, and the same score where the document roles match. There is a total only with a specification, a plan and tasks, and no provisional total. What was not read is unknown and never moves the score. Practices that depend on the form of a file are evaluated as in a local file, and labeled. Every result cites its item, field and revision. |
| FR-024 | Refine a provider field with clarifications and the preservation guard, before any write. Bind each private draft to its item, field and revision, and show its projected score as projected. | Open a finding, clarify, refine, see the guard refuse a lost obligation and keep the draft. The text outside the edited passage stays identical in HTML, ADF and Markdown. A passage that cannot be placed back safely is not applied. After an approved change, evaluate the text that was read again. |
| NFR-008 | Keep provider credentials outside repository files, browser payloads, journals, exports and model context. Store snapshots, drafts and receipts privately and isolate them by workspace, effective identity and source scope. | Exercise revocation, project switching, path escapes, secret redaction, malformed imports and deliberate sharing of selected excerpts. |
| NFR-009 | Qualify functional and restricted enterprise routes independently. Record what each fixture, installed client, authorized service and owner acceptance demonstrates. | Evidence ties to the candidate commit and package digest. Missing coverage remains explicit. A safety or privacy defect blocks the affected route. |
| NFR-010 | Make work against a provider as usable as work with local specifications, in English and Spanish. | The owner completes the same journey with local specifications and against each provider, with the installed candidate. Each step records whether it was as usable, direct or assisted. A step that was not run stays unknown. |

### Reference journey

1. Connect the selected provider and review the booking and billing scope. In external-only mode bind all artifacts remotely. In hybrid mode map technical design and planning to Git. In either mode, review the original requirement and trace its billing dependency and acceptance criteria (FR-015–FR-017).
2. Compare a 30-minute rule with a 60-minute proposal. In hybrid mode compare both current versions against the verified baseline. In external-only mode compare the proposed value and the freshly reread provider field against the preview revision. Preserve a negated billing obligation and report an inaccessible dependency as unknown (FR-016, FR-018). Evaluate the scope, open a finding, refine the passage and keep the draft (FR-023, FR-024).
3. Review the selected change and its required predecessors. Verify a protected write or complete the approved edit in the provider and request readback. Recover an interruption from the receipt, then link implementation evidence, close and reopen using valid transitions. Evaluate the text that was read again and compare its score with the previous one. Retain the open task and its review signal (FR-017, FR-019–FR-021, FR-023).

Lifecycle excludes cross-tracker replication, background synchronization, automated hard deletion and execution or verification of implementation code. A terminal status or evidence link cannot establish implementation. Publication and real provider operations follow their separate authorization and evidence requirements.
