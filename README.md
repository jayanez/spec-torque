# SpecTorque

<p align="center">
  <img src="https://raw.githubusercontent.com/jayanez/spec-torque/8d6f1bfc709c85925bc824c7c2173db28002c186/docs/assets/brand/icon-128.png" width="72" height="72" alt="SpecTorque icon">
</p>

<p align="center">
  <a href="https://github.com/jayanez/spec-torque/releases"><img src="https://img.shields.io/github/v/release/jayanez/spec-torque?label=GitHub&amp;labelColor=173f4f&amp;color=196d83&amp;logoColor=white&amp;logo=github" alt="Latest GitHub release"></a>
  <a href="https://www.npmjs.com/package/spectorque"><img src="https://img.shields.io/npm/v/spectorque?label=npm&amp;labelColor=173f4f&amp;color=196d83&amp;logoColor=white&amp;logo=npm" alt="npm latest version of spectorque"></a>
  <a href="https://marketplace.visualstudio.com/items?itemName=jayanez.spectorque"><img src="https://img.shields.io/badge/VS%20Code%20Marketplace-spectorque-196d83?labelColor=173f4f&amp;logoColor=white&amp;logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxNiAxNiI%2BPHBhdGggZD0iTTYgNCAyIDhsNCA0bTQtOCA0IDQtNCA0IiBmaWxsPSJub25lIiBzdHJva2U9IndoaXRlIiBzdHJva2Utd2lkdGg9IjEuNiIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8%2BPC9zdmc%2B" alt="SpecTorque on the VS Code Marketplace"></a>
  <a href="https://open-vsx.org/extension/jayanez/spectorque"><img src="https://img.shields.io/open-vsx/v/jayanez/spectorque?label=Open%20VSX&amp;labelColor=173f4f&amp;color=196d83&amp;logoColor=white&amp;logo=openvsx" alt="SpecTorque on Open VSX"></a>
  <a href="https://registry.modelcontextprotocol.io/v0/servers?search=io.github.jayanez/spectorque"><img src="https://img.shields.io/badge/MCP%20Registry-spectorque-196d83?labelColor=173f4f&amp;logoColor=white&amp;logo=modelcontextprotocol" alt="Listed in the MCP Registry"></a>
  <a href="docs/connect.md"><img src="https://img.shields.io/badge/Hosted%20MCP-connect-196d83?labelColor=173f4f&amp;logoColor=white&amp;logo=modelcontextprotocol" alt="Hosted MCP server at mcp.spectorque.dev"></a>
</p>

<p align="center">
  <a href="docs/integrations.md#claude-code"><img src="https://img.shields.io/badge/Claude%20Code-%2Fspectorque-196d83?labelColor=173f4f&amp;logoColor=white&amp;logo=claude" alt="Claude Code: /spectorque"></a>
  <a href="docs/integrations.md#codex-desktop"><img src="https://img.shields.io/badge/Codex-%24spec--view-196d83?labelColor=173f4f&amp;logoColor=white&amp;logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxNiAxNiI%2BPHBhdGggZD0ibTMgNCA0IDQtNCA0bTYgMGg0IiBmaWxsPSJub25lIiBzdHJva2U9IndoaXRlIiBzdHJva2Utd2lkdGg9IjEuNiIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8%2BPC9zdmc%2B" alt="Codex: $spec-view"></a>
  <a href="docs/integrations.md#opencode"><img src="https://img.shields.io/badge/OpenCode-%2Fspectorque-196d83?labelColor=173f4f&amp;logoColor=white&amp;logo=opencode" alt="OpenCode: /spectorque"></a>
  <a href="docs/integrations.md#pi"><img src="https://img.shields.io/badge/Pi-%2Fspectorque-196d83?labelColor=173f4f&amp;logoColor=white&amp;logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxNiAxNiI%2BPHBhdGggZD0ibTMgNCA0IDQtNCA0bTYgMGg0IiBmaWxsPSJub25lIiBzdHJva2U9IndoaXRlIiBzdHJva2Utd2lkdGg9IjEuNiIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8%2BPC9zdmc%2B" alt="Pi: /spectorque"></a>
  <a href="docs/integrations.md#thinkrail"><img src="https://img.shields.io/badge/ThinkRail-%2Fspectorque-196d83?labelColor=173f4f&amp;logoColor=white&amp;logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxNiAxNiI%2BPHBhdGggZD0ibTMgNCA0IDQtNCA0bTYgMGg0IiBmaWxsPSJub25lIiBzdHJva2U9IndoaXRlIiBzdHJva2Utd2lkdGg9IjEuNiIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8%2BPC9zdmc%2B" alt="ThinkRail: /spectorque"></a>
  <a href="docs/integrations.md#vs-code-workbench"><img src="https://img.shields.io/badge/VS%20Code-workbench-196d83?labelColor=173f4f&amp;logoColor=white&amp;logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxNiAxNiI%2BPHBhdGggZD0iTTYgNCAyIDhsNCA0bTQtOCA0IDQtNCA0IiBmaWxsPSJub25lIiBzdHJva2U9IndoaXRlIiBzdHJva2Utd2lkdGg9IjEuNiIgc3Ryb2tlLWxpbmVjYXA9InJvdW5kIiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8%2BPC9zdmc%2B" alt="VS Code workbench"></a>
