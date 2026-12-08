# Releases and installation

SpecTorque 0.3.3 is the current **stable** release: npm `latest`, the VS Code Marketplace stable channel and a GitHub release that is not marked as a prerelease (Open VSX follows once the maintainer publishes the stable VSIX there). It is the 0.3.2 code under a new version number, with only the version, the stable wording and the VS Code install command changed, because the VS Code Marketplace cannot turn a published pre-release version into a stable one; the [stable candidate gate](pilot-operations.md#stable-candidate-gate) record applies to 0.3.2. Earlier previews remain available: [0.3.2 prerelease](https://github.com/jayanez/spec-torque/releases/tag/v0.3.2), [0.3.0 marketplace prerelease](https://github.com/jayanez/spec-torque/releases/tag/v0.3.0), [0.2.0 pilot prerelease](https://github.com/jayanez/spec-torque/releases/tag/v0.2.0) and [0.1.0 executable preview](https://github.com/jayanez/spec-torque/releases/tag/v0.1.0). Check the release's qualification record for supported host versions, operating systems and architectures.

## Install from the marketplaces

| Host | Package | Install |
|---|---|---|
| CLI, browser workbench, any MCP client | `spectorque` | `npx -y spectorque@<version> serve --root .` or `npx -y spectorque@<version> mcp` |
| Claude Code (CLI and Desktop) | `spectorque-claude` through `.claude-plugin/marketplace.json` | `claude plugin marketplace add jayanez/spec-torque`, then `claude plugin install spectorque@spectorque` |
| Codex (CLI and Desktop) | `spectorque-codex` through `.agents/plugins/marketplace.json` | `codex plugin marketplace add jayanez/spec-torque`, then `codex plugin add spectorque@spectorque` and [bind a worktree](../integrations/codex/README.md#install-and-bind-a-worktree), then `$spec-view` |
| OpenCode | `opencode-spectorque` | Add `"opencode-spectorque@<version>"` to `plugins` in `~/.config/opencode/cli.json` |
| Pi and ThinkRail | `pi-spectorque` | `pi install npm:pi-spectorque@<version>` |
| VS Code | `jayanez.spectorque` | Marketplace, *Install*; or `code --install-extension jayanez.spectorque` |
| Cursor, Windsurf, VSCodium | `spectorque-<version>.vsix` from the GitHub release; `jayanez/spectorque` on Open VSX once the maintainer publishes the stable VSIX there | *Install from VSIX…* (installable, not yet qualified) |

`<version>` is the release you install, `0.3.3` for this stable release. The two catalogs pin the npm version they install, so a catalog update is the upgrade path for Claude Code and Codex.

## Install from release assets

Each GitHub release carries the same builds for offline or audited installs:

| Asset | Installation |
|---|---|
| `spectorque-<version>.tgz` | Install into an empty npm prefix with `npm install --no-audit --ignore-scripts --prefix "$INSTALL" "$TGZ"`. Run `node "$INSTALL/node_modules/spectorque/dist/cli.js" serve --root "$WORKSPACE" --port 0`. |
| `spectorque-claude-<version>.zip` | In the test project run `claude --plugin-dir /absolute/path/to/archive.zip`, then `/spectorque`. Closing that session unloads the session-only plugin. |
| `spectorque-opencode-<version>.zip` | Extract into an isolated profile and add its absolute directory to `plugins` in the profile's `opencode/cli.json`. Open a local session and run `/spectorque`. Remove the entry and restart to uninstall. |
| `spectorque-pi-<version>.zip` | Extract and run `pi install /absolute/extracted/package --local` in the test project. Open Pi offline, trust the scratch project and run `/spectorque`. Remove with `pi remove /absolute/extracted/package --local --approve`. |
| `spectorque-codex-<version>.zip` | Use the [local marketplace and project setup](../integrations/codex/README.md). Pilot participants use the standalone local workbench. |
| `spectorque-<version>.vsix` | `code --install-extension spectorque-<version>.vsix`. |
| `*-<version>.tgz` host packages | The npm packages above, for registries mirrored inside a network. |
| `spectorque-demo-<version>.zip` | The EN/ES walkthrough and versioned evidence. Follow [English](pilot.md) or [Español](pilot.es.md). |
| `SHA256SUMS` | Verify with `shasum -a 256 -c SHA256SUMS` or compare using `Get-FileHash -Algorithm SHA256` on Windows. |

The basic workbench runs with Node.js 22.20+ and npm dependencies. Acquire the files and dependencies first. Analysis, reviewed changes and exports then use local files and loopback. Native packages include the bundled runtime and third-party notices and depend on their installed host. See [privacy](privacy.md) and [observed compatibility](compatibility.md).

## Versioning and releases

**One product version.** The root `package.json` version is the product version. The CLI, every host package (`spectorque-claude`, `spectorque-codex`, `opencode-spectorque`, `pi-spectorque`), the Claude and Codex plugin manifests, the VSIX, both marketplace catalogs, the MCP Registry entry `server.json` and `CITATION.cff` carry the same number. `npm run version:sync` copies it from the root (see `scripts/versions.mjs` for the list), and `tests/manifests.test.ts` fails on any drift.

**Product numbering (SemVer).** Before 1.0, a minor version marks a new public surface or distribution route (0.3.0 added the marketplaces). A patch version covers fixes, presentation changes and engine rule refinements. Versions bumped on `develop` without a tag are internal; the changelog groups them under the next released version (0.2.1–0.2.9 shipped in 0.3.0). The Marketplace accepts only `major.minor.patch`, so prereleases do not use a `-pre` suffix; the channel marks them instead.

**Engine and rubric versions are independent.** `ENGINE_VERSION` in `src/core/analyze.ts` gets a patch bump for every rule change that can alter findings or scores, with its decision recorded in [precision decisions](precision-decisions.md). `RUBRIC_VERSION` (`epic-heuristic-1`) changes only when the practice catalog or scoring policy changes. Both appear in the workbench header, in every host panel and in each exported assessment, so a report always names the rules that produced it. The README engine badge is checked against `ENGINE_VERSION`. The constitution version and the Codex desktop probe version are also separate.

**Channels.** Until a gate in [pilot operations](pilot-operations.md) passes, a release is a prerelease: npm dist-tag `next`, VS Code Marketplace and Open VSX pre-release, GitHub pre-release. Promotion to stable moves npm with `npm dist-tag add <package>@<version> latest` without republishing; the VS Code Marketplace needs a new version number for a stable listing of the same code.

**Release steps.**

1. Change the root version, run `npm run version:sync`, add a `## <version>` section to the [changelog](../CHANGELOG.md) with the engine and rubric versions, and set `date-released` in `CITATION.cff`.
2. Merge through review with `npm run check` green.
3. The maintainer tags `v<version>` on the merged commit. The tag, publication and issue closure each need maintainer authorization.
4. [`release.yml`](../.github/workflows/release.yml) checks that the tag matches the version, builds every package, archive and the VSIX, writes `SHA256SUMS`, publishes to npm with provenance, publishes the VSIX to both editor registries, publishes `server.json` to the MCP Registry and creates the GitHub release. A manual run is a dry run by default. Account setup is in [publishing](publishing.md).

For Codex upgrades, regenerate the project MCP block and workbench environment action so they use the new installed path. [Codex update and removal](../integrations/codex/README.md#update-and-remove)

**Current and historical documents.** Install instructions in the README, this page, [integrations](integrations.md), the [Spanish guide](es.md) and the host READMEs describe the current version and are updated every release; `tests/docs.test.ts` rejects a stale product version there. Qualification records ([compatibility](compatibility.md), [host qualification](host-common-qualification.md), [Codex Desktop probe](codex-desktop-probe.md), the precision pages and past changelog entries) are evidence for the exact version they name. They are never rewritten; a new observation adds a row.

## Build a candidate

Use two independently checked out copies of the exact commit, with LF source checkout (`core.autocrlf=false`), Node 22.20.0, npm 10.9.3 and the committed lockfile. Use a fresh absolute output directory outside both repositories.

```sh
npm ci --ignore-scripts
npm run check
npm run package:integrations
npm audit --audit-level=moderate
npm run pack:hosts
npm run package:claude
npm run package:opencode
npm run package:codex
npm run verify:codex-package
npm run package:pi
node scripts/package-vscode.mjs --pre-release
VERSION="$(node -p "require('./package.json').version")"
mkdir -p "$OUT"
cp artifacts/npm/*.tgz artifacts/spectorque-*-"$VERSION".zip artifacts/spectorque-"$VERSION".vsix "$OUT/"
```

Compare the installer digests between builds. Inspect archive contents, licenses, notices and version metadata. Compare installed dependencies against the recorded test environment. With Chromium provisioned and a new absolute `DEMO_OUT` directory, assemble the demonstration:

```sh
npm run browsers:install -- chromium
npm run pilot:demo -- "$OUT/spectorque-$VERSION.tgz" "$DEMO_OUT"
npm run package:pilot -- "$OUT" "$DEMO_OUT"
(cd "$OUT" && shasum -a 256 -c SHA256SUMS)
```

The assembly command checks the recorded TGZ digest, adds the installer digests to the demo manifest, packages the reviewed demo file list and computes `SHA256SUMS`. Video and report creation times may vary between recordings. The manifest records the source SHA and the reproducible report and source checks.

Run the installed workbench browser suite, host-specific terminal qualifiers and the Desktop walkthrough as described in [qualification](qualification.md) and [integrations](integrations.md). Record the commit, artifact digest, exact client, OS and architecture, Node, fixture, result and evidence location for each advertised route. Keep CI, browser, installed client, manual accessibility and participant observations separate. A release requires approval of the exact candidate and its public assets.

## Maintainer checklist for a stable release

Every step here is a maintainer action: tags, environment approvals, credentials, store publication and issue closure are never automated or approved on your behalf. The 0.3.3 release is the first to follow it. The VS Code Marketplace refuses to turn a published pre-release version into a stable one, so a stable listing always needs a new version number, and the VSIX is built without `--pre-release` (`node scripts/package-vscode.mjs`, which `release.yml` runs when `channel` is `latest`). `scripts/package-vscode.mjs` now checks the packaged manifest against the channel (`scripts/verify-vsix.mts`), so a wrong build fails before upload.

**Which branch.** A release is prepared on `release/v<version>`, cut from the previous release commit on `main` (0.3.2 and 0.3.3 follow this; [PRs #163 and #174](https://github.com/jayanez/spec-torque/pulls?q=is%3Apr+base%3Arelease%2Fv0.3.2) show it). Preparation PRs target `release/v<version>`; the release PR goes from `release/v<version>` into `main`; the work then returns to `develop` by a forward-port or a merge of `main`. `develop` can hold unreleased engine work (0.4.0) that a patch release must not carry.

**Two hazards.** (a) A pushed `v*` tag starts a run on the prerelease channel (`next`, VSIX built with `--pre-release`). If you approve its `release` environment, that run publishes npm under `next`, a Marketplace *pre-release*, the MCP Registry entry and a GitHub *pre-release* for that version number, and none of it can be undone: the only recovery is the next patch number. Step 5 avoids the run. (b) Re-running `release.yml` skips npm packages that are already published and never moves their dist-tags. After any re-run, check step 11.

1. **Preflight.** Merge the preparation PR into `release/v<version>`, open the release PR into `main`, and check `npm run check`, `npm run package:integrations` and `claude plugin test integrations/claude`. Set the changelog date and `date-released` in `CITATION.cff` to the publication day if it differs. Confirm that Settings → Environments → `release` still lists you as a required reviewer (without it, a run publishes at once) and that the pilot decision for this code is recorded in the pilot issue.
2. **`OVSX_PAT`** (once). On open-vsx.org, signed in with the GitHub account that owns the namespace: Settings → Access Tokens → Generate New Token, with a description such as `spec-torque release`. Copy the token once. In GitHub, repository Settings → Environments → `release` → *Add environment secret*, name `OVSX_PAT`, paste it. A public API check on 2026-12-08 showed the `jayanez` namespace as verified; confirm it in your Open VSX settings. A run with `channel` = `latest` now stops at its first editors step when the secret is missing, before anything is published, unless `require_open_vsx` is unchecked.
3. **Dry run.** Actions → release → *Run workflow* on the branch `release/v<version>` with `channel` = `latest` and `dry_run` checked. The `release` environment jobs wait for your approval even in a dry run; approve them. The dry run proves the build, that the VSIX has no pre-release flag, and that `OVSX_PAT` exists. It does not prove npm, Marketplace or MCP Registry credentials: those are first exercised by the real publication.
4. **Merge** the release PR into `main` with a merge commit. The catalogs on `main` then pin an npm version that is not published yet, so do steps 4 to 6 in one sitting.
5. **Tag without starting a prerelease run.** Disable the workflow first (Actions → release → ⋯ → *Disable workflow*), then `git tag v<version> <merge-sha> && git push origin v<version>`, then enable the workflow again. A disabled workflow ignores the tag event and re-enabling does not replay it. If a run did start, open it and choose *Cancel workflow* while it waits for approval, and do not continue until it shows *Cancelled*.
6. **Publish.** Actions → release → *Run workflow*, *Use workflow from* the tag `v<version>` (a run from a branch refuses to publish), `channel` = `latest`, `dry_run` unchecked, and approve the `release` environment of that run only (its title shows `workflow_dispatch`). It publishes the five npm packages with provenance under `latest`, the stable VSIX to the VS Code Marketplace (OIDC) and to Open VSX, `server.json` to the MCP Registry, and creates the GitHub release without the prerelease flag. Re-running is safe for npm and for the two editor registries (`--skip-duplicate`); a re-run of the MCP Registry job fails once the version exists, and then the GitHub release job is skipped. `next` stays where it was; move it with `npm dist-tag add <package>@<version> next` if you want both tags equal.
7. **GitHub release.** It must exist, must not be marked *Pre-release* and must carry the installers and `SHA256SUMS`. If the job was skipped or failed, download the run's artifact (`gh run download <run-id> -n release-<version> -D release`) and run `gh release create v<version> release/* --verify-tag --title "SpecTorque <version>" --notes "See CHANGELOG.md for <version>. Install instructions: README.md#install."` without `--prerelease`. To fix the flag of an existing release: `gh release edit v<version> --prerelease=false`.
8. **VS Code Marketplace.** Query the gallery, not only the page: the `<version>` entry must lack the `Microsoft.VisualStudio.Code.PreRelease` property (the channels sweep in step 13 reads exactly this). On a clean profile, `code --install-extension jayanez.spectorque` followed by `code --list-extensions --show-versions` lists `jayanez.spectorque@<version>`.
9. **Open VSX.** `https://open-vsx.org/api/jayanez/spectorque` returns the version with `"preRelease": false`.
10. **MCP Registry.** `https://registry.modelcontextprotocol.io/v0/servers/io.github.jayanez%2Fspectorque/versions/latest` returns the version with `status` `active` and `isLatest` `true`.
11. **npm.** `npm view <package> dist-tags` shows `latest` equal to the version for all five packages (`spectorque`, `spectorque-claude`, `spectorque-codex`, `opencode-spectorque`, `pi-spectorque`). If one still shows the old `latest` because the publish was skipped, fix it with the npm promotion workflow from `develop` or `npm dist-tag add <package>@<version> latest`. Verify the bytes with `npm pack <package>@<version>` and compare its SHA-256 with `SHA256SUMS` (npm may repack a tarball, so a mismatch is a question to resolve, not proof of tampering). The stable VSIX digest differs from the candidate's: record it separately.
12. **Sweep.** Run the read-only channels sweep from `develop` as soon as it is available there (Actions → channels sweep → *Run workflow*, `expected_version` = the version; the workflow is introduced by #226), or do steps 7 to 11 by hand until then. Any `unreachable` or `unexpected` channel, or drift you did not expect, is a finding to resolve.
13. **Clean-profile installs.** Install through each catalog as in [publishing](publishing.md#each-later-release) step 4 (`claude plugin marketplace add jayanez/spec-torque`, `codex plugin marketplace add jayanez/spec-torque`, `pi install npm:pi-spectorque@<version> --local`) and record the observed results in [compatibility](compatibility.md).
14. **Back to `develop`, record and close.** Merge `main` into `develop` (expect documentation and changelog conflicts where `develop` moved on). Record the evidence in the pilot issue and close it yourself; the repository does not close issues.
