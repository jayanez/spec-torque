# Implementation plan

Approved scope: docs/requirements.md. Dates and workstreams: docs/roadmap.md. Task ownership, dependencies, acceptance checks and completion state live in GitHub Issues.

Deliver thin usable slices: bounded discovery and evidence; guided creation and common panel; reviewed refinements and exports; real host connections and native visual surfaces; clean-install and cross-platform qualification; pilot corrections and reproducible demonstration.

Implementation choices resolved: shared TypeScript engine, Node 22, React/Vite local workbench, optional explicit model use, bundled native runtimes and read-only MCP. No database, GPU, remote service or directory publication is required for basic operation.

## Next increments after corrective integration

PRs #10/#12 and corrective tracking #11 are integrated. Continue with the bounded
EN/ES normative-recognition increment in #2 (PR #13), then the remaining real-client
common-workbench routes in #1 (bounded evidence in PR #14 for Claude Code,
OpenCode and Pi). The original format-layout probes in #2 add regression coverage;
real-producer variants and independent labels remain pending. Complete the rest of the
format corpus and #3 acceptance before final native qualification in #4–#7 and
pilot #8. Arrange human accessibility checks during these increments. This order
does not change milestone scope or close any broader acceptance issue.

For each increment: reproduce defects first, verify focused regressions, run
`npm run check` and `npm run package:integrations`, require the three-OS and browser
CI checks, and obtain independent Luna Latest review before merge. Unsupported
client/OS combinations and human labels remain explicit pending evidence.

PRs #13–#17 are integrated. #1 is currently closed in GitHub; its documented
package/OS limits remain qualification boundaries, with client-specific remaining
work tracked in #4–#7. The next bounded correction addresses #7's reproduced empty
Pi print output and adds an explicit offline EN/ES text/JSON qualification route.
Package/skill discovery and supported-OS acceptance remain pending. Continue the
real-producer/independent-label corpus in #2 and human acceptance in #3 alongside
these client corrections.

## Work-tree-scoped discovery (#68)

The #8 pilot on a large Spec Kit repository showed that whole-root discovery fails
before any scope applies. Deliver it in two increments: first the shared engine, CLI,
MCP and workbench (#69–#71), then every host adapter, the skills and a cross-host
parity test (#72–#77). Discovery criteria are recorded in
[architecture](../docs/architecture.md#discovery-criteria). Detector precision
follow-ups from the same pilot (#78–#80, the #52 comment) follow the #39 replay
process and do not block this work.

Delivered: #81 (engine, CLI, MCP, workbench) and #82 (host adapters, skills,
parity test) closed #68–#77. H3a (#83, engine 0.1.9) is integrated through #86. Next
precision candidates from the pilot, by impact: #88 (E3.1/E3.2 vocabulary, 30 of 32
features) and #78 (wrapped continuations, the largest remaining false-positive class),
then #79, #80 and #85, each through the #39 replay process. A cross-host UI/UX
refinement (workbench auto-load, one scope control, a shared finding card) follows as
its own increment.

## Pilot precision follow-ups

Order agreed after #68: #78 and #88 first, then #79, #80, #85, #84 and #94, each
through the #39 replay (pre-registered hypothesis, synthetic twins, paired replay,
adjudication). H5 (#78) failed adjudication on units identified only by a cited
ID; the narrowed H5a (engine 0.1.10) passed and is integrated through #96. H6 (#88,
engine 0.1.11, product 0.2.4) adds acceptance-scenario and validation-table
vocabulary and discovers the Spec Kit `quickstart.md`. H6a (#88, engine 0.1.12,
product 0.2.5) reads the quickstart only as validation-method evidence and adds
test-runner vocabulary. H8 (#80, engine 0.1.13, product 0.2.6) treats a bare `R-n`
on a plan or tasks line as a local label unless the specification uses the `R-`
family. H85 (#85, engine 0.1.14, product 0.2.7) stops reading a
demonstrative that leads a noun phrase as an E1.3 pronoun subject; E1.2 detection is
unchanged and the clarifier treats a quoted label after a label noun as a named
option. H7 (#79) failed its redesigned
adjudication on the evidence it removed; the narrowed H7a (engine 0.1.15, product
0.2.8) reads Spec Kit checklists as review context that is never requirements text or an
open decision. H9 (#84, engine 0.1.16, product 0.2.9) leaves out of I2.3 the
references a line qualifies by another specification; its "not adopted" rule was
reverted. H106 (#106, engine 0.1.17) counts a labeled dependency field
(`Dependencies: T001`) with a task or requirement ID as P1.3 evidence.

## Lifecycle implementation order

The [requirements](../docs/requirements.md#universal-specification-lifecycle) and [roadmap](../docs/roadmap.md#universal-specification-lifecycle) define the scope. [#267](https://github.com/jayanez/spec-torque/issues/267) indexes the 47 functional issues and three independent enterprise checks. Use its native GitHub dependency edges for scheduling.

| Dependency level | Issue numbers | Observable increment |
|---|---|---|
| 1 | #268 | Requirements and the booking walkthrough mapped to milestones |
| 2 | #269–#273 | Corpus, trust boundary and separate Azure DevOps, Jira and GitHub feasibility matrices |
| 3 | #274 | Versioned snapshot, item and field-evidence contracts |
| 4 | #275–#277, #279–#281 | Bindings, analysis, planning and three read adapters |
| 5 | #278, #282, #283 | Offline and explicit remote CLI reads, field comparison and workflow capabilities |
| 6 | #284, #295 | Deterministic sync plan and workbench source selector |
| 7 | #285, #296, #298 | Approval binding, evidence comparison and inspect/propose MCP surface (#298 comes after 0.6.0) |
| 8 | #286 | Durable receipts and reconciliation after ambiguous outcomes |
| 9 | #287, #289, #291, #293 | Verified local application and provider write routes |
| 10 | #288, #290, #292, #294 | CLI execution and provider transitions |
| 11 | #297 | Accessible approval, assisted verification and recovery |
| 12 | #299–#305 | Portable skills, Spec Kit and installed host integration paths |
| 13 | #306–#307 | Independent adversarial review and bilingual walkthroughs |
| 14 | #308 | Reproducible, pinned candidate packages |
| 15 | #309–#312 | Installed clients and parallel real-provider runs |
| 16 | #313, #315–#317 | Human pilot and independent enterprise checks |
| 17 | #314 | Release decision and authorized publication workflow |

Use the [release runbook](../docs/release-runbook.md) for publication and follow-up. Start provider and participant coordination early. Record capability, execution mode, observed result and remaining scope separately in the owning issue.