</p>

<p align="center">
  <a href="https://github.com/jayanez/spec-torque/actions/workflows/check.yml?query=branch%3Adevelop"><img src="https://img.shields.io/github/actions/workflow/status/jayanez/spec-torque/check.yml?branch=develop&amp;label=checks&amp;labelColor=173f4f&amp;logo=githubactions&amp;logoColor=white" alt="Repository checks on develop"></a>
  <a href="#how-the-engine-works"><img src="https://img.shields.io/badge/engine-0.1.40-196d83?labelColor=173f4f&amp;logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyOCAyOCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSJ3aGl0ZSIgc3Ryb2tlLXdpZHRoPSIzIj48cGF0aCBkPSJNMjMgOEExMSAxMSAwIDEgMCAyNCAxOCIvPjxwYXRoIGQ9Ik0xNCAzdjEwbDcgNCIvPjwvc3ZnPg%3D%3D" alt="Engine version 0.1.40"></a>
  <a href="docs/rubric.md"><img src="https://img.shields.io/badge/rubric-epic--heuristic--2-196d83?labelColor=173f4f&amp;logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyOCAyOCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSJ3aGl0ZSIgc3Ryb2tlLXdpZHRoPSIzIj48cGF0aCBkPSJNMjMgOEExMSAxMSAwIDEgMCAyNCAxOCIvPjxwYXRoIGQ9Ik0xNCAzdjEwbDcgNCIvPjwvc3ZnPg%3D%3D" alt="Rubric epic-heuristic-2"></a>
  <a href=".nvmrc"><img src="https://img.shields.io/badge/Node.js-%E2%89%A522.20-196d83?labelColor=173f4f&amp;logoColor=white&amp;logo=nodedotjs" alt="Node.js 22.20 or later"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-196d83?labelColor=173f4f&amp;logoColor=white&amp;logo=apache" alt="Apache-2.0 license"></a>
</p>

**See where your coding agent would have to guess.**

SpecTorque is a local workbench for writing and reviewing software specifications. It takes you from a rough idea or an existing Markdown workspace to a spec, plan and tasks with traceable requirements, reviewable changes and explicit open decisions.

