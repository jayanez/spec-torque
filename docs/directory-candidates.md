# SpecTorque directory candidates

The candidate ZIP and validation below cover the OpenAI plugin directory route in [#203](https://github.com/jayanez/spec-torque/issues/203): the canonical skills from [#206](https://github.com/jayanez/spec-torque/issues/206) plus the hosted MCP server.

## OpenAI plugin directory ZIP (skills and hosted MCP server)

Run `npm ci --ignore-scripts` and `npm run package:codex-skills` with Node.js 22.20 or newer. The archive and SHA-256 file appear in `artifacts/`. The builder reads the product version from the root package manifest and includes the three canonical `SKILL.md` files, `.mcp.json` declaring the [hosted MCP server](connect.md) (`https://mcp.spectorque.dev/mcp`, auth type `none`, copied from `integrations/codex-directory/.mcp.json`), the icon, and license notices. The plugin name is `spectorque` (it was `spectorque-skills` until 0.5.3; the refused skills-only upload created no listing) and the display name is SpecTorque. The file name stays `spectorque-codex-skills-<version>.zip` so the release tooling, `SHA256SUMS` and `release:directory-artifacts` keep working unchanged; the portal reads the plugin name from the manifest, not from the file name. The full [Codex integration](../integrations/codex/README.md) provides the viewer and local engine.

The listing copy follows the shared text in the [listing kit](listing-kit.md); this change keeps it local to the two Codex manifests until the shared listing content has merged. The ZIP provides English listing copy and Spanish translation metadata. OpenAI retains imported translations but does not yet show them. Check which text the portal and directory display when the candidate is submitted.

Run `npm run verify:codex-skills` on the built ZIP. It reads the archive itself, not its inputs, and fails unless:

- the entries are exactly the manifest, `.mcp.json`, `LICENSE`, `NOTICE`, the icon and the three skills, so a viewer, runtime or `.app.json` cannot enter;
- `.mcp.json` declares exactly one server, `spectorque` at `https://mcp.spectorque.dev/mcp` with OpenAI auth type `none`, and carries no headers, keys, tokens or other secrets; the manifest points to it with a top-level `"mcpServers": "./.mcp.json"`;
- the manifest declares no `apps` or `hooks` (the public portal excludes packages with them), no onboarding skill and no reviewer credentials;
- the logo and composer icon exist in the ZIP as square PNGs of at least 128 px, and the listing has a category from OpenAI's list (Productivity, Creativity, Developer Tools, Business & Operations, Data & Analytics, Communication, Education & Research, Security, Finance, Healthcare, Travel, Entertainment, Other), capabilities, HTTPS support, privacy and terms-of-service links (`termsOfServiceURL` is required for an MCP plugin; it points to the site's [terms of use](terms.md)), and at most three unique one-line starter prompts of 128 characters without an `@` mention;
- the text fits the limits read on 2026-12-16. From OpenAI's [submission](https://developers.openai.com/plugins/deploy/submission) and [submission errors](https://developers.openai.com/plugins/deploy/submission-errors) pages: a root `description` of at most 1,024 characters (`plugin_description_too_long`) and a skill identity `plugin:skill` of at most 64 (`skill_identity_too_long`). This repository's own, stricter rules: display name and short description at most 30 and on one line, long description at most 4,000 (the listing text, separate from the root description), developer name at most 80, at most 20 capabilities of 120 characters, at most 25 keywords, a kebab-case plugin name of at most 64 characters, a brand color of `#RRGGBB` with a contrast of at least 2:1 against white, and, when set, a `brandColorDark` with at least 2:1 against `#212121`;
- each translation has a one-line subtitle of at most 30 characters and a description of at most 4,000 characters, and an `es-ES` entry exists;
- each skill matches the canonical skill apart from line endings, names itself, states in `compatibility` what needs the full installation, and does not depend on the viewer or on package files outside the ZIP;
- the digest matches: the `.sha256` file next to the ZIP, or `--sha256 <hex>` for a release asset that has no such file (give exactly one; `--version <x.y.z>` checks a manifest of another version than the checkout's).

`npm run release:directory-artifacts -- <version>` runs this check on the `spectorque-codex-skills-<version>.zip` asset of a release, after checking it against `SHA256SUMS`. The upload is the owner's: in the OpenAI portal, upload the ZIP (each upload needs a new version), wait for the scans, submit, and publish after approval.

**In review since 2026-12-20 with 0.5.5.** The owner submitted the ZIP of the `v0.5.5` release with the hosted MCP server, after the package checks, the tool scan and the domain verification ([#355](https://github.com/jayanez/spec-torque/issues/355)). The tool scan ran against the 0.5.5 Worker (7 tools); a deploy that changes `tools/list` has not been rescanned. On 2026-12-18 the portal had refused the skills-only 0.5.1 upload with "Skills-only plugins are not accepted." A plugin's MCP server must be declared in the uploaded ZIP and cannot be added later, so do not upload a ZIP from 0.5.3 or earlier.

The skills work on documents the user supplies. Where a skill mentions the engine's tools, its `compatibility` line says they need the full installation, which is the [native Codex viewer integration](../integrations/codex/README.md). Skill descriptions belong to [#206](https://github.com/jayanez/spec-torque/issues/206) and are not changed here. The [OpenAI submission guide](https://developers.openai.com/plugins/deploy/submission) documents the archive format and submission stages.

Extract the ZIP into a local Codex marketplace to verify discovery and installation without uploading it. Try these tasks in an isolated client session with the public [booking draft](../fixtures/en-draft/specs/booking/spec.md):

| Skill | Prompt or input | Expected evidence |
|---|---|---|
| `spec-author` | Draft a booking spec from the one-sentence brief and ask about acceptance. | Editable text with stable requirement IDs and unanswered questions. |
| `spec-review` | Review the attached booking specification and cite what is missing to verify FR-001. | Qualitative findings with a line or an exact quote. Unknowns stay open. |
| `spec-refine` | Propose a revision to FR-001 in the supplied draft that preserves the obligation and asks for a measurable limit. | Original and proposed wording appear in the response. The fixture stays unchanged. |

## Canonical skills

In an isolated project, use the [skills CLI](https://www.skills.sh/docs/cli):

```sh
DISABLE_TELEMETRY=1 npx skills@1.10.1 add jayanez/spec-torque --agent codex --skill spec-author spec-review spec-refine --copy --yes
```

Compare the installed files to the intended repository revision. While qualifying an unpublished checkout, replace `jayanez/spec-torque` with its local path. Use the [search measurement log](listing-search-measurements.md) to record public index results for each skill after the candidate is in the public default branch.

## Claude plugin bundle

Run `npm run package:claude`, then `npm run verify:claude-package`. The verifier reads the ZIP (or, given a path, the extracted folder) and fails unless every file the manifest, MCP configuration and hooks module name is inside it: the icon, the three canonical skills, the engine entry the MCP server starts, the Mods hooks module and each file it imports, the pane's presentation module and CLI, the workbench and the notices. It also checks that the catalog entry names this plugin, repeats its display name and version, and that every catalog tag is also a plugin keyword. When the `claude` CLI is installed it extracts the bundle and runs `claude plugin validate --profile directory --strict` on it, and says so when it cannot; `--require-claude` turns that skip into a failure. The Claude catalog entry sets `displayName`, `category` and `tags`; the icon, documentation, support and privacy links live in `plugin.json`, because the directory reads them there and `claude plugin validate` reports them as unknown in a catalog entry.

A source tag alone does not include the generated engine, the pane's presentation module or the workbench, because they are not committed. The directory therefore reads a distribution ref in this repository ([#343](https://github.com/jayanez/spec-torque/issues/343)):

- **Branch `claude-plugin`.** It has no history in common with `develop`. Its tree holds the folder `claude-plugin/`, the exact entries of the released `spectorque-claude-<version>.zip`, and a root `README.md` that says the branch is generated and must not be edited. Each release adds one child commit (fast-forward only), authored and committed by `jayanez <7823750+jayanez@users.noreply.github.com>` and dated with the release's publication time, so the same asset always gives the same commit.
- **Root README.** It is part of the tree that identifies a version. Changing the template in `scripts/release/directory-artifacts.mjs` makes a rerun for an already published version fail with "different tree", because its tag keeps the old README, so a test pins the text and a change must be deliberate.
- **Tag `claude-plugin/v<version>`.** An annotated tag on that commit. It is immutable: a rerun with the same bytes changes nothing, and a rerun with different bytes fails.
- **Builder.** `npm run release:directory-artifacts -- <version>` downloads the release assets, checks them against `SHA256SUMS` (it rebuilds nothing), builds the commit and tag with git plumbing, then verifies the committed tree: `git archive`, a byte-for-byte comparison with the ZIP, and `verify-claude-package.mjs` with `--require-claude` (`--no-claude` skips the client validation on a machine without `claude`, and the report says so). `--dry-run` never pushes; `--push` pushes the branch and the tag in one atomic push to the URL in `DIRECTORY_PUSH_URL`; `--write-observations` records the artifact, Ref, Prepared and Verified cells below (it refuses `--dry-run`, and writes Ref only when the remote has the ref). Run it from a checkout of the release tag `v<version>`: the verifiers compare the bundle with that checkout's skills and version, and the script stops early on any other. It decides against the remote, not the local refs: it fetches the branch and tags first, pushes only when the target lacks the tag, refuses a version that is not greater than the branch tip's, and `--dry-run` works in a scratch repository, leaving a `--work` repository untouched, and reads `DIRECTORY_PUSH_URL` too when it is set, so the preview builds on the tip the push would extend. `--work` is an empty directory or a bare repository dedicated to this script and used by one run at a time; any other directory is refused. `DIRECTORY_PUSH_URL` must be an `https://` URL, and credentials in it are hidden in error messages. `--only openai` skips the Anthropic ref altogether (no branch, tag or push) and prepares only the OpenAI ZIP.
- **Pipeline.** The `directories` job of `post-release.yml` runs the builder after every release, once the channels are verified: from a checkout of the tag `v<version>`, with `--push --json --write-observations`, `DIRECTORY_PUSH_URL` built from a release App token that has contents write only, in the environment `release-automation`. It then opens (or reuses, by exact title) the issue `directories: v<version>` with the label `directories`, written by `scripts/release/directories-issue.mjs` from the builder's JSON: one box per owner step (the scan of `claude-plugin` at the commit, Publish update, the one-time setup on the first commit of the branch, the OpenAI upload, scans, submit and publish, and recording the observations), with the commit, tag, digests and size holds filled in. `release:status` counts its unticked boxes. The observation rows travel in the forward-port pull request, in their own commit; a failed job labels the release issue `release-blocked` without stopping the forward-port. The dispatch `gh workflow run post-release.yml -f version=<version> -f directories_only=true` reruns only this job for a published version from 0.5.2 on (for example after a failure), because the job checks out the tag `v<version>` and older tags lack the tooling; `-f directories_skip_claude=true` prepares only the OpenAI ZIP when a version's Claude ZIP fails. That run does not forward-port, so its rows stay in the artifact `post-release-directories`; its evidence goes to the `directories: v<version>` issue, never to the release issue. Version 0.5.1 was handled by hand (below). The Anthropic ref starts at 0.5.2: the 0.5.1 Claude ZIP fails the verifier.
- **Layout limits** (read 2026-12-16 in the directory publishing guide and pre-submission checklist). The builder's checks are stricter than Anthropic's in places. Anthropic's limits are 10,000 files and folders in the repository, 50 MiB archived and 256 MiB unpacked, `.gitattributes` with export-ignore, export-subst or filter attributes, and `node_modules` beside a lockfile. The builder fails on a file of 5 MiB or more, 10,000 or more entries, `.DS_Store`, `Thumbs.db`, `desktop.ini`, `__MACOSX/`, any `.gitattributes` and any `node_modules/` path.
- **First Anthropic version: 0.5.2.** The 0.5.1 Claude ZIP ships `dist/integration.js` and a README without the privacy section, so the current `verify-claude-package.mjs` rejects it and the builder fails on it. The first Anthropic submission is 0.5.2; for 0.5.1 only the OpenAI skills ZIP was verified, by hand on 2026-12-17: `node scripts/verify-codex-skills-package.mjs <zip> --sha256 7f0eec9c966ca89fd9c954cfba20c6f53cf945ae88f84cce970238206c11ce23 --version 0.5.1` from a `develop` checkout, which passed.
- **Size and count holds.** The builder reports, without failing, non-image, non-font files of 256 KiB or more and a count above 512 files, which make the directory hold each version for a reviewer. The directory may also hold for reasons the builder cannot measure: unreadable or minified code, files run by MCP servers or hooks, and other binaries. The 0.5.1 bundle had four size holds (`dist/cli.js`, `dist/integration.js`, `dist/mcp.js` and the workbench script); from 0.5.2 the Claude package no longer ships `dist/integration.js`, which leaves three. The owner accepted the hold; splitting the build into smaller files is a separate measurement.

### First submission to Anthropic (owner)

Steps 1 to 3 are one-time setup. Everything on the portal is the owner's, including every declaration.

1. Create the two rulesets and the webhook described in [publishing](publishing.md#claude-plugin-distribution-ref).
2. After the first push of `claude-plugin` and `claude-plugin/v<version>`, open the Anthropic portal and choose Submit new, then Plugin bundle. Give repository `jayanez/spec-torque`, plugin path `claude-plugin` and branch `claude-plugin`.
3. Configure the GitHub push webhook the portal asks for, so each push to the branch is scanned.
4. Answer Data handling, Compliance and the publish setting. The draft below is a proposal, not an answer.
5. Each later release: when the scan of the new commit finishes, open the portal and choose Publish update. A version the directory holds for a reviewer (see size and count holds above) waits for that review first.

Record every step as it is seen in the observations table, with the date and the digest.

## Directory observations

One row per directory and version. A cell holds the date and the result, `Not observed`, or `—` when the step does not apply. The columns are the states of a listing, in order:

- **Prepared**: the artifact exists and its digest matches `SHA256SUMS`.
- **Verified**: the artifact passed this repository's own checks (`release:directory-artifacts`, `verify:claude-package`, `verify:codex-skills`), or `claude plugin validate`.
- **Submitted**: the owner sent it to the provider portal or opened the request.
- **Validation / review**: the provider's own validation or review result, as the portal or reviewer shows it.
- **Published**: marked only after the listing itself has been seen in the public directory.
- **Evidence**: a link to the run, issue or page that shows it.

`release:directory-artifacts --write-observations` (run by `post-release.yml`) writes the artifact, ref, Prepared and Verified cells of the Anthropic and OpenAI rows (only the OpenAI row with `--only openai`) and leaves the others as they are. The channels sweep reads the Pi, ThinkRail, skills.sh and Anthropic distribution state as information ([releases](releases.md#channels-sweep)) but does not write this table. The owner records Submitted, Validation / review and Published by pull request after seeing each one.

| Directory | Version | Artifact (file, SHA-256) | Ref / commit | Prepared | Verified | Submitted | Validation / review | Published | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| Anthropic plugin directory | 0.5.1 | — | — | Not observed | Not observed | Not observed | Not observed | Not observed | Not submitted: 0.5.1 fails the current verifier; the first Anthropic version is 0.5.2 |
| Anthropic plugin directory | 0.5.2 | `spectorque-claude-0.5.2.zip` `b05ab27423ee1644055a33236e8eac0f0ac270c8e4f8b874181370e468d59976` | `claude-plugin/v0.5.2` @ `2dd936a7f402` | 2026-12-19 created | 2026-12-19 passed | — | — | — | — |
| Anthropic plugin directory | 0.5.3 | `spectorque-claude-0.5.3.zip` `7a7158fd7002f9ae59c51989cf2c44c5d57f7ea69fb06602a7de2b89753764ed` | `claude-plugin/v0.5.3` @ `fc3bb225dff8` | 2026-12-19 created | 2026-12-19 passed | — | — | — | — |
| Anthropic plugin directory | 0.5.4 | `spectorque-claude-0.5.4.zip` `83243f0bba3f474c2e1aa3508bb3321dde3460b82f1484123991ac610e76409e` | `claude-plugin/v0.5.4` @ `6854b3817f4e` | 2026-12-19 created | 2026-12-19 passed | — | — | — | — |
| Anthropic plugin directory | 0.5.5 | `spectorque-claude-0.5.5.zip` `9eca7ce11f01142b52cbd53427924ddc24afff7b8cda2b63db301d1c3717cb82` | `claude-plugin/v0.5.5` @ `0d5fbdf4cfe4` | 2026-12-20 created | 2026-12-20 passed | — | — | — | — |
| Anthropic plugin directory | 0.6.0 | `spectorque-claude-0.6.0.zip` `8eda0ed27ade473b48585d476c6aaf47503a5293c0794b0cc3c799b8f5db5685` | `claude-plugin/v0.6.0` @ `e87848eec3d8` | 2026-12-29 created | 2026-12-29 passed | — | — | — | — |
| Anthropic plugin directory | 0.6.1 | `spectorque-claude-0.6.1.zip` `0f471f4524105d04df53cc204986b97855cb0505a0a1a2663b393efbc59e81ff` | `claude-plugin/v0.6.1` @ `b14f19c27902` | 2026-12-31 created | 2026-12-31 passed | — | — | — | — |
| OpenAI plugin directory | 0.5.1 | `spectorque-codex-skills-0.5.1.zip` `7f0eec9c966ca89fd9c954cfba20c6f53cf945ae88f84cce970238206c11ce23` | — | 2026-12-17 downloaded | 2026-12-17 passed | 2026-12-18 refused at upload | Not reached | Not published | Verified by hand from a `develop` checkout, not from tag v0.5.1. The portal refused the upload: "Skills-only plugins are not accepted". Submitted again with 0.5.5, whose ZIP declares the hosted MCP server |
| OpenAI plugin directory | 0.5.2 | `spectorque-codex-skills-0.5.2.zip` `c7f9c9c4861d86ea9554be32f13a8d74b485624aed58c76f7c61398aefdce97c` | — | 2026-12-19 downloaded | 2026-12-19 passed | — | — | — | — |
| OpenAI plugin directory | 0.5.3 | `spectorque-codex-skills-0.5.3.zip` `e2c2300d9c282de2832e8c98f60a9445c3a4f728ca88e6591c0f10749b13a1f0` | — | 2026-12-19 downloaded | 2026-12-19 passed | — | — | — | — |
| OpenAI plugin directory | 0.5.4 | `spectorque-codex-skills-0.5.4.zip` `9eab598da85aa7c62be80a42412238e547f642ca038abbdb184ec36bc4865c9c` | — | 2026-12-19 downloaded | 2026-12-19 passed | — | — | — | — |
| OpenAI plugin directory | 0.5.5 | `spectorque-codex-skills-0.5.5.zip` `d79bdc1bb2402298ccbd7f83e4ff5ff4f02da8b851989a3aa34a24d57581f5bf` | — | 2026-12-20 downloaded | 2026-12-20 passed | 2026-12-20 | 2026-12-20 in review; package checks, tool scan and domain verification passed | Not observed | [#355](https://github.com/jayanez/spec-torque/issues/355) |
| OpenAI plugin directory | 0.6.0 | `spectorque-codex-skills-0.6.0.zip` `422e203821a0a5879b98b4764f302e474865c24d2945705751ed355392afed50` | — | 2026-12-29 downloaded | 2026-12-29 passed | — | — | — | — |
| OpenAI plugin directory | 0.6.1 | `spectorque-codex-skills-0.6.1.zip` `6df74a24443969ae456166711bb68f5d0b5d04ad091bf8f1c7e3604b9107ce0d` | — | 2026-12-31 downloaded | 2026-12-31 passed | — | — | — | — |
| Anthropic connectors directory | 0.5.3 | Hosted server `https://mcp.spectorque.dev/mcp`, no file | — | — | — | 2026-12-19 | 2026-12-19 in review | 2026-12-20 Community | [listing](https://claude.ai/directory/spectorque), [#360](https://github.com/jayanez/spec-torque/issues/360): custom connector tested in Claude before submitting |
| OpenCode ecosystem | 0.5.1 | — | — | — | — | Not observed | Not observed | Not observed | — |
| Awesome OpenCode | 0.5.1 | — | — | — | — | Not observed | 2026-12-16: 2 of 25 stars required | Not observed | — |
| opencode.cafe | 0.5.1 | — | — | — | — | Not observed | Not observed | Not observed | — |
| mcp.so | 0.5.1 | — | — | — | — | Not observed | Not observed | Not observed | — |
| skills.sh | 0.5.1 | — | — | — | — | — | — | 2026-12-16: 0 results with source `jayanez/spec-torque` | [search](https://www.skills.sh/api/search?q=jayanez%2Fspec-torque) |

Earlier observations of local builds and installs are in [Local candidate evidence](#local-candidate-evidence). External submission, review and publication are owner actions. Record each only after seeing it, with its date and the artifact digest.

## Data handling (draft for the owner, not submitted)

Anthropic's portal asks the submitter to answer data-handling questions. The text below is a proposal drawn from [privacy](privacy.md) and the code that ships in 0.5.2. **The owner decides and answers; nothing here has been entered in any portal.**

- **Personal data the plugin reads or stores.** None beyond the user's own specification files in their work tree, which the plugin reads locally on request. The panel's confirmations and edits stay on the user's machine; no telemetry or analytics code exists.
- **Data sent to services other than the declared connectors.** Only on an explicit user request: the public GitHub import sends unauthenticated requests to `api.github.com`, and the optional rewriting sends the selected line and bounded context to `api.openai.com` with the key the user supplies in that session, or to a local Ollama on `127.0.0.1:11434`. Nothing is sent otherwise.
- **Retention.** SpecTorque keeps nothing. API keys stay in browser memory for the session and are never saved or logged intentionally.
- **Minors.** The plugin is not aimed at people under 18 in particular; it is a developer tool. The owner chooses how to answer.

The plugin README states these points in its section "What this plugin runs, sends and stores" from 0.5.2 (#345); the 0.5.1 bundle's README does not.

## Local candidate evidence

On 5 December 2026, Codex CLI 0.170.0 installed the skills-only ZIP from an extracted local marketplace into an isolated profile. In a separate temporary project, skills CLI 1.10.1 installed the same three skills from the candidate checkout with `DISABLE_TELEMETRY=1`. All installed skill files matched the canonical bytes in both routes. The ZIP passed archive integrity and SHA-256 checks.

Claude Code 2.1.311 validated the extracted Claude bundle outside the checkout. The bundle carried byte-identical copies of the three skills. The builders used Node 22.20.0 and product version 0.3.2 from the development branch. Visual checks in the desktop clients, portal validation and public indexing are pending.

In three read-only Codex CLI 0.170.0 sessions, the installed skills handled the public booking fixture or its one-sentence brief. The first run exposed two grounding gaps. Authoring promoted unconfirmed overlap and input validation behavior into requirements, and refinement chose booking confirmation as the measured operation. The revised skills kept these decisions open on rerun. `spec-author` drafted an FR with an open acceptance question. `spec-review` cited the exact line and identified the review as qualitative. `spec-refine` preserved `FR-001` and `MUST`, and used placeholders for the operation, limit and measurement conditions. The source matched its original bytes. Revised ZIP SHA-256: `0be0cf7b44871c0f92a29108568d4910a86970a06b8db1a821743143cf3e1b9c`. These are observations from the tested prompts. A later `spec-refine` replay using ZIP SHA-256 `c95e5f0ca9cd24867a8cd98ca1468644d746cb8ee3fef00c754f6c51ef37d076` confirmed that the assistant reported its own source comparison without claiming engine validation or human review. The file stayed unchanged.

### SDD metadata validation

On 5 December 2026, Codex CLI 0.170.0 installed both 0.3.2 development ZIPs from an isolated local marketplace. The real app server returned the SpecTorque display name, short and long descriptions, readable logo and composer icon paths, and both `spec-driven-development` and `sdd` for each entry. The skills-only ZIP carried the three canonical skills, the 256 × 256 icon and Spanish listing metadata. Skills-only ZIP SHA-256: `19b26a5b245ea33da845d0612a7268ba613d1100299192be3e29c4fcf860e15c`. Full Codex ZIP SHA-256: `6309a013aab35f5219f14ede4ffa685826f38e3ff846af3940d52692fbe02082`.

Claude Code 2.1.311 passed strict validation with the directory profile on the extracted bundle. The real terminal client passed 21 cases with an isolated profile, including the native panel in English and Spanish, marketplace installation and removal, discovery of the three skills and seven MCP tools, and reviewed changes. The driver called all seven tools over stdio without writes. The run submitted no model prompts. Its loopback trap rejected the four observed client requests. Claude ZIP SHA-256: `8aafb99796268cd8944843e307452ddc2ef92645efc5f3ba27a45d51afb5d376`.

Use this evidence for local installation and listing data. Desktop screenshots and provider validation with the actual 0.4.0 artifacts are pending. Claude's directory portal also checks the bundled Mods hook module.

## Public search check for the skills

On 5 December 2026, requests used the provider APIs signed out with default sorting. The target is a listing attributable to `jayanez/spec-torque`. This check precedes publication of the candidate.

| Query | skills.sh | FindSkills |
|---|---|---|
| `spectorque` | [0 returned](https://www.skills.sh/api/search?q=spectorque) | [0 returned](https://findskills.org/api/v1/search?q=spectorque&limit=10) |
| `jayanez/spec-torque` | [0 returned](https://www.skills.sh/api/search?q=jayanez%2Fspec-torque) | [10 read, source unverified](https://findskills.org/api/v1/search?q=jayanez%2Fspec-torque&limit=10) |
| `spec-author` | [No match in first 10](https://www.skills.sh/api/search?q=spec-author) | [10 read, source unverified](https://findskills.org/api/v1/search?q=spec-author&limit=10) |
| `spec-review` | [No match in first 10](https://www.skills.sh/api/search?q=spec-review) | [10 read, source unverified](https://findskills.org/api/v1/search?q=spec-review&limit=10) |
| `spec-refine` | [No match in first 10](https://www.skills.sh/api/search?q=spec-refine) | [HTTP 401, unknown](https://findskills.org/api/v1/search?q=spec-refine&limit=10) |

Anonymous FindSkills results omit author and URL fields. Treat rows with unverified sources as unknown for repository attribution. No public SpecTorque skill URL was verified on either directory.
