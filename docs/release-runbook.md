# Release runbook

This runbook is the single procedure for releasing SpecTorque. Any operator can follow it, whether a person or an automated agent. It uses only `git`, `gh`, `npm run` and GitHub. It depends on no particular assistant, chat session or local note. Versioning rules are in [releases](releases.md#versioning-and-releases), and account and registry setup is in [publishing](publishing.md#one-time-setup).

**Resumen en español.** Una versión avanza por siete fases: `prepare`, `candidate`, `qualify`, `approve`, `publish`, `verify` y `follow-up`. El estado vive en la incidencia de seguimiento `release: vX.Y.Z` (etiqueta `release`), que abre `release:prepare`, y en los workflows y sus artefactos, nunca en la sesión de un agente; `npm run release:status -- <versión>` indica la fase actual y la siguiente acción. Antes de cortar, una PR a `develop` sube la versión, ejecuta `npm run version:sync`, abre la sección `## <versión> — Unreleased` del CHANGELOG y renombra «What's new» del README. El responsable interviene solo en cuatro puntos: ejecutar o pedir `release:prepare`, las filas de cualificación interactiva (quien las realiza las marca en el cuerpo de la incidencia), fusionar la PR `release/v<versión>` en `main` y aprobar una vez el entorno `release` en la ejecución de la etiqueta. Los workflows `qualify-*` los lanza `release-candidate.yml`, no los operadores. La etiqueta, la verificación de la publicación, la PR de `main` a `develop` y el cierre de la incidencia (cuando esa PR se fusiona) son automáticos desde el 15 de diciembre de 2026. Ningún operador fusiona en `main`, aprueba entornos ni cierra incidencias fuera de lo que este documento automatiza. Tras la publicación hay un quinto punto, que no bloquea el cierre de la versión: los directorios. `npm run release:directory-artifacts -- <versión>` prepara a partir de los assets ya publicados (comprobados contra `SHA256SUMS`, sin reconstruir) la rama `claude-plugin` con su etiqueta `claude-plugin/v<versión>` para Anthropic y verifica el ZIP de skills de OpenAI; la incidencia `directories: vX.Y.Z` (etiqueta `directories`) lista los pasos del responsable (publicar la actualización en el portal de Anthropic y subir el ZIP a OpenAI) y `release:status` los cuenta en `follow-up`. El job `directories` de `post-release.yml` ejecuta el comando tras la verificación (checkout de la etiqueta `v<versión>`, token de la App de publicación, `--push --write-observations`), abre o reutiliza esa incidencia y añade las filas de observaciones al commit de la PR de reenvío; si falla, la incidencia de la versión recibe `release-blocked`, pero no bloquea la PR de reenvío. `gh workflow run post-release.yml -f version=<versión> -f directories_only=true` repite solo ese job para una versión publicada desde la 0.5.2 (por ejemplo tras un fallo), porque la etiqueta de versiones anteriores no contiene las herramientas; deja las filas en el artefacto `post-release-directories` y la evidencia en la incidencia `directories: vX.Y.Z`, nunca en la de la versión (`-f directories_skip_claude=true` prepara solo el ZIP de OpenAI si el de Claude falla). La 0.5.1 se trató a mano: su ZIP de skills de OpenAI (sha256 `7f0eec9c966ca89fd9c954cfba20c6f53cf945ae88f84cce970238206c11ce23`) se verificó el 17 de diciembre de 2026 con `node scripts/verify-codex-skills-package.mjs <zip> --sha256 <hex> --version 0.5.1` desde un checkout de `develop`. La primera versión real para Anthropic es la 0.5.2, porque el ZIP de Claude de la 0.5.1 no pasa el verificador. Las filas de observaciones de una ejecución `directories_only` hay que registrarlas a mano: descargar el artefacto `post-release-directories`, crear una rama nueva desde `develop`, ejecutar `git apply --3way observations.patch`, hacer commit y abrir una PR a `develop`. La ejecución que sigue a la fusión de la PR de reenvío solo cierra la incidencia de la versión si existe la incidencia `directories: vX.Y.Z` y la de la versión no lleva `release-blocked`.

## Owner decisions

The owner recorded these decisions on 2026-12-15, after the 0.5.0 release:

- **Automatic tag.** `release-tag.yml` creates and pushes `v<version>` on the merge commit when the `release/v<version>` pull request merges into `main`. Nobody tags by hand.
- **Automatic follow-up and closure.** `post-release.yml` runs after the tag run of `release.yml`, whether it succeeded or failed. After a successful run it verifies every channel, opens the `main` → `develop` pull request with auto-merge enabled, and the tracking issue is closed when that pull request merges. After a failed run, or when a check fails, it labels the issue `release-blocked` and leaves it open.
- **Freeze date.** The CHANGELOG date of a release is the candidate freeze date, set by `release:prepare`. Publication requires only that the date is not in the future, so a release merged a few days after the freeze is not re-dated.
- **Cancelled jobs.** `ci-rerun-cancelled.yml` re-runs the failed jobs of a run that GitHub cancelled, for example a macOS job with no hosted runner, at most twice.

## Operator contract

- **State.** Release state lives in the tracking issue `release: vX.Y.Z` (label `release`), which `release:prepare` opens, and in workflow runs and their artifacts. It never lives in an agent session, a scratch directory or a private note. An operator who stops mid-release leaves nothing that the next operator needs to recover.
- **Where am I.** `npm run release:status -- <version>` reads the branch, pull requests, tag, workflow runs and tracking issue. It prints the current phase and the next action. Run it before acting and after every step. It exits with an error when `gh` fails for any reason other than a missing object, so a network or authentication failure is never reported as "not started".
- **Never without the owner.** Operators never merge into `main`, approve a GitHub environment, close an issue, move an npm dist-tag or push a `v*` tag. The only exceptions are the steps that this runbook assigns to a workflow.
- **Identity.** Commits and pull requests follow [`AGENTS.md`](../AGENTS.md): the owner's identity, `jayanez <7823750+jayanez@users.noreply.github.com>`, and no assistant attribution.
- **Independent review.** Every pull request into `develop`, `main` or a release branch needs an [independent review](#independent-review) of its exact head commit before it merges.

### Owner touchpoints

The owner acts at exactly four points:

1. Run `release:prepare`, or ask an operator to run it.
2. Perform the interactive qualification rows that the tracking issue lists, and tick each one in the issue body.
3. Merge the `release/v<version>` pull request into `main`.
4. Approve the `release` environment once, on the tag run of `release.yml`.

Everything else is either automated or an operator step.

A fifth touchpoint follows the release and does not gate it:

5. **Directories (after the release, non-blocking).** The `directories` job of `post-release.yml` ([#343](https://github.com/jayanez/spec-torque/issues/343)) runs `release:directory-artifacts` from a checkout of the tag `v<version>` once the channels are verified, pushes the `claude-plugin` branch and tag with the release App token, and opens (or reuses) the issue `directories: v<version>` (label `directories`) with the digests, commit and tag filled in. Work through its steps. The steps are: publish the update of the Anthropic plugin bundle after its scan of `claude-plugin/v<version>`, and upload `spectorque-codex-skills-<version>.zip` to the OpenAI portal. The first submission to each portal and every declaration there are the owner's ([directory candidates](directory-candidates.md#first-submission-to-anthropic-owner)). Tick each step and record what was seen in the [directory observations](directory-candidates.md#directory-observations). `release:status` reports the open steps in `follow-up`; leaving them open never blocks the release, its tracking issue or the next release.

## Commands

The scripts live in `scripts/release/` and print a human-readable report. A non-zero exit code means the step is not satisfied. The scripts that accept `--json` print one machine-readable object instead; the usage line of each command below shows whether it does.

| Command | Purpose |
|---|---|
| `npm run release:prepare -- <version> [--date YYYY-MM-DD] [--no-push] [--resume]` | Run on an up-to-date `develop`. Creates `release/v<version>`, sets the root version if needed, dates the `## <version> — Unreleased` CHANGELOG section with the freeze date (today unless `--date` is given), runs the version sync and `release:readiness`, and commits. It then pushes the branch and opens the pull request into `main` and the tracking issue `release: v<version>` (label `release`), whose `## Qualification` section lists the interactive rows as `- [ ]` items. Any failure before the commit removes the branch and returns to `develop`. A failure while pushing or opening the issue or pull request is resumed with `--resume` on the release branch. `--no-push` stops after the commit. |
| `npm run release:readiness -- [--json] [--base <ref>]` | Checks the checked-out tree. Errors: README "What's new in `<version>`", CHANGELOG section dated with a freeze date not later than today (in UTC+14), released catalogs, version copies, pinned images that exist, README images pinned to a commit and no text that still calls the version a candidate. Warnings: a compatibility row for the version, pinned images that are current (including pins to removed files), texts edited after the last change to what they describe, and each scripted capture newer than the interface it shows. Of `site/` it reads only `site/copy.ts`. On `develop` before the cut, `changelog-dated` and `released-catalogs` fail by design, and `candidate-wording` until those texts are reworded; `release:prepare` runs readiness itself on the release branch. |
| `npm run release:delta -- <baseDir> <headDir> [--allow-runtime] [--json]` | Compares two directories of packed release artifacts (`.tgz`, `.zip`, `.vsix`) file by file. Only notices, READMEs, CHANGELOGs, files under `docs/` and images count as non-runtime; every other changed file, including manifests and skill Markdown, is runtime. A runtime change fails unless `--allow-runtime` is passed. A directory that holds two builds of the same artifact is refused. |
| `npm run release:qualification-plan -- <baseRef> [--json]` | Reads `qualification/surfaces.json` and lists the qualification that the changes since `<baseRef>` require: the automated `qualify-*` workflows, the interactive rows, and any changed files that no surface covers ("unmatched"). |
| `npm run release:verify-published -- <version> [--write-measurements] [--json]` | Checks every GitHub release asset against `SHA256SUMS` (an empty `SHA256SUMS` or an unlisted asset fails) and the `latest` dist-tag and tarball integrity of the five npm packages. Open VSX, the VS Code Marketplace and the MCP Registry are checked for a stable listing of the version, not byte for byte. It does not read the Claude or Codex catalogs. `--write-measurements` records each surface's publication time in the [listing measurements](listing-search-measurements.md). |
| `npm run release:directory-artifacts -- <version> [--dry-run] [--push] [--json] [--no-claude] [--write-observations] [--only openai] [--work <dir>]` | Reads the GitHub release `v<version>` and checks `SHA256SUMS`, `spectorque-claude-<version>.zip` and `spectorque-codex-skills-<version>.zip` (it rebuilds nothing). Builds the commit on the `claude-plugin` branch and the annotated tag `claude-plugin/v<version>` with git plumbing (deterministic: the owner's identity and the release's publication time), verifies the committed tree against the ZIP byte for byte and with `verify-claude-package.mjs --require-claude`, and runs the OpenAI checks on the skills ZIP. The builder's layout checks (stricter than Anthropic's in places) fail the run; size and count holds (files of 256 KiB or more, more than 512 files) are only listed. It is idempotent: the same bytes report `unchanged`, other bytes under an existing tag fail. `--push` needs `DIRECTORY_PUSH_URL` and does one atomic push of the branch and tag; `--dry-run` never pushes; `--no-claude` skips `claude plugin validate` where `claude` is not installed and says so. Run it from a checkout of the tag `v<version>`; it refuses any other checkout. `--only openai` skips the Anthropic ref altogether (no branch, tag or push) and prepares only the OpenAI ZIP, for a version whose Claude ZIP cannot pass the verifier. `post-release.yml` runs it with `--push --json --write-observations`. `--write-observations` fills the [directory observations](directory-candidates.md#directory-observations). |
| `npm run release:status -- <version> [--json]` | Prints the current phase (`prepare`, `candidate`, `qualify`, `approve`, `publish`, `verify` or `follow-up`) and the next action. In `follow-up` it also reads the issue `directories: v<version>` and reports `N directory step(s) open in <url>` (owner), or `Released; directory steps done.` when every box is ticked. |

| Workflow | Trigger | What it does |
|---|---|---|
| `release-candidate.yml` | Push to `release/**` | Checks that the branch is `release/v<package.json version>`. Builds twice and compares both `SHA256SUMS`, compares the build with the last tag (informational, with `--allow-runtime`), runs readiness and the qualification plan, and dispatches the planned `qualify-*` workflows itself. Comments the results, including failures, on the tracking issue. Uses no environment. |
| [`release.yml`](../.github/workflows/release.yml) | Manual run (dry run) or `v*` tag | A dry run builds and validates without publishing, without the `release` environment and without comparing digests. A tag run requires the tagged commit to be on `main` and publishes every channel after one approval of the `release` environment. |
| `release-tag.yml` | Push to `main`, or manual run with `dry_run` and `sha` | Creates and pushes `v<version>` on the merge commit when all hold: it merges a same-repository pull request from `release/v<version>`, the tag does not exist, the CHANGELOG section is dated, the newest completed `release-candidate.yml` run succeeded on a commit with the same tree, and every planned `qualify-*` run succeeded. Comments the outcome on the tracking issue. |
| `post-release.yml` | Tag run of `release.yml` completed, whether it succeeded or failed; or manual run with `version` | After a failed run, labels the issue `release-blocked` with the failed jobs and opens no forward-port. Otherwise it verifies publication, sweeps the channels, installs from them, opens or reuses the `main` → `develop` pull request and enables auto-merge. It comments a table of job results with its run URL on the tracking issue. |
| `ci-rerun-cancelled.yml` | Cancelled run on `release/**`, `main` or `chore/forward-port-*` | Re-runs the failed jobs of a cancelled same-repository run that is not a pull request run, at most twice, then comments on the tracking issue. |
| `listing-reminders.yml` | Schedule | Opens the separate issues `listing measurements +7d v<version>` and `listing measurements +30d v<version>` when those measurements fall due. |

`release-tag.yml`, `post-release.yml` and `ci-rerun-cancelled.yml` use the release GitHub App, whose credentials exist only in jobs that use the `release-automation` environment ([publishing](publishing.md#one-time-setup)).

## Phases

The phases run in order. `release:status` names the current one.

```text
prepare → candidate → qualify → approve → publish → verify → follow-up
```

### 1. prepare

- **Trigger.** The owner decides to release `develop` as `<version>`.
- **Prerequisites.** Finish every documentation change before cutting the candidate. In 0.5.0, each late documentation change forced a new candidate. On `develop`, through one reviewed pull request with `npm run check` green:
  - Set the root version to `<version>` and run `npm run version:sync`.
  - Open the CHANGELOG section `## <version> — Unreleased` at the top. `release:prepare` dates it later.
  - Rename and rewrite the README section to `## What's new in <version>` (plain text, no backticks) and update the README navigation link to its anchor. Keep only the latest section. `tests/docs.test.ts` requires exactly one "What's new" heading, naming the product version, and the newest CHANGELOG section to name the product version, so these three changes belong in the same pull request.
  - Regenerate the documentation captures with `npm run docs:capture`. Pin the README and host README image URLs to a commit that contains them: npm resolves a relative image against the default branch, so changing the file would also change the page of the published version. Each image keeps its own version: update the "Version shown" column of the [image inventory](assets/README.md) and, for a site gallery image, its `version` in `galleryShots` (`site/copy.ts`); `tests/docs.test.ts` requires both to match.
  - Read the texts that `release:readiness` lists under `docs-fresh` against the changes since their last edit, including the README's “How it works” steps, its diagram (`docs/assets/workbench/how-it-works.archify.json`) and its badges. Repeat this after any later product change; a clean report says only that they were edited, not that they are right. Before `release:prepare`, reword the texts that `candidate-wording` lists, and any other sentence in them that still speaks of a candidate: the preparation stops while that error remains.
  - Align the `site/` copy, `pi.image` in `integrations/pi/package.json`, the [listing kit](listing-kit.md) and the [compatibility](compatibility.md) rows for the new version.
- **Commands.**

  ```sh
  git fetch origin --tags
  git switch develop
  git merge --ff-only origin/develop
  npm ci --ignore-scripts
  npm run release:prepare -- <version> --no-push
  # Point the install documentation at <version> (see below), then:
  npx tsx --test tests/docs.test.ts
  git commit --amend --no-edit -a
  npm run release:prepare -- <version> --resume
  npm run release:status -- <version>
  ```

  Dating the CHANGELOG makes `<version>` the released version, so on that branch the install documentation must name it. `tests/docs.test.ts` checks the exact-version examples in [releases](releases.md) and the [Spanish guide](es.md), and the publication line of README and the Spanish guide; without this step the candidate fails `npm run check`. No test covers the other mentions of the stable version: the start of README and its install section, the opening lines of releases and the Spanish guide, and the first line of [compatibility](compatibility.md). None of this can change on `develop` before the cut, where the same test requires the published version. If the freeze date passed with `--date` is not today, pass it to `--resume` too.

  Do not run `release:readiness` on `develop` as a gate: before the cut its `changelog-dated` and `released-catalogs` errors are expected, and `candidate-wording` until the texts are reworded. `release:prepare` runs it on the release branch and stops before committing if any error remains.
- **Automated.** `release:prepare` creates the branch, version, CHANGELOG date, tracking issue and pull request into `main`.
- **Evidence.** The tracking issue body, with its `## Qualification` rows.
- **Exit.** `release/v<version>` exists, its pull request into `main` is open and the tracking issue is open with label `release`.
- **Stop point.** Only the owner starts a release. Operators do not run `release:prepare` without the owner's request. If it fails after the commit, fix the cause and run `npm run release:prepare -- <version> --resume` on the release branch.

### 2. candidate

- **Trigger.** Any push to `release/v<version>`.
- **Commands.** None. Watch the run: `gh run list --workflow release-candidate.yml --branch release/v<version>`.
- **Automated.** `release-candidate.yml` checks the branch name against the version, builds the candidate twice and compares both `SHA256SUMS`. It compares the build with the last `v*` tag using `release:delta --allow-runtime`, which is informational, and runs `release:readiness` and `release:qualification-plan`. It dispatches the planned `qualify-*` workflows on the branch and comments the results on the tracking issue, including any failure.
- **Evidence.** The candidate comment on the tracking issue and the run artifacts (`SHA256SUMS`, delta report, qualification plan).
- **Exit.** Both builds are identical, readiness passes and the delta contains only expected changes. A runtime change must come from a pull request that was reviewed for it.
- **Stop point.** Operators fix a failing candidate only through pull requests into the release branch. They never force-push it.

### 3. qualify

- **Trigger.** A green candidate comment.
- **Commands.** None for the automated rows: `release-candidate.yml` already dispatched the planned `qualify-*` workflows. Do not dispatch them again by hand. To see the plan locally:

  ```sh
  npm run release:qualification-plan -- v<previous>
  ```

- **Automated.** The `qualify-*` workflows that the candidate run dispatched. `release-tag.yml` later requires every planned run to have succeeded. Rows that need a real installed client with a person present are listed as interactive rows in the `## Qualification` section of the tracking issue.
- **Evidence.** For each interactive row, a comment on the tracking issue with the candidate SHA, artifact digest, client version, operating system, architecture, result and evidence link, recorded as described in [qualification](qualification.md) and [compatibility](compatibility.md). Whoever performed the row then edits the issue body and ticks its `- [ ]` box. `release:status` stays in `qualify` while any box in that section is unticked; checkboxes elsewhere in the issue do not count.
- **Exit.** Every planned `qualify-*` run succeeded and every interactive row is ticked for the exact candidate SHA.
- **Stop point.** Interactive rows belong to the owner. Operators never tick a row they did not perform, nor from an automated or mocked run.

### 4. approve

- **Trigger.** Qualification complete.
- **Commands.** Optionally, run a dry run of `release.yml` on the candidate with the stable channel. The `channel` input defaults to `next`, which builds a pre-release VSIX whose digest differs from the stable build, so pass `channel=latest`. No environment approval is needed:

  ```sh
  gh workflow run release.yml --ref release/v<version> -f channel=latest -f dry_run=true
  ```

  The dry run does not compare digests. Comparing its `SHA256SUMS` with the candidate comment is a manual check, if wanted.

  Request an [independent review](#independent-review) of the head commit of the release pull request, and put the report in the pull request.
- **Automated.** None beyond the checks of the release pull request.
- **Evidence.** The review report in the release pull request, and the dry run link if one was run.
- **Exit.** The release pull request has green checks and an independent review of its head commit.
- **Stop point.** The owner merges the release pull request into `main`. Operators never merge it.

### 5. publish

- **Trigger.** The owner merges `release/v<version>` into `main`.
- **Commands.** None. Watch the runs: `gh run list --workflow release-tag.yml` and `gh run list --workflow release.yml`. If `release-tag.yml` refused to tag, its comment on the tracking issue names the condition; `gh workflow run release-tag.yml -f dry_run=true -f sha=<merge-sha>` repeats the decision without tagging.
- **Automated.** `release-tag.yml` tags the merge commit `v<version>` and comments on the tracking issue. The tag starts `release.yml`, which waits for one approval of the `release` environment. It then publishes npm `latest`, the VS Code Marketplace, Open VSX, the MCP Registry and the GitHub release.
- **Evidence.** The tag comment on the tracking issue and the `release.yml` run.
- **Exit.** Every `release.yml` job succeeded.
- **Stop point.** The owner approves the `release` environment. If a job fails, `release:status` reports the failed run, and `post-release.yml` labels the tracking issue `release-blocked` with the failed jobs and opens no forward-port. Follow [recovery](#recovery) before re-running anything.

### 6. verify

- **Trigger.** The tag run of `release.yml` completed successfully.
- **Commands.** None while automation is green. To repeat the check by hand:

  ```sh
  npm run release:verify-published -- <version>
  ```

- **Automated.** `post-release.yml` runs `release:verify-published -- <version> --write-measurements`, sweeps the channels and installs the version from them. The `directories` job then pushes the Claude plugin distribution ref, checks the OpenAI ZIP and opens, or reuses, the issue `directories: v<version>`; its failure labels the tracking issue `release-blocked` but does not stop the forward-port. `post-release.yml` then opens, or reuses, the `main` → `develop` forward-port pull request and enables auto-merge with the head commit pinned. The forward-port contains `main` plus up to two extra commits, the publication measurements and the directory observation rows (artifact, ref, Prepared and Verified cells of [directory candidates](directory-candidates.md#directory-observations)); reviewers should expect those commits, and every other commit was reviewed in the release pull request. The tracking issue is closed when the forward-port merges. `post-release.yml` comments a table of job results with its run URL on the tracking issue.
- **Evidence.** That comment, the forward-port pull request and the closed tracking issue.
- **Exit.** Every channel serves `<version>`, the forward-port has merged and the tracking issue is closed. Otherwise the issue is labelled `release-blocked`.
- **Stop point.** Operators do not edit registry listings or dist-tags by hand, close the tracking issue or disable auto-merge to finish faster. Each fix follows [recovery](#recovery).

### 7. follow-up

- **Trigger.** The tracking issue is closed and the GitHub release exists. `release:status` reports `follow-up`, the last phase.
- **Commands.** None.
- **Directories.** The `directories: v<version>` issue, opened by `post-release.yml`, lists the owner's directory steps (touchpoint 5). They are not a condition of closing the release.
- **Backfill observations (by hand).** A `directories_only` run (a rerun for a published version) does not forward-port, so its observation rows stay in the run's artifact `post-release-directories`. To record them: download that artifact (`gh run download <run-id> -n post-release-directories`), start a new branch from an up-to-date `develop`, run `git apply --3way observations.patch` (the file inside the artifact), commit the change to `docs/directory-candidates.md`, and open a pull request to `develop`. Nothing else records them.
- **Release issue and directories.** The forward-port merge run closes `release: v<version>` only if the issue `directories: v<version>` exists and the release issue does not carry `release-blocked`; otherwise it stays open and says why. After fixing the cause, run `post-release.yml` with `directories_only` and remove the label by hand; that run does not touch the release issue, so then rerun the forward-port merge run (`gh run rerun <its id>`) to close it.
- **Automated.** `listing-reminders.yml` opens the separate issues `listing measurements +7d v<version>` and `listing measurements +30d v<version>` when each measurement falls due.
- **Evidence.** Those issues, closed with their measurements.
- **Exit.** Both listing measurements are recorded.
- **Stop point.** None.

## Patch release from main

Use this when `develop` holds unreleased work that must not ship yet, and a small fix has to go out on its own. The fix and its release are cut from the last release tag instead of `develop`.

1. **Feature branch from the tag.** `git switch -c <branch> v<last>` (for example `v0.5.2`), never from `develop` and never merging or rebasing `develop` into it. A change that already merged into `develop` is brought over with `git cherry-pick` (`-m 1` for a merge commit). It is merged into the release branch of step 2, never into `develop`; its commits are reviewed in the release pull request, whose [independent review](#independent-review) covers the whole head.
2. **Release branch from main, built locally.** `release-candidate.yml` runs on every push to `release/**` and refuses a branch whose name does not match the `package.json` version, so push the release branch only once it carries the new version. Locally: `git switch -c release/v<version> origin/main` (which equals the last tag), merge the finished feature branch into it (`git merge --no-ff <branch>`), then make the prepare commit of step 3 before the first push.
3. **Prepare by hand.** `release:prepare` refuses here, because it requires `HEAD` to equal `origin/develop`. On `release/v<version>` do its steps yourself, in one commit with the subject `release: prepare <version>`:
   - set the root version to `<version>` and run `npm run version:sync`;
   - open and write the CHANGELOG section `## <version> — <freeze date>` at the top, describing this release;
   - rewrite the README section as `## What's new in <version>` with this release's content (keep only the latest) and update the README navigation link to its new anchor. `tests/docs.test.ts` requires the version, the newest CHANGELOG section and the README heading to name the same version, so these three change together;
   - add a `## <version> …` section to [compatibility](compatibility.md) for what was checked (`release:readiness` warns without one);
   - regenerate only the captures the change needs, and pin their URLs. Update "Version shown" in the [image inventory](assets/README.md) for those images only, moving an image to its own row when the rest of its row was not recaptured, and the matching `version` in `galleryShots` (`site/copy.ts`);
   - run `npm run check` and `npm run release:readiness`, which must report no error.

   Then run `npm run release:prepare -- <version> --resume --date <freeze date>`. It needs a clean working tree and a reachable `v*` tag (`git fetch --tags`), checks only the branch name and the commit subject, and uses `--date` (today when omitted) only in the pull request text. It pushes the branch, which starts `release-candidate.yml` with the new version already in place, and opens the tracking issue `release: v<version>` with the same body template, including the qualification plan against the last tag, and the pull request into `main`. Its phase line says the branch was cut from `develop`; correct that line in the issue body by hand. To see the plan first: `npm run release:qualification-plan -- v<last>`.
4. **Candidate, tag and release.** `release-candidate.yml`, `release-tag.yml`, `release.yml` and `post-release.yml` need no change: they act on the release branch, its merge into `main` and the tag, whatever the branch was cut from.

The `codex-directory` surface (`integrations/codex-directory/**`, the OpenAI plugin directory ZIP built by `scripts/package-codex-skills.mjs`) also lists no workflow and no interactive row: Codex Desktop never loads this ZIP, so the Codex Desktop walkthrough says nothing about it; its gate is the package build and `verify-codex-skills-package.mjs`, run by `tests/directory-packages.test.ts` in `npm run check` and by `release-build.yml`, and then OpenAI's own scan of the hosted MCP server in the portal.

Upload a directory artifact (the OpenAI plugin directory ZIP or any other listing submission) only after the release pull request has merged into `main` and `pages.yml` has deployed, so the terms and privacy URLs it names are live.

5. **Forward-port.** The `main` → `develop` pull request that `post-release.yml` opens brings the patch, the version and the CHANGELOG section into `develop`. Expect conflicts where `develop` changed the same files (CHANGELOG, README "What's new", version copies); resolve them in that pull request so `develop` keeps its unreleased work on top of the released version.

## Hosted MCP server deployment

The hosted MCP server ([design](design/hosted-mcp.md#deployment)) is deployed outside the release phases above, and only from a published release tag. The owner runs `deploy-remote-mcp.yml` manually with the input `tag` (`gh workflow run deploy-remote-mcp.yml -f tag=v<version>`); the run uses the environment `remote-mcp` (its secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`), builds the Worker from that tag and writes the deployed tag, commit and wrangler version to the job summary, which is the record of what is live. After deploying a release, record the demo again with `npm run docs:capture -- --only demo` (real calls to the live server, so it cannot show a version before it is deployed) and update its version in the [image inventory](assets/README.md) and its pinned links in the README. A change to the hosted tools needs the fixture `tests/fixtures/remote/tools-list.json` updated in the same change and a plan for the directories' re-review. Operators do not run this workflow; it is an owner step, like approving an environment. In `qualification/surfaces.json` the `hosted-mcp` surface lists no `qualify-*` workflow and no interactive row: the hosted tests (`tests/remote*.test.ts`, the Worker bundle build) run in `npm run check`, which `release-build.yml` runs on both builds of every `release-candidate.yml` run, so a failing hosted test fails the candidate and `release-tag.yml` refuses the tag (it does not read `check.yml`); live checks against the deployed Worker belong to issue #354.

## Independent review

A review is independent when the reviewer is not the author: another person, or a different model or agent from the one that wrote the change. It covers the exact head commit of the pull request and checks correctness, security, integration contracts and scientific claims, as [contributing](../CONTRIBUTING.md) requires. The report goes into the pull request, either in the body or as a review. It names the reviewer, the commit reviewed, the findings and how each finding was resolved. A new commit needs a new review of the change it adds. No specific reviewer, model or tool is required.

## Recovery

| Situation | Action |
|---|---|
| A job was cancelled | `ci-rerun-cancelled.yml` re-runs the failed jobs at most twice and comments on the tracking issue when the reruns are exhausted. Then ask the owner before re-running it again with `gh run rerun <run-id> --failed`. A cancellation is not a test failure. Never merge with a cancelled required check. |
| `release.yml` failed | `post-release.yml` has labelled the tracking issue `release-blocked` with the failed jobs. Re-run only the failed jobs (`gh run rerun <run-id> --failed`). Never re-run a successful `mcp-registry` job: the registry rejects a second publication of the same version. npm and the editor registries skip versions that are already published. |
| The `openvsx` job failed | The other channels still publish, because the GitHub release does not wait for Open VSX. Download `spectorque-<version>.vsix` from the GitHub release and have the owner upload it at [open-vsx.org/publish](https://open-vsx.org/publish). See [publishing](publishing.md#directories-and-galleries). Record the manual upload on the tracking issue. |
| A candidate breaks during qualification | Fix the defect on `develop` with a regression test and review (in a patch release from main, on the feature branch instead, then merge it again into the release branch; the release pull request review covers it). Otherwise merge it into `release/v<version>` through a pull request. `release-candidate.yml` then builds a new candidate and dispatches the qualification that the new plan requires. Keep the CHANGELOG freeze date unless the owner moves it. |
| The forward-port waits for a required review | If the `develop` ruleset requires an approving review, someone other than the release App approves the forward-port after confirming that it contains only the release pull request's commits and the measurements commit. It then merges on its own when checks pass. If the tracking issue is still open after it merges, re-run post-release: `gh workflow run post-release.yml -f version=<version>`. |
| npm `latest` must go back to the previous version | Ask the owner. [Promote npm packages](../.github/workflows/promote-npm.yml) cannot roll back: it moves `latest` only to the version under `next` and refuses a version older than the current `latest`. The owner either publishes a fixed patch release through this runbook, or moves `latest` back by hand on all five packages (`npm dist-tag add <package>@<previous> latest`) and records it on the tracking issue. Editor marketplaces need a new version number in either case. |
| Claude or Codex installs give the old version | The Claude and Codex catalogs are read from the default branch, `develop`. They pin the new version only after the `main` → `develop` forward-port merges. Check the forward-port pull request from `post-release.yml`. If its checks failed, fix them through review. Do not edit `develop` directly. |
| The `directories` job failed | The release itself is unaffected and the forward-port still runs, but the tracking issue is labelled `release-blocked`. The run's artifact `post-release-directories` holds the log (`stderr.txt`). Fix the cause (a layout rule, a verifier, the push) and re-run the failed job; the build is idempotent, so a branch and tag already pushed are reported `unchanged`. A tag that exists with other bytes is never overwritten: ask the owner. `gh workflow run post-release.yml -f version=<version> -f directories_only=true` reruns only `resolve`, `directories` and `report` for a published version from 0.5.2 on (`resolve` rejects older versions: their tag lacks the tooling), adding `-f directories_skip_claude=true` when its Claude ZIP fails. It posts its evidence to the `directories: v<version>` issue, leaves the release issue alone and does not forward-port, so commit the observation rows of its artifact by pull request. Version 0.5.1 was handled by hand: its OpenAI skills ZIP (sha256 `7f0eec9c966ca89fd9c954cfba20c6f53cf945ae88f84cce970238206c11ce23`) was verified on 2026-12-17 with `node scripts/verify-codex-skills-package.mjs <zip> --sha256 <hex> --version 0.5.1` from a `develop` checkout (so against develop's verifier, not the one in tag v0.5.1); Anthropic starts at 0.5.2. |
| Any other failed check | `post-release.yml` labels the tracking issue `release-blocked`. Record the cause on the issue and ask the owner before acting. |
