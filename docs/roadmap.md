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
