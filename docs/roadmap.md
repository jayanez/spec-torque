# Delivery roadmap

Target release year: **2026**. Dates are planning checkpoints. Move a checkpoint earlier when its evidence and required people are available.

| Window | Deliverable |
|---|---|
| Nov 16–18 | Constitution, contracts, public repository and issue backlog. First import → assessment → evidence workflow; inspect all four native surfaces early. |
| Nov 19–22 | Builder, format detection, EN/ES checks and common panel. |
| Nov 23–26 | Reviewed refinement, exports, real-agent connection and integrated views. |
| Nov 27–30 | Clean installation, end-to-end qualification and corrections. |
| **Dec 1** | Operational V1: create/import → analyze → review an improvement → export through four agents and the common panel. |
| **Dec 4** | Four integrated visual views connected to the shared motor and exercised in real clients. |
| Nov 24–25 | Delivered: work-tree-scoped discovery and granular scope across all hosts ([#68](https://github.com/jayanez/spec-torque/issues/68)): engine, CLI, MCP and workbench first (#69–#71), then Claude Code, Codex, OpenCode, Pi and VS Code with a cross-host parity test (#72–#77). Found during the pilot on a large repository. Delivered in #81 and #82; packaging rebuilds before packaging (#87). |
| Nov 25–26 | Pilot precision follow-ups through the #39 replay: H5a wrapped continuations ([#78](https://github.com/jayanez/spec-torque/issues/78), engine 0.1.10), then H6 verification vocabulary and Spec Kit quickstart ([#88](https://github.com/jayanez/spec-torque/issues/88), engine 0.1.11) and H6a quickstart scope and test runners (engine 0.1.12), then #79, H8 plan-local `R-n` labels ([#80](https://github.com/jayanez/spec-torque/issues/80), engine 0.1.13), #85 (H85 demonstrative subjects, engine 0.1.14), H7a Spec Kit checklists as review context ([#79](https://github.com/jayanez/spec-torque/issues/79), engine 0.1.15), #84 and #94. |
| Nov 26 | 0.3.0 prerelease: native marketplace distribution (Claude Code and Codex catalogs, npm packages for OpenCode and Pi/ThinkRail, VS Code Marketplace and Open VSX), single product version and release workflow. |
| Dec 1–10 | Pilot feedback, installation fixes, accessibility, original bilingual examples and reproducible demo. |
| Dec 10 | 0.4.0, the first stable release: engine 0.1.37, rubric `epic-heuristic-2`, eleven practices with an automatic check, human confirmation in the workbench and project decision markers; npm `latest`. |
| Dec 15 | 0.5.0: status, roadmap and impact planning reports, `spectorque_status` and the Spec Kit extension; engine 0.1.37 and rubric `epic-heuristic-2` unchanged. |

Three workstreams: engine/formats; visual experience/builder; integrations/distribution. GitHub Issues records owners, dependencies, checks and state; this document does not duplicate their checklists. Reversible choices are resolved during implementation. November 26 is the target for locking pilot scope. Feature work continues on `develop` for the next release. Keep the pilot on an exact version and accept only agreed scope completion and fixes on its release branch. A qualified prerelease may ship before the pilot. A later release may include new features once they have their own verification and any affected pilot routes have been requalified.

V1 excludes code/test implementation verification, model training, advanced enterprise features and additional host-specific visual shells. Cursor, Copilot and Gemini CLI receive connection guides. The Codex visual deliverable is the Codex Desktop viewer in [#27](https://github.com/jayanez/spec-torque/issues/27). The shared VS Code workbench is tracked separately in [#5](https://github.com/jayanez/spec-torque/issues/5). Windows qualification follows [#34](https://github.com/jayanez/spec-torque/issues/34).

The [common-workbench qualification](common-workbench-qualification.md) records the clean installed-package browser checks on macOS. [#3](https://github.com/jayanez/spec-torque/issues/3) closed with explicit limits. Safari at the exact test widths and the manual Safari with VoiceOver walkthrough still need evidence.

The [EN/ES format corpus](format-corpus.md) has a reproducible comparison
with blind agent annotations and adjudication. Human validation remains
separate from the corpus evidence in [#2](https://github.com/jayanez/spec-torque/issues/2).

The proposed [local-model experiment](research.md#offline-model-research)
requires separate authorization and a reserved evaluation sample. Directory
publication and model-provider accounts do not determine delivery dates.

## Universal Specification Lifecycle

[#267](https://github.com/jayanez/spec-torque/issues/267) extends the [0.5.1 baseline](https://github.com/jayanez/spec-torque/releases/tag/v0.5.1) after the [0.5.0 qualification](https://github.com/jayanez/spec-torque/issues/266). The first delivery, [0.6.0](https://github.com/jayanez/spec-torque/releases/tag/v0.6.0), was published on 2026-12-29. It covers offline inspection, read-only capture from the three providers in the CLI and the standalone Workbench, and a reviewed update of one acceptance-criteria field in Azure Boards and Jira from the CLI. 0.6.1 adds the description of Azure Boards and Jira items to captures and asks for an acknowledgement of each change of meaning before a synchronization. The rest of this section is planned work. The goal is the same functional journey for Azure DevOps Services, Jira Cloud and GitHub Projects v2, with one selected backlog per project and external-only and hybrid storage qualified in English and Spanish. The repository-only workflow stays available offline.

From 0.7.0, each version must pass a parity check with the installed candidate, in English and Spanish: work against a provider must be as usable as work with local specifications (NFR-010). These versions are goals without a date.

| Version | Goal |
|---|---|
| 0.6.1 | Corrections: Azure and Jira captures include the description, and synchronization asks the person to accept each change that removes a sentence or alters an obligation, a quantity, a prohibition or an identifier. The live checks on its exact candidate are pending |
| 0.7.0 | Read parity on the three providers, with evaluation and refinement: findings, score and evidence, private drafts, scope by milestone, epic or feature, work item types and hierarchy, status, impact, comparison and export. Nothing is written to a provider |
| 0.8.0 | Management parity on Azure DevOps: apply an approved draft first, then create, edit, link, move, close and reopen work items, edit Wiki pages and manage milestones |
| Final | Management parity on Jira and GitHub, the skills and the native hosts, then qualification |

Items of a provider go through the same analyzer as local files before SpecTorque creates items or changes states. A version does not pass its gate without this loop, observed with the installed candidate in both languages:

| Version | Loop |
|---|---|
| 0.7.0, on each provider, from the CLI and the Workbench | The same text gives the same findings from a local file and from the provider, and the same score where the document roles match. Evaluate a feature and see its score and evidence, open a finding, clarify, refine, see the guard refuse a lost obligation, evaluate again with the draft and see the projected score next to the current one, and keep the draft. Nothing is written to the provider. The gate does not pass without the second score |
| 0.8.0, on Azure DevOps | Capture, score, refine, approve, apply, read again and new score, from the CLI and the Workbench |
| Final, on Jira and GitHub | The same loop, direct or assisted |

Beyond the field update of 0.6.0, management writes come to Azure DevOps first, then to Jira and GitHub in parallel. They stay assisted wherever a protected direct write has not been demonstrated.

| Milestone | Scope and exit evidence | Requirements |
|---|---|---|
| [M1 · Foundations and provider feasibility](https://github.com/jayanez/spec-torque/milestone/5) | Bilingual booking corpus and trust boundaries. Dated capability matrices distinguish documented and observed results by provider and operation. | FR-015–FR-020, NFR-008 |
| [M2 · External specifications and evidence](https://github.com/jayanez/spec-torque/milestone/6) | Reproducible external and hybrid analysis, original field citations, explicit coverage and scoped offline replay for all providers. Items are evaluated with the local engine. Standard and mapped types, hierarchy and milestones are read. | FR-015–FR-017, FR-022, FR-023, NFR-008 |
| [M3 · Bidirectional synchronization](https://github.com/jayanez/spec-torque/milestone/7) | Demonstrate reconciliation, exact approval, protected or assisted execution, interruption recovery, closure and reopening, for work items and milestones. | FR-017–FR-020, FR-022, NFR-008 |
| [M4 · Workbench and native integrations](https://github.com/jayanez/spec-torque/milestone/8) | Deliver refinement of provider fields with private drafts, accessible evidence comparison, approval, assisted verification and recovery. MCP and agents transfer proposed actions to the trusted review surface. The optional Spec Kit extension detects existing bindings and keeps generated reports out of scored evidence. | FR-015, FR-016, FR-019–FR-021, FR-024 |
| [M5 · Qualification and release](https://github.com/jayanez/spec-torque/milestone/9) | Match independently reviewed code, reproducible packages, installed clients, authorized provider runs and the owner's acceptance in both languages to the candidate. Record the maintainer's release decision. | FR-015–FR-024, NFR-008–NFR-010 |
| [M6 · Enterprise qualification](https://github.com/jayanez/spec-torque/milestone/10) | Verify restricted identities, process variants and partial visibility independently per provider. Publish observations specific to the tested policies. Safety defects block affected routes. | NFR-008–NFR-009 |

The [implementation index](../tasks/plan.md#lifecycle-implementation-order) points to the native GitHub dependencies. Schedule by completed prerequisites. Start the workbench read path as soon as the CLI read slice is ready. Enterprise qualification can follow each provider's functional run independently.

Prioritize Spec Kit interoperability for Lifecycle. Inspect artifact provenance, version and state, field-constraint drift and coexistence with the bundled GitHub extension. Test the 1.2.0 baseline, the 1.3.0 change that moves task publishing into the GitHub extension, 1.4.9 and 1.5.1. Use [Spec Kit capabilities](https://github.com/github/spec-kit/blob/v1.5.1/README.md#capabilities) and [upstream releases](https://github.com/github/spec-kit/releases) as compatibility references.

After Lifecycle, use acceptance and compatibility evidence to prioritize three follow-on tracks. Start with declarative profiles, presets and reviewed workflow overlays. Extend document evolution with historical comparison and evidence-linked completion review. Then explore integrity-checked bundles and catalogs, with separate design and qualification for any executable extensions. These tracks have provisional scope and version targets. No implementation-code verification is included in the Lifecycle release.
