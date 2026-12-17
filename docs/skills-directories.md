# Portable skills: installation and directory listings

For [#206](https://github.com/jayanez/spec-torque/issues/206). The three canonical skills are `spec-author`, `spec-review` and `spec-refine`, in [`skills/`](../skills). Their names and paths do not change. The [Agent Skills specification](https://agentskills.io/specification) governs the frontmatter: `name` equals the directory, `description` has at most 1024 characters and says what the skill does and when to use it, and `compatibility` has at most 500 characters and states the environment. `tests/skills.test.ts` enforces these limits, and also checks that each description carries an English and a Spanish request, and that the compatibility text separates user-provided documents from the installation. Generated host copies are never edited by hand: [packaging](../scripts/package-integrations.mjs) rebuilds the Claude and Pi copies from `skills/` and fails if a Codex-only skill has the name of a canonical one, since it would overwrite it.

Español: [Skills portables](es.md#skills-portables).

## What works where

| Skill | With user-provided documents (no installation) | Needs the SpecTorque installation (Node.js 22.20+) |
|---|---|---|
| `spec-author` | Drafts a spec, plan and tasks in the conversation from a brief, notes or documents. Unconfirmed behavior stays an open question. | The guided builder (`create_specs`, `spectorque create`): drafting against an existing feature with its ID families and next folder number. |
| `spec-review` | A qualitative review of the supplied text, citing quote or line. It reports no engine scores. | The forty-practice engine review, scopes (feature, folder, `--changed`, `--all`) and change verification (`verify_changes`). |
| `spec-refine` | Before-and-after wording for a supplied excerpt, labeled an assistant comparison without engine validation. | Findings, source hashes, proposal validation (`propose_refinement`) and guarded edits through the pane or workbench. |

Each `description` ends with one English and one Spanish request (for example “Review this booking spec for testable acceptance criteria” and «Revisa estos requisitos de reserva e indica qué criterios de aceptación faltan»).

## Install with the skills CLI

```bash
npx skills add jayanez/spec-torque --skill spec-author spec-review spec-refine
```

Without `--skill`, the CLI lists four skills. The fourth, `typescript-design-patterns`, is a contributor skill under `.agents/skills/` and is not part of SpecTorque. The packaged host plugins (Claude Code, Codex, Pi) already carry the three skills; use the CLI for hosts without a plugin.

## Isolated verification

Run it in a subshell with a throwaway home and project, so the CLI reads no profile, writes no lock file outside them, and your own shell keeps its `HOME`. `DISABLE_TELEMETRY=1` keeps the check out of the public installation counts. It also skips the CLI's security-audit requests, so a clean install here is not an audit result. Set `SOURCE` to `jayanez/spec-torque` (the default branch on GitHub) or to the absolute path of a local checkout, and run from the checkout whose files you compare against. The checkout must be at the revision being installed.

```bash
checkout="$(git rev-parse --show-toplevel)"
(
  set -euo pipefail
  SOURCE="${SOURCE:-jayanez/spec-torque}"
  scratch="$(mktemp -d)"; trap 'rm -rf "$scratch"' EXIT
  mkdir "$scratch/home" "$scratch/project"; cd "$scratch/project"; git init -q .
  export HOME="$scratch/home" XDG_CONFIG_HOME="$scratch/home/.config" XDG_CACHE_HOME="$scratch/home/.cache" DISABLE_TELEMETRY=1 DO_NOT_TRACK=1
  npx --yes skills@1.10.1 add "$SOURCE" --skill spec-author spec-review spec-refine -a codex claude-code -y
  for n in spec-author spec-review spec-refine; do
    for dir in .agents/skills .claude/skills; do
      cmp -- "$dir/$n/SKILL.md" "$checkout/skills/$n/SKILL.md" && echo "ok $dir/$n"
    done
  done
)
```

Observed on 8 December 2026 (skills CLI 1.10.1, Node.js 22.20.0, macOS, `DISABLE_TELEMETRY=1` and `DO_NOT_TRACK=1`, fresh `HOME`):

| Source | Result |
|---|---|
| `jayanez/spec-torque` (default branch `develop` at `b8c4533`, the revision before these changes) | The CLI listed the three skills plus `typescript-design-patterns`, installed the three into `.agents/skills/` for Codex, and each `SKILL.md` equals `develop` at that revision byte for byte. |
| This branch's checkout as `SOURCE` | The CLI installed the three into `.agents/skills/` (Codex) and linked them into `.claude/skills/` (Claude Code). Each file equals `skills/<name>/SKILL.md` byte for byte. |

The installation of the 0.4.0 revision from GitHub is pending until this change reaches `develop` and the release is tagged. Repeat the commands above then, from a checkout of that revision.

## Listing status

Update of 16 December 2026: skills.sh lists skills automatically from the install telemetry of public repositories, so there is nothing to submit. `https://www.skills.sh/api/search?q=jayanez%2Fspec-torque` returned no skill whose source is `jayanez/spec-torque`, and the channels sweep reads that endpoint (`directory-skills-sh-absent`). The next step is one real installation of the three skills with telemetry on, documented in the [directory observations](directory-candidates.md#directory-observations) ([#343](https://github.com/jayanez/spec-torque/issues/343)). The table below is the 8 December baseline.

Status as of 8 December 2026 (13:00 Europe/Madrid, signed out). Submission, indexation and review times are outside this repository's control. Nothing below is claimed as listed. “Not found” means absent from the observation named in the row, not a statement about the directory's index.

| Directory | Skill | Listing URL | Status | Baseline search result |
|---|---|---|---|---|
| skills.sh | `spec-author` | `https://www.skills.sh/jayanez/spec-torque/spec-author` | Not found. The page answers HTTP 200 but its content says the skill “isn't available in this repository”; a nonexistent name returns the same page. Whether skills.sh will index it is unknown. | [First 100 results (the API cap), none from `jayanez/spec-torque`](https://www.skills.sh/api/search?q=spec-author) |
| skills.sh | `spec-review` | `https://www.skills.sh/jayanez/spec-torque/spec-review` | Not found, as above. | [First 100 results (the API cap), none from `jayanez/spec-torque`](https://www.skills.sh/api/search?q=spec-review) |
| skills.sh | `spec-refine` | `https://www.skills.sh/jayanez/spec-torque/spec-refine` | Not found, as above. | [All 33 results, none from `jayanez/spec-torque`](https://www.skills.sh/api/search?q=spec-refine) |
| skills.sh | repository | `https://www.skills.sh/jayanez/spec-torque` (HTTP 404) | Not found. | [`jayanez/spec-torque`: 0 returned](https://www.skills.sh/api/search?q=jayanez%2Fspec-torque); [`SpecTorque`: 0 returned](https://www.skills.sh/api/search?q=SpecTorque) |
| FindSkills | all three | None | Undetermined. Anonymous results omit author and URL, so a canonical-path match could not be excluded, and only the first ten ids of two result sets were read. The anonymous quota ended after six queries (`SpecTorque`, `spec-author` twice, `jayanez`, `spec-torque`, `spec-review`); the seventh, `spec-refine`, returned HTTP 401 `registration_required`. A signed-in search by path is pending. Not submitted. | [`SpecTorque`: 0 returned](https://findskills.org/api/v1/search?q=SpecTorque&limit=10); `spec-author` returned 61 and `spec-review` 198, and the ids of the first ten of each include no `spec-author`, `spec-review` or `spectorque` id (names and sources were not read); `spec-torque` returned one unrelated server. Queries `spec-refine`, `jayanez/spec-torque` and `spectorque` hit the quota. |

The [skills.sh FAQ](https://www.skills.sh/docs/faq) ties public rankings to aggregate installation counts. This repository's verification installs run with telemetry off and are not meant to count; whether the skills are indexed otherwise is unknown.

## FindSkills entries (prepared, not submitted)

The [terms](https://findskills.org/terms/) cite a `/submit` page, which still answers HTTP 404 (checked 8 December 2026 on `findskills.org` and `www.findskills.org`). The published contact is `mail@findskills.org`. Submit nothing until the owner approves, and until a signed-in search by repository path confirms that none of the three is already listed. Then use `/submit` if it exists, or ask the contact how to submit.

Submit each skill as name `<skill>`, canonical path `skills/<skill>/SKILL.md` and the `description` of that file, with these shared fields: repository `https://github.com/jayanez/spec-torque`, license Apache-2.0, category `coding`, tags `spec-driven-development`, `sdd`, `specification-review`, `requirements`.

## Pending, not observable from this repository

- Submission to FindSkills, its review and indexation.
- Appearance on skills.sh and its ranking.
- Signed-in FindSkills search by repository path.
- The 0.4.0 installation check and the shared search measurements after public indexation; record them in the [measurement log](listing-search-measurements.md).
