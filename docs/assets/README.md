# Documentation images

Every image in the README and guides, with its source. The website's gallery states each image's version in `galleryShots` (`site/copy.ts`); it must match the table. Regenerate the scripted ones after a UI change:

```sh
npm run package:integrations
npm run pack:hosts
npm run docs:capture -- --only workbench,sources,difference,planning,codex,claude,opencode,pi,vscode
```

The terminal and VS Code captures need the tools folder `.spec-torque/capture-tools` (`npm install --prefix .spec-torque/capture-tools node-pty @xterm/xterm @earendil-works/pi-coding-agent`, then make `node-pty`'s `spawn-helper` executable on macOS), `claude` and `opencode` on `PATH`, and `VSCODE_EXECUTABLE`. Hosts run with isolated profiles; model requests go to a local endpoint that refuses them, so no capture calls a model. Terminal output is replayed into xterm.js for the image.

| Image | Source | Fixture | Version shown |
|---|---|---|---|
| `workbench/analyze.jpg` | `docs:capture` (`workbench`), Chromium 1360×930 at 1.5× | `fixtures/en-complete` | 0.6.1, engine 0.1.40 |
| `workbench/build.jpg`, `history.jpg` | `docs:capture` (`workbench`), Chromium 1360×930 at 1.5× | `fixtures/en-complete` | 0.6.0, engine 0.1.40 |
| `workbench/connect.jpg` | `docs:capture` (`workbench`), Chromium 1360×930 at 1.5× | `fixtures/en-complete` | 0.6.1, engine 0.1.40 |
| `workbench/sources.jpg` | `docs:capture` (`sources`), Chromium 1360×930 at 1.5×; the script refuses any provider request | `fixtures/en-complete` | 0.6.1, engine 0.1.40 |
| `workbench/evidence.jpg` | `docs:capture` (`sources`), Chromium 1360×930 at 1.5×; the script refuses any provider request | `fixtures/en-complete`; the evidence view opens the synthetic `fixtures/lifecycle/azure-devops-en.json` | 0.6.0, engine 0.1.40 |
| `workbench/planning.jpg` | `docs:capture` (`planning`), Chromium 1360×930 at 1.5×, **Planning** open on **Roadmap** | Synthetic Spec Kit project in `site/planning-project.ts` | 0.6.1, engine 0.1.40 |
| `panels/codex.png` | `docs:capture` (`codex`): the Codex viewer in a local MCP Apps host | `fixtures/en-draft` | 0.6.0, engine 0.1.40 |
| `panels/claude.png` | `docs:capture` (`claude`): Claude Code CLI with `--plugin-dir integrations/claude` | `fixtures/en-draft` | 0.6.0 in Claude Code 2.1.358 |
| `panels/opencode.png` | `docs:capture` (`opencode`): the packed `opencode-spectorque` tarball in an active session | `fixtures/en-draft` | 0.6.0 in OpenCode 2.1.4 |
| `panels/pi.png` | `docs:capture` (`pi`): the packed `pi-spectorque` tarball, Pi offline | `fixtures/en-draft` | 0.6.0 in Pi 1.12.0 |
| `panels/vscode.png` | `docs:capture` (`vscode`): the `test:vscode` extension host with its first finding open, side bars and notifications closed, at 2× | `fixtures/en-draft` | 0.6.1 in VS Code 1.151.1 |
| `listing/booking-before.jpg`, `booking-after.jpg` | `docs:capture` (`difference`), Chromium 1360×930 at 1.5×: the same feature as an early draft (16.4/30, the “fast” finding selected) and refined (22.2/30), both with all ten dimensions assessed | Before: `fixtures/en-complete` with the draft edits in `DRAFT_EDITS` of `scripts/capture-docs.mjs` (FR-001 “fast”; no glossary, acceptance criteria, dependencies, risk, verification or definition of done). After: `fixtures/en-complete` | 0.6.0, engine 0.1.40 |
| `listing/booking-evidence.png`, `booking-difference.png` | Two moments of the recording below, saved by `npm run docs:capture -- --only workbench-video` in Chromium at 1440 × 900: the finding selected, and **Review difference** open | `fixtures/en-draft` | 0.6.1, engine 0.1.40 |
| `listing/booking-review.mp4` | Local workbench recorded in Chromium at 1440 × 900 by `npm run docs:capture -- --only workbench-video`. Workflow and transcript in the [listing kit](../listing-kit.md#media). | `fixtures/en-draft`, then the synthetic Spec Kit planning project | 0.6.1, engine 0.1.40 |
| `listing/pi-booking-review.mp4` | Four screens rendered from a real offline Pi terminal session with the packed npm candidate by `npm run docs:capture -- --only pi-video`: findings, the proposed line, Before and After, and the review after **Keep unchanged** (the script checks the source is unchanged). The footer with the temporary path is cropped. | `fixtures/en-draft` | 0.6.0 in Pi 1.12.0 |
| `demo/connect.mp4`, `connect.webm`, `connect-poster.jpg`, `connect.gif` | `npm run docs:capture -- --only demo`: real calls to `https://mcp.spectorque.dev/mcp` for the OpenAI review test cases in `integrations/codex-directory/.codex-plugin/plugin.json` (five positive, three negative), laid out by `scripts/capture-demo-page.mjs` and recorded in Chromium at 1280 × 720, 86.5 s, no audio. The poster is case 1 at 19 s; the GIF is 8 s of case 1 at 640 px. The responses used are saved in `demo/connect-calls.json`. | Booking spec text from the test cases | Hosted server 0.6.0, engine 0.1.40, recorded 2026-12-29; record it again after each [deployment](../release-runbook.md#hosted-mcp-server-deployment) |
| `panels/claude-desktop.png` | Desktop capture on 2026-12-28, run by the owner with Codex: the 0.6.0 plugin installed from a local marketplace, a local Code tab session without a worktree, `/spectorque` sent once (one model turn), cropped to the scores and the first finding of the pane | `fixtures/en-draft` | 0.6.0, engine 0.1.40 in Claude Desktop 19.39161.7 |
| `panels/codex-desktop.jpg` | Desktop capture on 2026-12-28, authorized by the owner: the packed `spectorque-codex` server bound in a disposable trusted project's `.codex/config.toml`, `open_spectorque` called in one model turn, window captured with `screencapture -l` and cropped to the viewer | `fixtures/en-draft` | 0.6.0, engine 0.1.40 in ChatGPT 26.1218.102019 |
| `panels/thinkrail.jpg` | Desktop capture on 2026-12-28: the packed `pi-spectorque` tarball listed in a disposable trusted project's `.pi/settings.json`, `/spectorque` run as an extension command with no model turn, window captured with `screencapture -l` and resized to 2400 px wide | `fixtures/en-draft` | 0.6.0 in ThinkRail 0.5.0 |
| `workbench/how-it-works.png` | Rendered from `workbench/how-it-works.archify.json` with Archify 3.3.5 (`finalize workflow`, then `export-svg.mjs … light`), captured in Chromium at 2× and cropped to the lanes and legend | — | 0.6.0 |
| `brand/icon.svg`, `icon-128.png`, `icon-256.png` | `node scripts/render-icon.mjs` renders the SVG; the PNG ships in every host package | — | — |

Desktop captures are not scripted: they need the plugin installed in a real desktop profile. An agent running inside Claude cannot drive its own app, so the owner captures Claude Desktop, and opening the Codex Desktop viewer submits a model turn that [pilot operations](../pilot-operations.md#stable-candidate-gate) reserves for an authorized operator run. Replace them only with a capture of the version they claim.
