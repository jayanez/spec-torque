# Publishing checklist

Maintainer steps that need accounts or credentials. The repository prepares every package, manifest, icon, registry entry and workflow; these steps connect them to the registries and directories. Do the one-time setup once, then each release is a tag ([release steps](releases.md#versioning-and-releases)).

## One-time setup

Do these in order. Every publishing job in [`release.yml`](../.github/workflows/release.yml) runs in the GitHub environment `release`, so registry trust is bound to that environment.

1. **GitHub environment.** Settings → Environments → New environment `release`. Add yourself as a required reviewer. Under deployment branches and tags choose *Selected branches and tags* and allow the branches `main`, `develop` and `release/*` (for dry runs) and the tag pattern `v*` (for releases). Each run then waits for your approval.
2. **npm, first publish.** The five packages (`spectorque`, `spectorque-claude`, `spectorque-codex`, `opencode-spectorque`, `pi-spectorque`) do not exist yet, and npm attaches a trusted publisher only to an existing package. On npmjs.com create a granular access token with read and write access, **Bypass two-factor authentication** checked (otherwise CI fails with `EOTP` when your account requires 2FA for writes) and an expiry of 7 days. Packages that do not exist yet cannot be selected, so scope it to *All packages*. Store it as the environment secret `NPM_TOKEN` of `release` and do the first release within those days. Alternatively, publish the five tarballs once by hand with `npm publish <file>.tgz --access public --tag next` from a verified build and skip the secret; that first version then has no provenance.
3. **VS Code Marketplace.** Create the publisher `jayanez` at [marketplace.visualstudio.com/manage](https://marketplace.visualstudio.com/manage). Open the publisher's **Trusted Publishing** tab and create a policy: owner `jayanez`, repository `spec-torque`, workflow `release.yml`, environment `release`. No token is stored; the job publishes with `vsce publish --oidc`. Personal access tokens are retired for the Marketplace on 2026-12-01.
4. **Open VSX.** Sign in at [open-vsx.org](https://open-vsx.org) with GitHub, link an Eclipse account and sign the Publisher Agreement. Create the namespace `jayanez` (Settings → Namespaces → +) and claim it with the *Claim Ownership* issue the namespace page links to. Once the namespace is verified, add a **Trusted Publisher** for it (Settings → Trusted Publishers, also shown on the namespace page): GitHub Actions, repository `jayanez/spec-torque`, workflow `release.yml`, environment `release`. `release.yml` then publishes with a short-lived OIDC token (`ovsx publish --trusted-publishing`); no access token or secret is stored.
5. **MCP Registry.** Nothing to configure. The job signs in with GitHub OIDC, which grants the `io.github.jayanez` namespace, and the registry checks ownership through `mcpName` in the root `package.json`.

## First release

This section records the 0.3.0 first publish, when a tag run published `next`; from 0.4.0 a tag publishes `latest` ([each later release](#each-later-release)).

1. Run the `release` workflow manually (Actions → release → Run workflow) on the release branch `release/v<version>` with **dry_run** checked. Every job must pass; nothing is published.
2. Merge the release branch into `main`, tag the merge commit and push the tag: `git tag v0.3.0 <merge-sha> && git push origin v0.3.0`. Approve the `release` environment when asked. A failed job can be re-run: packages already on npm are skipped. The jobs publish npm (`next`; npm also points `latest` at the first version of a new package, so `npm i spectorque` installs 0.3.0 until a stable release moves `latest`), the VS Code Marketplace and Open VSX (pre-release), the MCP Registry and the GitHub pre-release.
3. On npmjs.com, add a **trusted publisher** to each of the five packages (package → Settings → Trusted Publisher → GitHub Actions): owner `jayanez`, repository `spec-torque`, workflow `release.yml`, environment `release`, and tick **Allow npm publish**, because the workflow publishes directly rather than with `npm stage publish`. Each save asks for your password or security key. Then delete the `NPM_TOKEN` secret and revoke the token. Optionally set each package's publishing access to *Require two-factor authentication and disallow bypass 2fa tokens*.
4. Restore the registry badges in the README in the same change that records the publish. The Open VSX badge waits for the Open VSX listing.

A new npm trusted publisher stays *pending validation* until a publish through it succeeds, and lapses after about 48 hours without one. If no release follows within that window, edit or re-add it on each package before the next release. The 0.3.0 connections were added on 2026-11-26 and lapse on 2026-11-28 unless a release publishes before then.

## Each later release

1. Open `release/v<version>` from `develop` and a pull request into `main`. Run the `release` workflow on that branch with **dry_run** checked and confirm every job passes.
2. Merge into `main`, tag `v<version>` on the merge commit and push the tag, then merge `main` back into `develop`. Approve the `release` environment when asked. From 0.4.0 the tag run publishes the stable channel in one run: npm `latest`, the stable VS Code Marketplace and Open VSX versions, the MCP Registry and a GitHub release that is not a prerelease. A failed job can be re-run: versions already published are skipped. A pilot candidate goes out on `next` through a manual run on its release branch with **channel** `next` and **dry_run** cleared; it gets no tag and no GitHub release, and the stable release that follows uses a new version number (or [promote it on npm](#promote-a-pilot-release-on-npm)). Never tag a candidate: every pushed `v*` tag publishes the stable channel.
3. Run the read-only [channels sweep](releases.md#channels-sweep) and check the listings: [npm](https://www.npmjs.com/package/spectorque?activeTab=versions), [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=jayanez.spectorque), [Open VSX](https://open-vsx.org/extension/jayanez/spectorque), the [MCP Registry](https://registry.modelcontextprotocol.io/v0/servers?search=io.github.jayanez/spectorque) and the GitHub release.
4. Install through each catalog on a clean profile: `claude plugin marketplace add jayanez/spec-torque`, `codex plugin marketplace add jayanez/spec-torque` and `pi install npm:pi-spectorque@<version> --local`. Record observed results in [compatibility](compatibility.md).

## Promote a pilot release on npm

After recording `Proceed` in the pilot issue, run [Promote npm packages](../.github/workflows/promote-npm.yml) from the default branch. Enter the exact version already under `next` for all five packages. `preview` reads current tags and shows the proposed changes. `promote` waits for approval in the `release` environment and moves only `latest`. It verifies each package and attempts to restore its previous tag if a later update fails. Avoid editing these tags manually during the run. If it reports an incomplete rollback, inspect all five tags before retrying.

For one-time setup, add a separate GitHub Actions trusted publisher on each of the five npm packages. Use owner `jayanez`, repository `spec-torque`, workflow `promote-npm.yml`, and environment `release`. Select **Allow npm dist-tag** and leave **Allow npm publish** clear. Keep the existing `release.yml` publisher. npm requires maintainer authentication and 2FA to save the settings. Run `verify-oidc` from the default branch and approve it in the `release` environment to test token exchange for all five packages without updating any tags. This verifies the trust relationship. Check **Allow npm dist-tag** in npm settings before using `promote`.

## Directories and galleries

| Listing | Status | How |
|---|---|---|
| Claude Code marketplace (this repository) | Ready | `.claude-plugin/marketplace.json` installs `spectorque-claude` from npm. `claude plugin validate .` and `claude plugin validate --profile directory integrations/claude` pass. |
| Codex marketplace (this repository) | Ready | `.agents/plugins/marketplace.json` installs `spectorque-codex` from npm. |
| MCP Registry | Ready, published by `release.yml` | [`server.json`](../server.json) lists the `spectorque` npm package as `io.github.jayanez/spectorque`. The registry feeds the VS Code MCP gallery and other registry clients. |
| VS Code Marketplace | Ready, published by `release.yml` | Trusted publishing policy *Release workflow* on publisher `jayanez`. |
| Open VSX | First listing with 0.4.0 | Namespace `jayanez` verified ([EclipseFdn/open-vsx.org#16319](https://github.com/EclipseFdn/open-vsx.org/issues/16319)). `release.yml` publishes the release VSIX through the namespace's trusted publisher (`--pre-release` only for a `next` candidate), and the step fails if the exchange is refused. Covers Cursor, Windsurf and VSCodium, which are not yet qualified. |
| Pi packages gallery ([pi.dev/packages](https://pi.dev/packages)) | Automatic | Listed from npm by the `pi-package` keyword once `pi-spectorque` is published. |
| ThinkRail extensions ([thinkrail.ai/extensions](https://thinkrail.ai/extensions)) | Automatic when eligible | The gallery indexes packages with the `thinkrail-extension` keyword and a valid `thinkrail` manifest. Check both the public gallery and Browse after publication. |
| Anthropic plugin directory | Bundle candidate prepared | Follow [the Claude bundle instructions](directory-candidates.md#claude-plugin-bundle) and run `npm run verify:claude-package`. The provider also reviews the Mods hook module. Submission, review and publication are not yet observed. |
| OpenCode ecosystem | Drafts prepared, not submitted | The [OpenCode and Pi listing guide](opencode-pi-listings.md#submission-states) holds the official-ecosystem and Awesome OpenCode entries and their separate prepared, submitted, eligible and accepted states. |
| OpenAI plugin directory | Skills-only candidate prepared | Build the separate Codex ZIP, run `npm run verify:codex-skills` and verify the submitted version as described in [Directory candidates](directory-candidates.md#codex-skills-only-zip). Submission, review and publication are not yet observed. The full native viewer remains available through the repository catalog. |

Listings describe the package. Qualification claims stay in [compatibility](compatibility.md), separate from where the package can be installed.
