# Releases and installation

SpecTorque 0.6.1 is the current **stable** release. npm dist-tag `latest` points to 0.6.1; the GitHub release, the VS Code Marketplace listing and the Open VSX listing are not marked as prereleases. Earlier versions remain available: [0.6.0](https://github.com/jayanez/spec-torque/releases/tag/v0.6.0), [0.5.5](https://github.com/jayanez/spec-torque/releases/tag/v0.5.5), [0.5.4](https://github.com/jayanez/spec-torque/releases/tag/v0.5.4), [0.5.3](https://github.com/jayanez/spec-torque/releases/tag/v0.5.3), [0.5.2](https://github.com/jayanez/spec-torque/releases/tag/v0.5.2), [0.5.1](https://github.com/jayanez/spec-torque/releases/tag/v0.5.1), [0.5.0](https://github.com/jayanez/spec-torque/releases/tag/v0.5.0), [0.4.0](https://github.com/jayanez/spec-torque/releases/tag/v0.4.0), [0.3.2](https://github.com/jayanez/spec-torque/releases/tag/v0.3.2), [0.3.1](https://github.com/jayanez/spec-torque/releases/tag/v0.3.1), [0.3.0 marketplace prerelease](https://github.com/jayanez/spec-torque/releases/tag/v0.3.0), [0.2.0 pilot prerelease](https://github.com/jayanez/spec-torque/releases/tag/v0.2.0) and [0.1.0 executable preview](https://github.com/jayanez/spec-torque/releases/tag/v0.1.0). Check the release's qualification record for supported host versions, operating systems and architectures.

## Install from the marketplaces

| Host | Package | Install |
|---|---|---|
| CLI, browser workbench, any MCP client | `spectorque` | `npx -y spectorque@latest serve --root .` or `npx -y spectorque@latest mcp` |
| Claude Code (CLI and Desktop) | `spectorque-claude` through `.claude-plugin/marketplace.json` | `claude plugin marketplace add jayanez/spec-torque`, then `claude plugin install spectorque@spectorque` |
| Codex (CLI and Desktop) | `spectorque-codex` through `.agents/plugins/marketplace.json` | `codex plugin marketplace add jayanez/spec-torque`, then `codex plugin add spectorque@spectorque` and [bind a worktree](../integrations/codex/README.md#install-and-bind-a-worktree), then `$spec-view` |
| OpenCode | `opencode-spectorque` | Add `"opencode-spectorque"` to `plugins` in `~/.config/opencode/cli.json` |
| Pi | `pi-spectorque` | `pi install npm:pi-spectorque` |
| ThinkRail | `pi-spectorque` | Declare `npm:pi-spectorque` in the project's `.pi/settings.json` for `/spectorque`, or install it by name for `/spectorque-review`. See the [ThinkRail guide](integrations.md#thinkrail). |
| VS Code | `jayanez.spectorque` | Marketplace, *Install*; or `code --install-extension jayanez.spectorque` |
| Cursor, Windsurf, VSCodium | `jayanez.spectorque` on Open VSX, or `spectorque-<version>.vsix` from the GitHub release | The editor's extension view, or *Install from VSIX…* (installable, not yet qualified) |

The Claude Code and Codex catalogs pin their npm package versions. Update those catalogs to upgrade the plugins.

### Install an exact npm version

For CI, pilot retests, or bug reports, replace `@latest` in the CLI commands with `@<version>`, or append `@<version>` to the OpenCode or Pi package name. `npx -y spectorque@0.6.1 mcp` selects 0.6.1 even after `latest` moves. To reproduce a pilot run, use the recorded version and verify the corresponding artifact digest.

## Install from release assets

Each GitHub release carries the same builds for offline or audited installs:

| Asset | Installation |
|---|---|
| `spectorque-<version>.tgz` | Install into an empty npm prefix with `npm install --no-audit --ignore-scripts --prefix "$INSTALL" "$TGZ"`. Run `node "$INSTALL/node_modules/spectorque/dist/cli.js" serve --root "$WORKSPACE" --port 0`. |
| `spectorque-claude-<version>.zip` | In the test project run `claude --plugin-dir /absolute/path/to/archive.zip`, then `/spectorque`. Closing that session unloads the session-only plugin. |
| `spectorque-opencode-<version>.zip` | Extract into an isolated profile and add its absolute directory to `plugins` in the profile's `opencode/cli.json`. Open a local session and run `/spectorque`. Remove the entry and restart to uninstall. |
| `spectorque-pi-<version>.zip` | Extract and run `pi install /absolute/extracted/package --local` in the test project. Open Pi offline, trust the scratch project and run `/spectorque`. Remove with `pi remove /absolute/extracted/package --local --approve`. |
| `spectorque-codex-<version>.zip` | Use the [local marketplace and project setup](../integrations/codex/README.md). Pilot participants use the standalone local workbench. |
| `spectorque-speckit-<version>.zip` | Extract into an empty directory and run `specify extension add --dev /absolute/extracted/directory` in a Spec Kit 1.2+ project, with the matching `spectorque` CLI on `PATH`. Remove with `specify extension remove spectorque`. See [Spec Kit](../integrations/speckit/README.md). |
| `spectorque-<version>.vsix` | `code --install-extension spectorque-<version>.vsix`. |
| `*-<version>.tgz` host packages | The npm packages above, for registries mirrored inside a network. |
| `spectorque-demo-<version>.zip` | The EN/ES walkthrough and versioned evidence. Follow [English](pilot.md) or [Español](pilot.es.md). |
| `SHA256SUMS` | Verify with `shasum -a 256 -c SHA256SUMS` or compare using `Get-FileHash -Algorithm SHA256` on Windows. |

The basic workbench runs with Node.js 22.20+ and npm dependencies. Acquire the files and dependencies first. Analysis, reviewed changes and exports then use local files and loopback. Native packages include the bundled runtime and third-party notices and depend on their installed host. See [privacy](privacy.md) and [observed compatibility](compatibility.md).

## Versioning and releases

**One product version.** The root `package.json` version is the product version. The CLI, every host package (`spectorque-claude`, `spectorque-codex`, `opencode-spectorque`, `pi-spectorque`), the Claude and Codex plugin manifests, the VSIX and the MCP Registry entry `server.json` carry the same number. `npm run version:sync` copies it from the root (see `scripts/versions.mjs` for the list), and `tests/manifests.test.ts` fails on any drift.

**Released version.** Both marketplace catalogs and `CITATION.cff` name the latest *released* version instead: the newest dated section of the [changelog](../CHANGELOG.md) (`## 0.5.0 — 2026-12-15`). `claude plugin marketplace add` and `codex plugin marketplace add` read the catalogs from the default branch, so a pin ahead of publication would name an npm version that does not exist. `npm run version:sync` copies that version, and the release date into `date-released`, and `tests/manifests.test.ts` fails on any drift. The catalog descriptions describe the pinned release, so update them in the same release commit.

**Product numbering (SemVer).** Before 1.0, a minor version marks a new public surface or distribution route (0.3.0 added the marketplaces). A patch version covers fixes, presentation changes and engine rule refinements. Versions bumped on `develop` without a tag are internal; the changelog groups them under the next released version (0.2.1–0.2.9 shipped in 0.3.0). The Marketplace accepts only `major.minor.patch`, so prereleases do not use a `-pre` suffix; the channel marks them instead.

**Engine and rubric versions are independent.** `ENGINE_VERSION` in `src/core/analyze.ts` gets a patch bump for every rule change that can alter findings, scores or change reports (`src/core/changes.ts`), with its decision recorded in [precision decisions](precision-decisions.md). `RUBRIC_VERSION` (`epic-heuristic-1`) changes only when the practice catalog or scoring policy changes. Both appear in the workbench header, in every host panel and in each exported assessment, so a report always names the rules that produced it. The README engine badge is checked against `ENGINE_VERSION`. The constitution version and the Codex desktop probe version are also separate.

**Channels.** npm can publish a candidate under `next` and promote that same package version to `latest` without republishing. Follow the [pilot gates](pilot-operations.md#stable-candidate-gate) and the [npm promotion workflow](../.github/workflows/promote-npm.yml). Moving an npm tag does not change the GitHub or editor marketplace listings; the VS Code Marketplace needs a new version number for a stable listing of the same code.

**Releasing.** The [release runbook](release-runbook.md) is the procedure: phases, commands, owner touchpoints and recovery. In short, a reviewed pull request into `develop` first sets the root version, runs `npm run version:sync`, opens the changelog section `## <version> — Unreleased` (with the engine and rubric versions) and renames the README "What's new" section to the new version. Then `npm run release:prepare -- <version>` opens `release/v<version>`, dates that section with the candidate freeze date and opens the tracking issue. The owner merges the release pull request into `main`, and `release-tag.yml` tags the merge commit. A pushed `v*` tag makes [`release.yml`](../.github/workflows/release.yml) publish the stable channel after one approval of the `release` environment. A manual run of `release.yml` is a dry run by default and needs no approval. A pilot candidate on `next` is a manual run with `channel` `next` on its release branch, without a tag. Account setup is in [publishing](publishing.md).

For Codex upgrades, regenerate the project MCP block and workbench environment action so they use the new installed path. [Codex update and removal](../integrations/codex/README.md#update-and-remove)

**Current and historical documents.** Install instructions in the README, this page, [integrations](integrations.md), the [Spanish guide](es.md) and the host READMEs describe the current version and are updated every release; `tests/docs.test.ts` rejects a stale product version there. Qualification records ([compatibility](compatibility.md), [host qualification](host-common-qualification.md), [Codex Desktop probe](codex-desktop-probe.md), the precision pages and past changelog entries) are evidence for the exact version they name. They are never rewritten; a new observation adds a row.

## Channels sweep

The [channels sweep](../.github/workflows/channels-sweep.yml) is a read-only check of every place a release is listed. It runs daily, on demand (*Actions → channels sweep → Run workflow*, optionally with the version to compare against) and on pull requests that touch it. It publishes nothing, moves no tag, writes no issue comment, holds only `contents: read` and uses no secret or token; its GitHub reads (five requests, six once the Anthropic tag exists) are unauthenticated (60 requests an hour per runner address). If GitHub ever answers 403 for that reason the run fails as `unreachable` (the detail says when the rate limit resets), never as a pass; then pass a token through `GH_TOKEN` or `GITHUB_TOKEN`, which the script sends to `api.github.com` only. The job summary tables each channel and the `channels-sweep` artifact keeps the same data as JSON (`schema: 1`). Run it locally with `node scripts/channels-sweep.mts --json sweep.json --summary sweep.md`.

| Channel | Endpoint read | What it reports |
|---|---|---|
| npm | `registry.npmjs.org/-/package/<name>/dist-tags` for the five packages | `latest` and `next` of each |
| MCP Registry | `registry.modelcontextprotocol.io/v0/servers/io.github.jayanez%2Fspectorque/versions` | Every version, its status and the one marked latest |
| GitHub releases | `api.github.com/repos/jayanez/spec-torque/releases` and `/releases/latest` | The pre-release flag of each release and the latest stable one (`/releases/latest` returns none while only pre-releases exist) |
| VS Code Marketplace | The public gallery `extensionquery` for `jayanez.spectorque` | Each version and whether it carries the `Microsoft.VisualStudio.Code.PreRelease` property |
| Open VSX | `open-vsx.org/api/jayanez/spectorque` and `/api/jayanez` | The latest version, its pre-release flag and whether the namespace is verified |

Each channel ends in one of four states. `ok` means the answer was read. `absent` means the registry answered, with a JSON body, that the package, server or extension does not exist (the Marketplace gallery answers 200 with an empty list instead). `unreachable` means no usable answer arrived: a network error, a timeout, HTTP 5xx or 429 after three tries, or an HTTP status such as 403 that is not a clear 404. `unexpected` means an answer arrived but not in the shape the sweep reads, or contradicts itself: an HTML 404 page, all five npm packages answering 404, a repository without its own releases, `/releases/latest` disagreeing with the list, a Marketplace version without its property list, or a registry answer that names another server, extension or namespace. An `unreachable` or `unexpected` channel makes the run exit with code 2 and fail, after the summary and artifact are written, so an outage or a changed API is never a silent pass.

Drift is informational and never fails the run. The sweep lists these codes in the summary:

- `npm-latest-differs-from-repo`, `npm-packages-disagree`, `npm-package-absent` and `npm-reference-missing` (npm `spectorque` could not be read, so the other channels were not compared with it): npm `latest` is not the repository version (or the version given on demand), the five packages do not share one `latest`, or one is not published.
- `mcp-server-absent`, `mcp-latest-not-active`, `mcp-latest-differs-from-npm` and `mcp-versions-truncated` (the registry has more versions than the page read).
- `github-no-stable-release`, `github-stable-differs-from-npm`, `github-release-missing-for-npm` and `github-releases-truncated` (100 or more releases: one page is read).
- `vscode-no-stable-listing`, `vscode-stable-differs-from-npm`, `vscode-extension-absent` and `vscode-versions-truncated`: every Marketplace version is a pre-release, the stable one lags npm, the extension is not listed, or the gallery truncated the version list.
- `openvsx-extension-absent`, `openvsx-newest-is-prerelease`, `openvsx-latest-differs-from-npm` and `openvsx-namespace-unverified`. Open VSX answers with the newest version, pre-releases included, so a pre-release newest version means a stable listing is not confirmed, not that none exists.

### Directories

A second section, `directories`, reads where the plugin directories stand. It is informational only. Its findings carry `directory-` codes and live in `directories.findings` of the JSON, not in `findings`; an endpoint it cannot read is listed in `directories.problems`, not in `problems`. Neither changes the exit code, and `post-release.yml` counts only `findings` and the exit code, so a third-party directory outage or a missing listing cannot block the release's drift wait. The summary shows the section after the drift list.

| Directory | Endpoint read | Codes |
|---|---|---|
| Anthropic distribution | `git/ref/heads/claude-plugin`, `git/ref/tags/claude-plugin/v<version>` and the annotated tag object, on `api.github.com` | `directory-claude-missing` (branch or tag absent), `directory-claude-branch-differs` (branch and tag name different commits) |
| Pi gallery | `pi.dev/packages/pi-spectorque`, the Package and Version fields of the page (no API is documented, so the markup is the marker; a changed page reads as `unexpected`) | `directory-pi-absent`, `directory-pi-version` |
| ThinkRail | `thinkrail.ai/extensions/catalog.json` | `directory-thinkrail-absent`, `directory-thinkrail-version` |
| skills.sh | `www.skills.sh/api/search?q=jayanez%2Fspec-torque`, a result whose `source` is `jayanez/spec-torque` | `directory-skills-sh-absent` |
| Awesome OpenCode eligibility | `stargazers_count` of the repository against the threshold of 25 | `directory-awesome-opencode-ineligible` |

The Anthropic and OpenAI portals have no public API and stay manual ([directory observations](directory-candidates.md#directory-observations)). The sweep does not read mcp.so, opencode.cafe or the OpenCode ecosystem page.

Other channels are compared with the npm `latest` of `spectorque`. A scheduled workflow stops after 60 days without repository activity; start it again from the Actions tab if that happens. `post-release.yml` checks publication after each release with `npm run release:verify-published`; the sweep keeps watching afterwards. The sweep sees only public listings: it cannot tell whether a trusted publisher is registered or whether an environment approval is pending.

## Build a candidate

`release-candidate.yml` builds every candidate twice and compares the digests ([runbook](release-runbook.md#2-candidate)). To reproduce a build locally, use two independently checked out copies of the exact commit, with LF source checkout (`core.autocrlf=false`), Node 22.20.0, npm 10.9.3 and the committed lockfile. Use a fresh absolute output directory outside both repositories.

```sh
npm ci --ignore-scripts
npm run check
npm run package:integrations
npm audit --audit-level=moderate
npm run pack:hosts
npm run package:claude
npm run verify:claude-package
npm run package:opencode
npm run package:codex
npm run verify:codex-package
npm run package:codex-skills
npm run verify:codex-skills
npm run package:pi
npm run package:speckit
node scripts/package-vscode.mjs
VERSION="$(node -p "require('./package.json').version")"
mkdir -p "$OUT"
cp artifacts/npm/*.tgz artifacts/spectorque-*-"$VERSION".zip artifacts/spectorque-"$VERSION".vsix "$OUT/"
```

Compare the installer digests between builds. The VSIX packaging script preserves the manifests and contents generated by VSCE and writes them to a ZIP with sorted entries and fixed timestamps. Inspect archive contents, licenses, notices and version metadata. Compare installed dependencies against the recorded test environment. With Chromium provisioned and a new absolute `DEMO_OUT` directory, assemble the demonstration:

```sh
npm run browsers:install -- chromium
npm run pilot:demo -- "$OUT/spectorque-$VERSION.tgz" "$DEMO_OUT"
npm run package:pilot -- "$OUT" "$DEMO_OUT"
(cd "$OUT" && shasum -a 256 -c SHA256SUMS)
```

The assembly command checks the recorded TGZ digest, adds the installer digests to the demo manifest, packages the reviewed demo file list and computes `SHA256SUMS`. Video and report creation times may vary between recordings. The manifest records the source SHA and the reproducible report and source checks.

Run the installed workbench browser suite, host-specific terminal qualifiers and the Desktop walkthrough as described in [qualification](qualification.md) and [integrations](integrations.md). Record the commit, artifact digest, exact client, OS and architecture, Node, fixture, result and evidence location for each advertised route. Keep CI, browser, installed client, manual accessibility and participant observations separate. A release requires approval of the exact candidate and its public assets ([runbook](release-runbook.md#4-approve)).
