# Release runbook

This runbook is the single procedure for releasing SpecTorque. Any operator can follow it, whether a person or an automated agent. It uses only `git`, `gh`, `npm run` and GitHub. It depends on no particular assistant, chat session or local note. Versioning rules are in [releases](releases.md#versioning-and-releases), and account and registry setup is in [publishing](publishing.md#one-time-setup).

**Resumen en español.** Una versión avanza por siete fases: `prepare`, `candidate`, `qualify`, `approve`, `publish`, `verify` y `follow-up`. El estado vive en la incidencia de seguimiento `release: vX.Y.Z` (etiqueta `release`) y en los artefactos de los workflows, nunca en la sesión de un agente; `npm run release:status -- <versión>` indica la fase actual y la siguiente acción. El responsable interviene solo en cuatro puntos: ejecutar o pedir `release:prepare`, fusionar la PR `release/v<versión>` en `main`, aprobar una vez el entorno `release` en la ejecución de la etiqueta y, si `release:qualification-plan` las lista, las filas de cualificación interactiva. La etiqueta, la verificación de la publicación, la PR de `main` a `develop` y el cierre de la incidencia (cuando la publicación está verificada y la PR de vuelta a `develop` se ha fusionado) son automáticos desde el 15 de diciembre de 2026. Ningún operador fusiona en `main`, aprueba entornos ni cierra incidencias fuera de lo que este documento automatiza.

## Owner decisions

The owner recorded these decisions on 2026-12-15, after the 0.5.0 release:

- **Automatic tag.** `release-tag.yml` creates and pushes `v<version>` on the merge commit when the `release/v<version>` pull request merges into `main`. Nobody tags by hand.
- **Automatic follow-up and closure.** `post-release.yml` runs after the tag run publishes. It verifies every channel, opens the `main` → `develop` pull request with auto-merge enabled, and closes the tracking issue once publication is verified and the forward-port pull request has merged. When a check fails, it labels the issue `release-blocked` and leaves it open.
- **Freeze date.** The CHANGELOG date of a release is the candidate freeze date, set by `release:prepare`. Publication requires only that the date is not in the future, so a release merged a few days after the freeze is not re-dated.
- **Cancelled macOS jobs.** `ci-rerun-cancelled.yml` re-runs a run whose macOS job GitHub cancelled for lack of a hosted runner, at most twice.

## Operator contract

- **State.** Release state lives in the tracking issue `release: vX.Y.Z` (label `release`, opened from the [release form](../.github/ISSUE_TEMPLATE/release.yml)) and in workflow runs and their artifacts. It never lives in an agent session, a scratch directory or a private note. An operator who stops mid-release leaves nothing that the next operator needs to recover.
- **Where am I.** `npm run release:status -- <version>` reads the branch, pull requests, tag, workflow runs and tracking issue. It prints the current phase and the next action. Run it before acting and after every step.
- **Never without the owner.** Operators never merge into `main`, approve a GitHub environment, close an issue, move an npm dist-tag or push a `v*` tag. The only exceptions are the steps that this runbook assigns to a workflow.
- **Identity.** Commits and pull requests follow [`AGENTS.md`](../AGENTS.md): the owner's identity, `jayanez <7823750+jayanez@users.noreply.github.com>`, and no assistant attribution.
- **Independent review.** Every pull request into `develop`, `main` or a release branch needs an [independent review](#independent-review) of its exact head commit before it merges.

### Owner touchpoints

The owner acts at exactly four points:

1. Run `release:prepare`, or ask an operator to run it.
2. Merge the `release/v<version>` pull request into `main`.
3. Approve the `release` environment once, on the tag run of `release.yml`.
4. Run the interactive qualification rows, only when `release:qualification-plan` lists them.

Everything else is either automated or an operator step.

## Commands

The scripts live in `scripts/release/` and print a human-readable report. With `--json`, they print one machine-readable object instead. A non-zero exit code means the step is not satisfied.

| Command | Purpose |
|---|---|
| `npm run release:prepare -- <version>` | Creates `release/v<version>` from `develop`, sets the root version, dates the CHANGELOG section with today's date (the freeze date), runs `npm run version:sync`, and opens the tracking issue and the pull request into `main`. |
| `npm run release:readiness [-- --json]` | Checks the release prerequisites: versions in sync, dated CHANGELOG section, README "What's new", documentation captures, `site/` copy, `pi.image`, listing kit and compatibility rows. |
| `npm run release:delta -- <baseDir> <headDir> [--allow-runtime]` | Compares two unpacked release builds and classifies every changed file as documentation, metadata or runtime. A runtime change fails unless `--allow-runtime` is passed. |
| `npm run release:qualification-plan -- <baseRef> [--json]` | Reads `qualification/surfaces.json` and lists the qualification rows that the changes since `<baseRef>` require, separated into automated and interactive rows. |
| `npm run release:verify-published -- <version> [--write-measurements]` | Reads npm, the VS Code Marketplace, Open VSX, the MCP Registry, the GitHub release and the default-branch catalogs, and reports whether `<version>` is live on each. `--write-measurements` appends the publication times to the listing measurements. |
| `npm run release:status -- <version>` | Prints the current phase and the next action. |

| Workflow | Trigger | What it does |
|---|---|---|
| `release-candidate.yml` | Push to `release/**` | Two independent builds, `SHA256SUMS` comparison, delta against the last tag, readiness and qualification plan. Comments the results on the tracking issue. Uses no environment. |
| [`release.yml`](../.github/workflows/release.yml) | Manual run (dry run) or `v*` tag | A dry run builds and validates without publishing and without the `release` environment. A tag run publishes every channel after one approval of the `release` environment. |
| `release-tag.yml` | Release pull request merged into `main` | Creates and pushes `v<version>` on the merge commit. |
| `post-release.yml` | Tag run of `release.yml` completed | Runs `release:verify-published`, opens the `main` → `develop` pull request with auto-merge, and closes or labels the tracking issue. |
| `ci-rerun-cancelled.yml` | Checks run cancelled | Re-runs cancelled macOS jobs, at most twice. |
| `listing-reminders.yml` | Schedule | Reminds the tracking issue of the +7 and +30 day listing measurements. |

## Phases

The phases run in order. `release:status` names the current one.

```text
prepare → candidate → qualify → approve → publish → verify → follow-up
```

### 1. prepare

- **Trigger.** The owner decides to release `develop` as `<version>`.
- **Prerequisites.** Finish every documentation change before cutting the candidate. In 0.5.0, each late documentation change forced a new candidate. On `develop`:
  - Regenerate the documentation captures with `npm run docs:capture`. Pin the README and host README image URLs to the commit that contains them.
  - Rename and rewrite the README section "What's new in <version>" (plain text, no backticks: `tests/docs.test.ts` compares the heading with the product version). Keep only the latest section.
  - Align the `site/` copy, `pi.image` in `integrations/pi/package.json`, the [listing kit](listing-kit.md) and the [compatibility](compatibility.md) rows for the new version.
  - Merge all of this through review, with `npm run check` green.
- **Commands.**

  ```sh
  git fetch origin
  git switch --detach origin/develop
  npm ci --ignore-scripts
  npm run release:readiness
  npm run release:prepare -- <version>
  npm run release:status -- <version>
  ```

- **Automated.** `release:prepare` creates the branch, version, CHANGELOG date, tracking issue and pull request into `main`.
- **Evidence.** The tracking issue body and the readiness report, posted on the issue.
- **Exit.** `release/v<version>` exists, its pull request into `main` is open and the tracking issue is open with label `release`.
- **Stop point.** Only the owner starts a release. Operators do not run `release:prepare` without the owner's request.

### 2. candidate

- **Trigger.** Any push to `release/v<version>`.
- **Commands.** None. Watch the run: `gh run list --workflow release-candidate.yml --branch release/v<version>`.
- **Automated.** `release-candidate.yml` builds the candidate twice from independent checkouts and compares both `SHA256SUMS`. It unpacks the delta against the last `v*` tag with `release:delta`, and runs `release:readiness` and `release:qualification-plan`. It then comments the digests, delta, readiness and plan on the tracking issue.
- **Evidence.** The candidate comment on the tracking issue and the run artifacts (`SHA256SUMS`, delta report, qualification plan).
- **Exit.** Both builds are identical, readiness passes and the delta contains only expected changes. A runtime change must come from a pull request that was reviewed for it.
- **Stop point.** Operators fix a failing candidate only through pull requests into the release branch. They never force-push it.

### 3. qualify

- **Trigger.** A green candidate comment.
- **Commands.** Run the automated rows that the plan lists through their workflows, for example `gh workflow run qualify-vscode.yml --ref release/v<version>`. To repeat the plan locally:

  ```sh
  npm run release:qualification-plan -- v<previous>
  ```

- **Automated.** The `qualify-*` workflows. Rows that need a real installed client with a person present are listed as interactive.
- **Evidence.** One comment per qualification row on the tracking issue, with the candidate SHA, artifact digest, client version, operating system, architecture, result and evidence link. Record it as described in [qualification](qualification.md) and [compatibility](compatibility.md).
- **Exit.** Every row in the plan has a result for the exact candidate SHA.
- **Stop point.** Interactive rows belong to the owner. Operators never mark an interactive row as passed from an automated or mocked run.

### 4. approve

- **Trigger.** Qualification complete.
- **Commands.** Run a dry run of `release.yml` on the candidate with the stable channel. The `channel` input defaults to `next`, which builds a pre-release VSIX whose digest differs from the stable build, so pass `channel=latest`. No environment approval is needed:

  ```sh
  gh workflow run release.yml --ref release/v<version> -f channel=latest -f dry_run=true
  ```

  Request an [independent review](#independent-review) of the head commit of the release pull request, and put the report in the pull request.
- **Automated.** The dry run builds every package and checks that its `SHA256SUMS` match the candidate comment.
- **Evidence.** The dry run link and the review report in the release pull request body.
- **Exit.** The release pull request has green checks, a green dry run with matching digests and an independent review of its head commit.
- **Stop point.** The owner merges the release pull request into `main`. Operators never merge it.

### 5. publish

- **Trigger.** The owner merges `release/v<version>` into `main`.
- **Commands.** None. Watch the runs: `gh run list --workflow release-tag.yml` and `gh run list --workflow release.yml`.
- **Automated.** `release-tag.yml` tags the merge commit `v<version>`. The tag starts `release.yml`, which waits for one approval of the `release` environment. It then publishes npm `latest`, the VS Code Marketplace, Open VSX, the MCP Registry and the GitHub release.
- **Evidence.** The tag run link, commented on the tracking issue by `post-release.yml`.
- **Exit.** Every `release.yml` job succeeded.
- **Stop point.** The owner approves the `release` environment. If a job fails, follow [recovery](#recovery) before re-running anything.

### 6. verify

- **Trigger.** The tag run of `release.yml` completed.
- **Commands.** None. To repeat the check by hand:

  ```sh
  npm run release:verify-published -- <version>
  ```

- **Automated.** `post-release.yml` runs `release:verify-published -- <version> --write-measurements` and comments the result on the tracking issue.
- **Evidence.** The verification comment, with each channel's version and publication time.
- **Exit.** Every channel serves `<version>`. Otherwise the issue is labelled `release-blocked`.
- **Stop point.** Operators do not edit registry listings or dist-tags by hand. Each fix follows [recovery](#recovery).

### 7. follow-up

- **Trigger.** Verification green.
- **Commands.** None while automation is green. Check the result with `npm run release:status -- <version>`.
- **Automated.** `post-release.yml` opens the `main` → `develop` pull request with auto-merge and closes the tracking issue once publication is verified and the forward-port pull request has merged. The forward-port brings no new content: its commits were reviewed in the release pull request. If the `develop` ruleset requires an approving review, it waits for one approval from someone other than the app, who confirms that the diff contains only the release pull request's commits; it then merges on its own when checks pass. `listing-reminders.yml` reminds the issue of the +7 and +30 day listing measurements.
- **Evidence.** The forward-port pull request and the closing comment on the tracking issue.
- **Exit.** `develop` contains the release commit, the tracking issue is closed and `release:status` reports `done`.
- **Stop point.** Operators never close the tracking issue or disable auto-merge to finish faster.

## Independent review

A review is independent when the reviewer is not the author: another person, or a different model or agent from the one that wrote the change. It covers the exact head commit of the pull request and checks correctness, security, integration contracts and scientific claims, as [contributing](../CONTRIBUTING.md) requires. The report goes into the pull request, either in the body or as a review. It names the reviewer, the commit reviewed, the findings and how each finding was resolved. A new commit needs a new review of the change it adds. For example, a change written with Claude Code can be reviewed by Codex (Luna Latest), or the reverse. No specific reviewer is required.

## Recovery

| Situation | Action |
|---|---|
| A macOS job was cancelled | `ci-rerun-cancelled.yml` re-runs it at most twice. If it is still cancelled, record it on the tracking issue and ask the owner before re-running it again with `gh run rerun <run-id> --failed`. A cancellation is not a test failure. Never merge with a cancelled required check. |
| An `mcp-registry` job succeeded and another job failed | Re-run only the failed jobs (`gh run rerun <run-id> --failed`). Never re-run a successful `mcp-registry` job: the registry rejects a second publication of the same version. npm and the editor registries skip versions that are already published. |
| The `openvsx` job failed | The other channels still publish, because the GitHub release does not wait for Open VSX. Download `spectorque-<version>.vsix` from the GitHub release and have the owner upload it at [open-vsx.org/publish](https://open-vsx.org/publish). See [publishing](publishing.md#directories-and-galleries). Record the manual upload on the tracking issue. |
| A candidate breaks during qualification | Fix the defect on `develop` with a regression test and review. Merge it into `release/v<version>` through a pull request. `release-candidate.yml` then builds a new candidate, and qualification restarts for the rows the new delta affects. Keep the CHANGELOG freeze date unless the owner moves it. |
| npm `latest` must go back to the previous version | Ask the owner. [Promote npm packages](../.github/workflows/promote-npm.yml) cannot roll back: it moves `latest` only to the version under `next` and refuses a version older than the current `latest`. The owner either publishes a fixed patch release through this runbook, or moves `latest` back by hand on all five packages (`npm dist-tag add <package>@<previous> latest`) and records it on the tracking issue. Editor marketplaces need a new version number in either case. |
| Claude or Codex installs give the old version | The Claude and Codex catalogs are read from the default branch, `develop`. They pin the new version only after the `main` → `develop` forward-port merges. Check the forward-port pull request from `post-release.yml`. If its checks failed, fix them through review. Do not edit `develop` directly. |
| Any other failed check | `post-release.yml` labels the tracking issue `release-blocked`. Record the cause on the issue and ask the owner before acting. |