[Website and interactive example](https://jayanez.github.io/spec-torque/) · [Try it](#try-it-in-one-command) · [Install](#install) · [Quickstart](#quickstart) · [What's new](#whats-new-in-060) · [How the engine works](#how-the-engine-works) · [Research basis](#why-wording-matters) · [Tested compatibility](docs/compatibility.md) · [Guía en español](docs/es.md)

**40 EPIC practice checks · 10 quality dimensions · English and Spanish · One deterministic engine**

**0.6.0 stable** · [Explore status, roadmap and change impact in Spec Kit, Spec Kitty, OpenSpec, BMAD, Kiro, ZeeSpec and plain Markdown projects](docs/planning.md) (Kiro and ZeeSpec: checkboxes and declared links only) · [Guía en español](docs/planning.es.md).

## Try it in one command

From the root of a git repository that holds your specs (Node.js 22.20+):

```bash
npx -y spectorque@latest serve --root .
```

It opens the workbench on a loopback address and analyzes that work tree locally: no account, model or telemetry. To give your coding agent the eight read-only tools instead, add the MCP server in one line:

```bash
claude mcp add spectorque -- npx -y spectorque@latest mcp
```

```bash
codex mcp add spectorque -- npx -y spectorque@latest mcp
```

Other MCP clients take the same command (`npx -y spectorque@latest mcp`) as a stdio server ([configuration](docs/integrations.md#mcp-and-skills)). Assistants that accept a remote server, such as Claude and ChatGPT, can instead add the [hosted server](docs/connect.md) at `https://mcp.spectorque.dev/mcp`: seven read-only tools on the text you paste, with no account and nothing stored, but no work tree or git. This standalone MCP command uses its process working directory unless `SPECTORQUE_ROOT` is set. The Codex Desktop viewer uses a separate project-local MCP binding configured with `$spec-setup`. The npm package is published from [`release.yml`](.github/workflows/release.yml) with npm provenance. For the native panels (`/spectorque` in Claude Code, OpenCode and Pi, the Codex viewer, the VS Code workbench), install the plugin for your host below.

[![The hosted MCP server called for real: analyze_specs lists the unbounded wording "fast", "etc" and "as needed" in a booking spec, each with its source line](https://raw.githubusercontent.com/jayanez/spec-torque/42a1cdf5f7c1aaeb19e9d1a97ffd433e678c9dda/docs/assets/demo/connect.gif)](https://raw.githubusercontent.com/jayanez/spec-torque/42a1cdf5f7c1aaeb19e9d1a97ffd433e678c9dda/docs/assets/demo/connect.mp4)

The [hosted server demo (MP4, 86 s, silent)](https://raw.githubusercontent.com/jayanez/spec-torque/42a1cdf5f7c1aaeb19e9d1a97ffd433e678c9dda/docs/assets/demo/connect.mp4) runs its five main use cases (analyze, export, draft, refine, compare) and three out-of-scope requests with real calls to `https://mcp.spectorque.dev/mcp`.

## Install

SpecTorque 0.6.0 is the current **stable** release on every channel. Every route except the hosted server runs the same engine locally and needs **Node.js 22.20+** on `PATH`. No account, model or telemetry is needed for analysis. For reproducible installs, see [Install an exact npm version](docs/releases.md#install-an-exact-npm-version).

| Platform | Install | Then |
|---|---|---|
| **Claude Code** (CLI and Desktop Code tab) | `claude plugin marketplace add jayanez/spec-torque`<br>`claude plugin install spectorque@spectorque` | `/spectorque` |
| **Codex** (CLI and Desktop) | `codex plugin marketplace add jayanez/spec-torque`<br>`codex plugin add spectorque@spectorque` | [Bind a worktree](integrations/codex/README.md#install-and-bind-a-worktree), then `$spec-view` (inline viewer: Desktop only) |
| **OpenCode** | Add `"opencode-spectorque"` to `plugins` in `~/.config/opencode/cli.json` (a terminal-only plugin) | `/spectorque` in a session |
| **Pi** | `pi install npm:pi-spectorque` | `/spectorque` |
| **ThinkRail** (runs Pi) | For `/spectorque`, add `{ "packages": ["npm:pi-spectorque"] }` to the project's `.pi/settings.json` and trust the project; for `/spectorque-review` in every project, install `npm:pi-spectorque` from **Install package…**. See the [ThinkRail guide](docs/integrations.md#thinkrail) | `/spectorque` in a trusted project |
| **VS Code** | Extensions view → search **SpecTorque** → *Install*, or `code --install-extension jayanez.spectorque` | **SpecTorque: Open Specification Workbench** |
| **Cursor, Windsurf, VSCodium** | [Open VSX](https://open-vsx.org/extension/jayanez/spectorque) (`jayanez.spectorque`), or the VSIX from the [GitHub release](https://github.com/jayanez/spec-torque/releases) (*Install from VSIX…*). Installable, not yet qualified | Same command |
| **Any MCP client** | `npx -y spectorque@latest mcp` as a stdio server ([configuration](docs/integrations.md#mcp-and-skills)); listed in the [MCP Registry](https://registry.modelcontextprotocol.io/v0/servers?search=io.github.jayanez/spectorque) as `io.github.jayanez/spectorque` | Eight read-only tools |
| **Claude, ChatGPT and other remote MCP clients** | In Claude, connect it from the [Claude directory listing](https://claude.ai/directory/spectorque); elsewhere, add `https://mcp.spectorque.dev/mcp` as a custom connector or remote MCP server, no authentication ([hosted server](docs/connect.md)). Runs on Cloudflare, not locally | Seven read-only tools on pasted text |
| **Browser workbench / CLI** | `npx -y spectorque@latest serve --root .` | Open the printed loopback URL |

**Where it is published:** [npm](https://www.npmjs.com/package/spectorque) (`spectorque`, `spectorque-claude`, `spectorque-codex`, `opencode-spectorque`, `pi-spectorque`), the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=jayanez.spectorque), [Open VSX](https://open-vsx.org/extension/jayanez/spectorque), the [MCP Registry](https://registry.modelcontextprotocol.io/v0/servers?search=io.github.jayanez/spectorque), the [Claude directory](https://claude.ai/directory/spectorque) (the hosted MCP server), this repository's Claude Code and Codex catalogs, the [Pi package page](https://pi.dev/packages/pi-spectorque), and the [0.6.0 GitHub release](https://github.com/jayanez/spec-torque/releases/tag/v0.6.0). ThinkRail's public gallery listing is still being prepared.

Install details, updates and removal for each host are in the [integration guides](docs/integrations.md). Offline or air-gapped installs use the ZIP, VSIX and tarball assets of each [GitHub release](docs/releases.md). Check [tested compatibility](docs/compatibility.md) for the host versions we observed.

## Quickstart

From source, with **Node.js 22.20+** and npm:

```sh
git clone https://github.com/jayanez/spec-torque.git
cd spec-torque
npm ci --ignore-scripts
npm run build
node dist/cli.js serve --root fixtures/en-draft
```

Open the printed loopback URL. Select the finding for `FR-001`, jump to its source line, and review the suggested clarification. To use your own Markdown workspace, replace `fixtures/en-draft` with its path. The [EN/ES pilot walkthrough](docs/pilot.md) ([Spanish](docs/pilot.es.md)) covers review and export step by step.

From 0.6.0 there is also an [installed Lifecycle CLI journey](docs/lifecycle-sync.md)
([español](docs/lifecycle-sync.es.md)) for acceptance-criteria synchronization in
Azure DevOps and Jira Cloud labs, with explicit approval, independent readback
and restoration.
Start with the [offline booking demo](docs/lifecycle-demo.md) ([español](docs/lifecycle-demo.es.md)).

## What's new in 0.6.0

- **Offline Lifecycle inspection.** Inspect Azure DevOps, Jira Cloud and GitHub Projects snapshots in English or Spanish with the CLI or common workbench. The [booking demo](docs/lifecycle-demo.md) includes offline hybrid comparison and shows how unknown dependencies block proposals.
- **Reviewed criteria synchronization in the CLI.** The [installed journey](docs/lifecycle-sync.md) covers revision-guarded Azure Boards edits and assisted team-managed Jira edits, with exact batch approval, independent readback and separate restoration. The [capability matrix](docs/lifecycle-provider-feasibility.md#observed-candidate-capabilities) records which routes have service evidence.
- **Provider sources in the standalone Workbench.** Choose Azure Boards, Jira Cloud or a personal GitHub Project, connect with a credential kept in memory for up to 30 minutes, and read its items from the browser. Captures can be searched and filtered, and say what was not read and why. See the [walkthrough](docs/workbench-providers.md) ([español](docs/workbench-providers.es.md)).
- **A clearer Workbench.** One searchable **Documents** panel serves every document source, **Sources** has its own page, and status, roadmap and impact are now the **Planning** tab of the review.
- **Engines 0.1.38 to 0.1.40: C1.3 is no longer verified past unrecognized requirement IDs.** A specification requirement line or heading led by an ID outside FR, NFR, REQ, R, RF and RNF (`PERF-1:`) keeps C1.3 `partial`, and its reason names those IDs, so the C1 score and the total can fall where C1.3 read `supported` ([H366](docs/precision-h366.md)). Since 0.1.39 the modal that makes it a requirement can also be on an indented continuation line ([H366a](docs/precision-h366a.md)). Since 0.1.40 a success criterion with a normative modal (`SC-001: … MUST …`) is a requirement that a task must cite, and one without a modal does not count ([H429](docs/precision-h429.md)). Rubric `epic-heuristic-2` is unchanged.

## See the difference

The [booking draft](fixtures/en-draft/specs/booking/spec.md#room-booking) starts with a requirement an agent cannot test as written.

> **FR-001** The system MUST be fast.

1. **Find the gap.** SpecTorque flags **fast** as unbounded wording at `specs/booking/spec.md:5`. An agent still has to decide which operation to time, what limit to meet and under what load.
2. **Ask what changes acceptance.** Which booking operation should we measure, what response time is acceptable, and under what load? The answers determine the performance test and can change implementation choices.
3. **Keep the decision open.** Preview the change before accepting it. The proposed wording preserves the requirement ID and obligation and records what the team still needs to decide.

   > **FR-001** The system MUST be [NEEDS CLARIFICATION: define the response-time limit and measurement conditions].

**Before and after, with the score.** The same booking feature as an early draft and after the team settled its decisions. This draft is not `fixtures/en-draft` above: it is derived from [`fixtures/en-complete`](fixtures/en-complete/specs/booking/spec.md) with those decisions removed, by `npm run docs:capture -- --only difference`. In the draft, FR-001 says "fast" and there are no acceptance criteria, glossary, dependencies or verification steps: 16.4/30, with E3 Verifiability at 0. The refined spec, plan and tasks ([`fixtures/en-complete`](fixtures/en-complete/specs/booking/spec.md)) reach 22.2 of the 23.1 a full scope can reach. Both scopes are fully assessed (10/10 dimensions), so the total is shown; the score is a heuristic signal that points to evidence, not a quality verdict ([rubric](docs/rubric.md)).

![Before: the workbench scores an early draft of the booking feature 16.4 out of 30, with an uneven radar and E3 Verifiability at 0, and selects the unbounded wording "fast" in FR-001](https://raw.githubusercontent.com/jayanez/spec-torque/dea91049c4c7afe3778587feffa762402723f63d/docs/assets/listing/booking-before.jpg)

![After: the refined booking spec, plan and tasks score 22.2 out of 30, with every dimension between 2 and 2.8 on a fuller radar](https://raw.githubusercontent.com/jayanez/spec-torque/dea91049c4c7afe3778587feffa762402723f63d/docs/assets/listing/booking-after.jpg)

![The review difference shows a proposed measurable clarification while the original source remains unchanged](https://raw.githubusercontent.com/jayanez/spec-torque/dea91049c4c7afe3778587feffa762402723f63d/docs/assets/listing/booking-difference.png)

Download the [silent review demonstration (MP4)](https://raw.githubusercontent.com/jayanez/spec-torque/dea91049c4c7afe3778587feffa762402723f63d/docs/assets/listing/booking-review.mp4) for the full local workflow, followed by the status and roadmap reports. It uses the public booking fixture and a synthetic Spec Kit project; the capture is in English.

Once the team answers, it can write a testable requirement. For example, if the team chooses booking confirmation, a 500 ms limit at the 95th percentile and a load of 50 concurrent users, the requirement could read:

> **FR-001** The system MUST return a booking confirmation within 500 ms at the 95th percentile under a load of 50 concurrent users.

These values illustrate a possible team decision. Follow the [pilot walkthrough](docs/pilot.md#analyze-review-and-export) to preview the clarification and see how the workbench records it as pending.

## Why wording matters

**Precision** makes an obligation testable by naming observable behavior and its conditions. **Selectivity** directs questions to decisions that affect implementation or acceptance. The studies below examine specification quality, wording signals and clarification behavior.

- **EPIC defines what to review.** Claudino et al. assessed specifications, plans and tasks from 114 open-source repositories using ISO/IEC/IEEE 29148 as a reference. They derived 40 practices across ten dimensions, then sought feedback from 15 practitioners. The study observed a lower share of bug-fix commits in repositories with higher-rated specifications. Its observational design supports an association. [The EPIC Framework for Spec-Driven Development](https://arxiv.org/abs/2610.07534)
- **Wording can flag requirements that need review.** Femmer et al. found that lightweight checks surfaced relevant requirements problems, with detection accuracy varying substantially across cases. [Requirements Smells](https://doi.org/10.1016/j.jss.2016.02.047)
- **Ambiguity can change program behavior.** Mu et al. used divergent outputs from candidate implementations to identify requirements worth clarifying in function-generation benchmarks. [ClarifyGPT](https://doi.org/10.1145/3660810)
- **Agent studies examine when to ask.** On an underspecified variant of SWE-bench Verified, Edwards and Schuster's uncertainty-aware setup asked fewer questions on simpler tasks and sought more information on complex ones. That finding applies to the systems and tasks evaluated in the study. [Ask or Assume?](https://arxiv.org/abs/2603.26233)

EPIC is the basis for SpecTorque's rubric. SpecTorque implements explainable English and Spanish heuristics, cites the evidence behind each finding, and keeps unsupported evidence and unresolved decisions visible. Scores are advisory. Estimating the tool's effect on implementation defects would require a separate outcome study. [Rubric](docs/rubric.md) · [Research methods and limitations](docs/research.md) · [EN/ES corpus and reproduction](docs/format-corpus.md)

## Explore the workbench

Expand a view to read its description and see the capture. Click the image for the original size.

<details open>
<summary><strong>Analyze</strong></summary>

Inspect findings at their exact source lines and see which dimensions are still unknown.

[![Analyze view with the EPIC radar, dimension scores and findings](https://raw.githubusercontent.com/jayanez/spec-torque/dea91049c4c7afe3778587feffa762402723f63d/docs/assets/workbench/analyze.jpg)](https://raw.githubusercontent.com/jayanez/spec-torque/dea91049c4c7afe3778587feffa762402723f63d/docs/assets/workbench/analyze.jpg)

</details>

<details>
<summary><strong>Sources</strong></summary>

Choose what the workbench reads: the local repository, a project folder, files, a pasted draft, a saved Lifecycle snapshot, a public GitHub repository or an example. In the standalone workbench you can also connect Azure Boards, Jira Cloud or a personal GitHub Project, read-only and with a credential kept in memory for up to 30 minutes. See [provider sources](docs/workbench-providers.md).

[![Sources page with local and online sources and the steps to connect Azure Boards](https://raw.githubusercontent.com/jayanez/spec-torque/dea91049c4c7afe3778587feffa762402723f63d/docs/assets/workbench/sources.jpg)](https://raw.githubusercontent.com/jayanez/spec-torque/dea91049c4c7afe3778587feffa762402723f63d/docs/assets/workbench/sources.jpg)

</details>

<details>
<summary><strong>Provider evidence</strong></summary>

Read each captured item with its original fields and whether each was read. An incomplete capture says so, and **Evidence as text** gives the revision. This view shows evidence; it does not score provider items or write to the provider.

[![Captured work items in a list, with the fields of the selected one and whether each was read](https://raw.githubusercontent.com/jayanez/spec-torque/dea91049c4c7afe3778587feffa762402723f63d/docs/assets/workbench/evidence.jpg)](https://raw.githubusercontent.com/jayanez/spec-torque/dea91049c4c7afe3778587feffa762402723f63d/docs/assets/workbench/evidence.jpg)

</details>

<details>
<summary><strong>Planning</strong></summary>

Open the **Planning** tab in the Analyze view to see what needs review, the order from declared dependencies and what a change reaches, each with the line it cites. See [planning reports](docs/planning.md).

[![Planning on the Roadmap view, with dependency levels and the cited roadmap lines of each item](https://raw.githubusercontent.com/jayanez/spec-torque/dea91049c4c7afe3778587feffa762402723f63d/docs/assets/workbench/planning.jpg)](https://raw.githubusercontent.com/jayanez/spec-torque/dea91049c4c7afe3778587feffa762402723f63d/docs/assets/workbench/planning.jpg)

</details>

<details>
<summary><strong>Build a spec</strong></summary>

Answer guided questions to turn a project brief into a spec, plan and tasks.

[![Guided builder showing the four steps and a sample project](https://raw.githubusercontent.com/jayanez/spec-torque/dea91049c4c7afe3778587feffa762402723f63d/docs/assets/workbench/build.jpg)](https://raw.githubusercontent.com/jayanez/spec-torque/dea91049c4c7afe3778587feffa762402723f63d/docs/assets/workbench/build.jpg)

</details>

<details>
<summary><strong>History</strong></summary>

Revisit earlier assessments, check their revision and rubric version, and export the report you need. The analysis view compares an assessment only with an earlier one of the same documents, so another feature or the changed set of the same work tree is never shown as its previous assessment.

[![Assessment history showing revisions and rubric versions](https://raw.githubusercontent.com/jayanez/spec-torque/dea91049c4c7afe3778587feffa762402723f63d/docs/assets/workbench/history.jpg)](https://raw.githubusercontent.com/jayanez/spec-torque/dea91049c4c7afe3778587feffa762402723f63d/docs/assets/workbench/history.jpg)

</details>

<details>
<summary><strong>Connect agents</strong></summary>

Find the host integration guides and copy the local MCP configuration for your project.

[![Integration cards and local MCP configuration](https://raw.githubusercontent.com/jayanez/spec-torque/dea91049c4c7afe3778587feffa762402723f63d/docs/assets/workbench/connect.jpg)](https://raw.githubusercontent.com/jayanez/spec-torque/dea91049c4c7afe3778587feffa762402723f63d/docs/assets/workbench/connect.jpg)

</details>

## Native panels

Each integration brings the same engine into the host you already use. `npm run docs:capture` regenerates the workbench, Codex viewer, Claude Code, OpenCode, Pi and VS Code captures from the bundled booking draft in real hosts with isolated profiles and no model calls; the Claude Desktop, Codex Desktop and ThinkRail captures are taken in the installed apps, and [docs/assets](docs/assets/README.md) lists the source of every image. Check [tested compatibility](docs/compatibility.md) for the host versions we observed.

<details open>
<summary><strong>Claude Code (CLI)</strong> · <code>/spectorque</code> pane</summary>

Read dimension scores and the current finding beside the conversation, step through findings, propose a replacement, refresh the analysis or open the common workbench. The pane calls no model. [Install for Claude Code](docs/integrations.md#claude-code)

[![SpecTorque pane beside the Claude Code prompt, showing scope, dimension scores and the first of five findings, captured from 0.6.0](https://raw.githubusercontent.com/jayanez/spec-torque/ba9818aa366e2c42749ac929a0e2ce21c6fd9222/docs/assets/panels/claude.png)](https://raw.githubusercontent.com/jayanez/spec-torque/ba9818aa366e2c42749ac929a0e2ce21c6fd9222/docs/assets/panels/claude.png)

</details>

<details>
<summary><strong>Claude Code Desktop</strong> · <code>/spectorque</code> pane</summary>

Install the plugin from the marketplace, start a session in the Code tab, then run `/spectorque` to view dimension scores and findings in the native pane. Starting the session takes a model turn. The pane runs its analysis locally. [Install for Claude Desktop](docs/integrations.md#claude-code)

[![SpecTorque pane in Claude Code Desktop showing dimension scores and the first of five findings, captured from 0.6.0](https://raw.githubusercontent.com/jayanez/spec-torque/39070151b1a18c2dbc0b8e4f51d0055d586c96b0/docs/assets/panels/claude-desktop.png)](https://raw.githubusercontent.com/jayanez/spec-torque/39070151b1a18c2dbc0b8e4f51d0055d586c96b0/docs/assets/panels/claude-desktop.png)

</details>

<details>
<summary><strong>Codex</strong> · inline viewer</summary>

Use `$spec-setup` to bind a trusted worktree, then open a new local chat and invoke `$spec-view`. The viewer opens in the conversation from the project's local MCP server. Choose a scope and finding, preview a change, then hand off to the local workbench to approve or export. Opening the inline viewer in Codex Desktop takes one model turn. Open the workbench directly with the environment action or the optional `$spec-workbench` skill. The capture shows the viewer as Codex renders it, driven by a local MCP Apps host. [Install for Codex](integrations/codex/README.md) · [Codex Desktop capture](https://raw.githubusercontent.com/jayanez/spec-torque/17dfc82d391ace1b5834f3e712807fa56d677c7a/docs/assets/panels/codex-desktop.jpg)

[![SpecTorque inline viewer with the summary, dimensions, finding card and change preview, captured from 0.6.0](https://raw.githubusercontent.com/jayanez/spec-torque/ba9818aa366e2c42749ac929a0e2ce21c6fd9222/docs/assets/panels/codex.png)](https://raw.githubusercontent.com/jayanez/spec-torque/ba9818aa366e2c42749ac929a0e2ce21c6fd9222/docs/assets/panels/codex.png)

</details>

<details>
<summary><strong>OpenCode</strong> · <code>/spectorque</code> panel</summary>

Press **s** for scope, **e** for the exact source line, **r** for reviewed changes and **w** for the local workbench URL. [Install for OpenCode](docs/integrations.md#opencode)

[![SpecTorque panel in the OpenCode terminal UI with dimension scores and findings, captured from 0.6.0](https://raw.githubusercontent.com/jayanez/spec-torque/ba9818aa366e2c42749ac929a0e2ce21c6fd9222/docs/assets/panels/opencode.png)](https://raw.githubusercontent.com/jayanez/spec-torque/ba9818aa366e2c42749ac929a0e2ce21c6fd9222/docs/assets/panels/opencode.png)

</details>

<details>
<summary><strong>Pi</strong> · <code>/spectorque</code> widget and finding picker</summary>

The widget shows the scope and dimension scores; pick a finding to open its exact evidence, then review the before and after wording. Headless runs print the same report without a model turn. [Install for Pi](docs/integrations.md#pi)

[![SpecTorque widget and finding picker in the Pi terminal, captured from 0.6.0](https://raw.githubusercontent.com/jayanez/spec-torque/524d8b521495580de1261773f4418c4442a84361/docs/assets/panels/pi.png)](https://raw.githubusercontent.com/jayanez/spec-torque/524d8b521495580de1261773f4418c4442a84361/docs/assets/panels/pi.png)

</details>

<details>
<summary><strong>ThinkRail</strong> · Pi package in a desktop host</summary>

ThinkRail runs Pi natively and uses the same `pi-spectorque` package. Installed from **Install package…**, its `thinkrail` manifest adds `/spectorque-review`, a local read-only review with file and line evidence. Declared in a trusted project's `.pi/settings.json`, it adds `/spectorque`, a project extension command that runs without a model turn: the widget line and the finding picker appear above the message box. [Install in ThinkRail](docs/integrations.md#thinkrail)

[![SpecTorque finding picker and summary in ThinkRail running Pi, captured from 0.6.0](https://raw.githubusercontent.com/jayanez/spec-torque/ba9818aa366e2c42749ac929a0e2ce21c6fd9222/docs/assets/panels/thinkrail.jpg)](https://raw.githubusercontent.com/jayanez/spec-torque/ba9818aa366e2c42749ac929a0e2ce21c6fd9222/docs/assets/panels/thinkrail.jpg)

</details>

<details>
<summary><strong>VS Code</strong> · embedded workbench</summary>

The shared workbench opens in an editor tab, with findings that jump to source. The capture is the end of the automated extension-host walkthrough, after a reviewed change was applied. [Install for VS Code](docs/integrations.md#vs-code-workbench)

[![SpecTorque workbench in a VS Code editor tab with a finding open at its source line](https://raw.githubusercontent.com/jayanez/spec-torque/b8aec700634260fef92f69a87eab3cf222a2827d/docs/assets/panels/vscode.png)](https://raw.githubusercontent.com/jayanez/spec-torque/b8aec700634260fef92f69a87eab3cf222a2827d/docs/assets/panels/vscode.png)

</details>

See the [integration guides](docs/integrations.md) for each host's behavior and limits.

## How it works

[![Workflow: choose a source, analyze locally, review the wording, approve or reject, reanalyze and export, with an optional read-only path to connect a provider and inspect its capture](https://raw.githubusercontent.com/jayanez/spec-torque/8d6f1bfc709c85925bc824c7c2173db28002c186/docs/assets/workbench/how-it-works.png)](https://raw.githubusercontent.com/jayanez/spec-torque/8d6f1bfc709c85925bc824c7c2173db28002c186/docs/assets/workbench/how-it-works.png)

1. **Choose a source.** Open a local repository, import files or a public GitHub repository, or draft a new spec, plan and tasks from guided questions. Then select all documents, one feature or the changes on your branch.
2. **Analyze locally.** The engine checks 40 practices and links each finding to the line behind it. You can export this assessment without editing anything.
3. **Review and decide.** Compare the exact wording before and after. Rejecting leaves the source intact and ends there. Approving updates the draft, and writing to disk needs a separate opt-in.
4. **Reanalyze and hand off.** Check the new revision and its open decisions, undo the change if you need to, and export the report or the documents.

**Provider evidence (optional).** In the standalone workbench, connect Azure Boards, Jira Cloud or a personal GitHub Project to inspect its items. Captures are read-only evidence: they are not scored and nothing is written to the provider. [Provider sources](docs/workbench-providers.md)

[Diagram source](docs/assets/workbench/how-it-works.archify.json)

## How the engine works

One deterministic TypeScript engine (`src/core`) runs in Node and the browser. The CLI, MCP server, workbench and every host adapter call it; adapters may change presentation, never scoring.

1. **Discover.** Inside a git work tree, candidates come from `git ls-files` (tracked plus unignored drafts); elsewhere a bounded walk. A path-only index lists features without reading content, and only the selected scope (feature, folder or changed on the branch) is read, up to 500 artifacts. [Discovery criteria](docs/architecture.md#discovery-criteria)
2. **Classify.** Layout hints for Spec Kit, Spec Kitty, OpenSpec, Kiro, BMAD, ZeeSpec and generic Markdown assign each file a role: spec, plan, tasks, instruction file, or context such as `quickstart.md` (validation evidence only) and Spec Kit `checklists/` (review context, never requirements).
3. **Recognize requirements.** Normative words are recognized as whole words in English and Spanish (`MUST`, `SHALL`, `DEBE`, `DEBERÁ`…), keeping obligation, recommendation and permission apart. An ID defines a requirement only in a defining position; a hard-wrapped line belongs to the item it continues. [Normative recognition](docs/normative-recognition.md) · [Requirement classification](docs/requirement-classification.md)
4. **Resolve references.** Plan and task references resolve inside the selected feature's ID namespace. Plan-local labels and references qualified by another specification are not reported as undefined.
5. **Check 40 practices.** Explainable line and document rules for the 40 EPIC practices produce findings with the exact path, line and text as evidence. Each practice is supported, partial, missing, not applicable or unknown.
6. **Score ten dimensions.** Rubric `epic-heuristic-2`: a dimension scores the share of its practices with a signal (partial or supported) on 0–2, and, once every practice has a signal, 2 plus the share verified (supported by a deterministic check for every unit), up to 3, with one decimal. Each host draws it as a segmented bar (signal, verified, missing). An unknown practice leaves its dimension unscored, and the /30 total appears only when every dimension is known. Most practices stop at partial, so the highest reachable total for a full scope is **23.1/30**; reports and summaries show it next to the score ([why](docs/rubric.md#scoring-and-the-reachable-maximum)). A reviewer can then confirm, in the workbench, a practice that no check can verify (the cited lines, the reviewer and the document hashes are stored in `.spectorque/confirmations.json`); it counts as verified only while the cited documents are unchanged, and reports and hosts show automatic and confirmed credit apart ([how](docs/rubric.md#human-confirmation-of-practices)). The assessment carries the engine and rubric versions and a SHA-256 revision of its inputs.
7. **Refine with review.** A clarification question is offered only when the cited wording identifies a decision. A proposal changes one line, must preserve requirement IDs, quantities, obligations and negative clauses, is bound to the source hash, and is written only after explicit human approval. MCP never writes files.

Precision changes follow a pre-registered replay against a frozen comparator and a labeled EN/ES corpus before they ship. [Architecture](docs/architecture.md) · [Rubric](docs/rubric.md) · [Precision method](docs/research.md#precision-method)

## From draft to reviewed handoff

| Step | What you can do |
| --- | --- |
| **Choose a source** | Generate spec, plan and tasks from guided questions with stable requirement IDs. Start from a sample, review pasted draft text, import a project folder or Markdown files, load a local workspace or explicitly import a public GitHub repository. The standalone workbench can also read items from Azure Boards, Jira Cloud or a personal GitHub Project as separate evidence. |
| **Scope the review** | Discover features and document roles across Spec Kit, Spec Kitty, OpenSpec, Kiro, BMAD, ZeeSpec and generic Markdown/PRDs using layout hints. Review all active artifacts or one feature. Archived artifacts stay outside active analysis. |
| **Inspect the evidence** | Explore a ten-dimension radar, all 40 practices, findings, requirement references and pending decisions. Jump to the cited path and line. Missing evidence remains visible as unknown. |
| **Decide and revise** | Compare exact before and after wording. Guarded proposals check identifiers, quantities and obligations. Reject or explicitly approve, reanalyze and undo where applicable. Disk writes require a separate opt-in and reject stale source. |
| **Share the result** | Export editable artifacts as a scoped ZIP with original paths, download Markdown or JSON reports, or revisit a prior assessment in session history. Save or export unsaved drafts before ending the session. |

The basic workflow runs locally without an account, a model, a GPU or telemetry. A provider connection is optional: the local server contacts the provider you choose only when you connect, choose a scope or read, and keeps the credential in memory for up to 30 minutes. The optional hosted MCP server is the one surface that runs elsewhere: it receives only what each call carries (the tool arguments and any metadata the client attaches) and stores nothing. Model assistance is optional through a host prompt, local Ollama or an explicitly configured OpenAI request. See [privacy and data flows](docs/privacy.md).

## Browser, CLI and coding agents

The workbench, CLI and eight read-only MCP tools share the same analysis engine; the [hosted MCP server](docs/connect.md) runs seven of those tools on supplied text for remote clients such as Claude and ChatGPT. Integrations and portable skills cover Claude Code, Codex, OpenCode, Pi and ThinkRail, and the VS Code extension installs in Cursor, Windsurf and VSCodium from Open VSX or its VSIX; they are not yet qualified. See the [native panels](#native-panels) and check the tested routes and versions before installing. [Integration guides](docs/integrations.md) · [Compatibility matrix](docs/compatibility.md)

```sh
node dist/cli.js analyze fixtures/en-complete --json
node dist/cli.js create --answers fixtures/builder-en.json
node dist/cli.js mcp
```

**Draft against an existing feature.** `spectorque create --answers answers.json --feature <id> [--apply]` (MCP `create_specs` with `feature`, or the workbench checkbox with a local workspace and a feature selected) drafts into a new sibling folder in that feature's convention: its requirement family (`FR-`, `REQ-`, `RF-`…) numbered past the highest global ID (`FR-191` after `FR-190`) or from 1 where IDs repeat per feature, `SC-` success criteria and `T001` tasks when the repository uses them, and the next `NNN-` folder prefix. References to IDs another feature defines are written `SPEC-<n>/<ID>` so they resolve, and existing files are never overwritten. Template prompts are marked `Template prompt:` apart from your own open questions (`questions`).

**What changed since a revision.** `spectorque changes --base <rev> [--feature id | --path prefix…] [--json]` (MCP `verify_changes`) compares a scope of the work tree with the merge-base of `HEAD` and `<rev>`. It lists the requirement and task definitions that changed (`FR-`, `NFR-`, `REQ-`, `SC-`, `T`), each unchanged line that still cites one of them as a yes/no check, and the findings that appeared or disappeared. It checks textual citations only and judges nothing; the output says so every time. Without a scope it reads the whole work tree when that fits one read. [How it works](docs/architecture.md#change-report)

For CI, opt into policies such as `--require-complete`, `--fail-on-open` (fails on recognized decision markers: lines marked `NEEDS CLARIFICATION` or `PENDIENTE DE ACLARAR`, and the markers and headings a project declares in `.spectorque.json`, `specs.decisions`) or `--min 18`. Choose a minimum at or below the reachable 23.1; a higher one can never pass. An unknown total fails the minimum-score check. Use `npm run check` and `npm run package:integrations` to verify a source checkout.

[Architecture](docs/architecture.md) · [Requirements](docs/requirements.md) · [Roadmap](docs/roadmap.md) · [Contributing](CONTRIBUTING.md) · [Español](docs/es.md)

Original code and documentation are licensed under [Apache-2.0](LICENSE). EPIC-derived paraphrases carry separate CC BY 4.0 attribution in [NOTICE](NOTICE).
