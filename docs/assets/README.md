# Documentation images

Every image in the README and guides, with its source. Regenerate the scripted ones after a UI change:

```sh
npm run package:integrations
npm run pack:hosts
npm run docs:capture -- --only workbench,sources,difference,planning,codex,claude,opencode,pi,vscode
```

The terminal and VS Code captures need the tools folder `.spec-torque/capture-tools` (`npm install --prefix .spec-torque/capture-tools node-pty @xterm/xterm @earendil-works/pi-coding-agent`, then make `node-pty`'s `spawn-helper` executable on macOS), `claude` and `opencode` on `PATH`, and `VSCODE_EXECUTABLE`. Hosts run with isolated profiles; model requests go to a local endpoint that refuses them, so no capture calls a model. Terminal output is replayed into xterm.js for the image.

| Image | Source | Fixture | Version shown |
|---|---|---|---|
| `workbench/analyze.jpg`, `build.jpg`, `history.jpg`, `connect.jpg` | `docs:capture` (`workbench`), Chromium 1360×930 at 1.5× | `fixtures/en-complete` | 0.5.0, engine 0.1.37 |
| `workbench/sources.jpg`, `evidence.jpg` | `docs:capture` (`sources`), Chromium 1360×930 at 1.5×; the script refuses any provider request | `fixtures/en-complete`; the evidence view opens the synthetic `fixtures/lifecycle/azure-devops-en.json` | 0.6.0 candidate, engine 0.1.40 |
| `workbench/planning.jpg` | `docs:capture` (`planning`), Chromium 1360×930 at 1.5×, **Status and planning** open on **Roadmap** | Synthetic Spec Kit project in `site/planning-project.ts` | 0.5.0, engine 0.1.37 |
| `panels/codex.png` | `docs:capture` (`codex`): the Codex viewer in a local MCP Apps host | `fixtures/en-draft` | 0.5.0 |
| `panels/claude.png` | `docs:capture` (`claude`): Claude Code CLI with `--plugin-dir integrations/claude` | `fixtures/en-draft` | 0.5.0 in Claude Code 2.1.311 |
| `panels/opencode.png` | `docs:capture` (`opencode`): the packed `opencode-spectorque` tarball in an active session | `fixtures/en-draft` | 0.5.0 in OpenCode 2.1.4 |
| `panels/pi.png` | `docs:capture` (`pi`): the packed `pi-spectorque` tarball, Pi offline | `fixtures/en-draft` | 0.5.0 in Pi 1.10.0 |
| `panels/vscode.png` | `docs:capture` (`vscode`): the `test:vscode` extension host with its first finding open, side bars and notifications closed, at 2× | `fixtures/en-draft` | 0.5.0 in VS Code 1.150.0 |
| `listing/booking-before.jpg`, `booking-after.jpg` | `docs:capture` (`difference`), Chromium 1360×930 at 1.5×: the same feature as an early draft (16.4/30, the “fast” finding selected) and refined (22.2/30), both with all ten dimensions assessed | Before: `fixtures/en-complete` with the draft edits in `DRAFT_EDITS` of `scripts/capture-docs.mjs` (FR-001 “fast”; no glossary, acceptance criteria, dependencies, risk, verification or definition of done). After: `fixtures/en-complete` | 0.5.2, engine 0.1.37 |
| `listing/booking-evidence.png`, `booking-difference.png` | Local workbench captured in Chromium at 1440 × 900 with requests outside the loopback workbench blocked, following the [listing kit](../listing-kit.md#media) workflow up to **Review difference** | `fixtures/en-draft` | 0.5.0, engine 0.1.37 |
| `listing/booking-review.mp4` | Local workbench recorded in Chromium at 1440 × 900 by `npm run docs:capture -- --only workbench-video`. Workflow and transcript in the [listing kit](../listing-kit.md#media). | `fixtures/en-draft`, then the synthetic Spec Kit planning project | 0.5.1, engine 0.1.37 |
| `listing/pi-booking-review.mp4` | Four screens rendered from a real offline Pi terminal session with the packed npm candidate by `npm run docs:capture -- --only pi-video`: findings, the proposed line, Before and After, and the review after **Keep unchanged** (the script checks the source is unchanged). The footer with the temporary path is cropped. | `fixtures/en-draft` | 0.5.1 in Pi 1.10.0 |
| `demo/connect.mp4`, `connect.webm`, `connect-poster.jpg`, `connect.gif` | `npm run docs:capture -- --only demo`: real calls to `https://mcp.spectorque.dev/mcp` for the OpenAI review test cases in `integrations/codex-directory/.codex-plugin/plugin.json` (five positive, three negative), laid out by `scripts/capture-demo-page.mjs` and recorded in Chromium at 1280 × 720, 86.5 s, no audio. The poster is case 1 at 19 s; the GIF is 8 s of case 1 at 640 px. The responses used are saved in `demo/connect-calls.json`. | Booking spec text from the test cases | Hosted server 0.5.3, engine 0.1.37 |
| `panels/claude-desktop.png` | Manual capture, Claude Desktop Code tab | `fixtures/en-draft` | 0.2.0 qualification |
| `panels/codex-desktop.jpg` | Manual capture, Codex Desktop conversation | Disposable public fixture | 0.2.0 qualification |
| `panels/thinkrail.jpg` | Desktop capture on 2026-12-15: the packed `pi-spectorque` tarball listed in a disposable trusted project's `.pi/settings.json`, `/spectorque` run as an extension command with no model turn, window captured with `screencapture -l` and resized to 2400 px wide | `fixtures/en-draft` | 0.5.0 in ThinkRail |
| `workbench/how-it-works.png` | Rendered from `workbench/how-it-works.archify.json` with Archify 3.3.5 (`finalize workflow`, then `export-svg.mjs … light`), captured in Chromium at 2× and cropped to the lanes and legend | — | 0.6.0 |
| `workbench/workflow.png` | Rendered from `workbench/workflow.archify.json`. Kept because the npm page of 0.5.5 loads it from the default branch; remove it once 0.6.0 is `latest` | — | 0.5.x |
| `brand/icon.svg`, `icon-128.png`, `icon-256.png` | `node scripts/render-icon.mjs` renders the SVG; the PNG ships in every host package | — | — |

Desktop captures are not scripted: they need the plugin installed in a real desktop profile. Claude Desktop must be captured by hand (an agent running inside Claude cannot drive its own app), and opening the Codex Desktop viewer submits a model turn that [pilot operations](../pilot-operations.md#stable-candidate-gate) reserves for an authorized operator run. Replace them only with a capture of the version they claim.
