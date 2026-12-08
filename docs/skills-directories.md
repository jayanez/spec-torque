# Portable skills: installation and directory listings

For [#206](https://github.com/jayanez/spec-torque/issues/206). The three canonical skills are `spec-author`, `spec-review` and `spec-refine`, in [`skills/`](../skills). Their names and paths do not change. The [Agent Skills specification](https://agentskills.io/specification) governs the frontmatter: `name` equals the directory, `description` has at most 1024 characters and says what the skill does and when to use it, and `compatibility` has at most 500 characters and states the environment. `tests/skills.test.ts` enforces these limits, and also checks that each description carries an English and a Spanish request, and that the compatibility text separates user-provided documents from the installation. [Packaging](../scripts/package-integrations.mjs) fails if any host copy under `integrations/` differs from the canonical file. Generated copies are never edited by hand.

Español: [Skills portables](es.md#skills-portables).

## What works where

| Skill | With user-provided documents (no installation) | Needs the SpecTorque installation (Node.js 22.20+) |
|---|---|---|
| `spec-author` | Drafts a spec, plan and tasks in the conversation from a brief, notes or documents. Unconfirmed behavior stays an open question. | The guided builder (`create_specs`, `spectorque create`): drafting against an existing feature with its ID families and next folder number. |
| `spec-review` | A qualitative review of the supplied text, citing quote or line. It reports no engine scores. | The forty-practice engine review, scopes (feature, folder, `--changed`, `--all`) and change verification (`verify_changes`). |
| `spec-refine` | Before-and-after wording for a supplied excerpt, labeled an assistant comparison without engine validation. | Findings, source hashes, proposal validation (`propose_refinement`) and guarded edits through the pane or workbench. |

Example requests, as written in each skill:

| Skill | English | Español |
|---|---|---|
| `spec-author` | “Draft requirements for room booking from these notes.” | «Redacta la especificación de reservas a partir de estas notas.» |
| `spec-review` | “Review this booking spec for testable acceptance criteria.” | «Revisa estos requisitos de reserva e indica qué criterios de aceptación faltan.» |
| `spec-refine` | “Clarify FR-001 from this excerpt and keep its MUST.” | «Propón una mejora para RF-001 y conserva el identificador y la obligación.» |

## Install with the skills CLI

```bash
npx skills add jayanez/spec-torque --skill spec-author spec-review spec-refine
```

Without `--skill`, the CLI lists four skills. The fourth, `typescript-design-patterns`, is a contributor skill under `.agents/skills/` and is not part of SpecTorque. The packaged host plugins (Claude Code, Codex, Pi) already carry the three skills; use the CLI for hosts without a plugin.

## Isolated verification

Run it with a throwaway home and project, so the CLI reads no profile and writes no lock file outside them. `DISABLE_TELEMETRY=1` keeps this check out of the public installation counts, which rankings use.

```bash
scratch="$(mktemp -d)" && mkdir "$scratch/home" "$scratch/project" && cd "$scratch/project" && git init -q .
export HOME="$scratch/home" XDG_CONFIG_HOME="$scratch/home/.config" XDG_CACHE_HOME="$scratch/home/.cache" DISABLE_TELEMETRY=1 DO_NOT_TRACK=1
npx skills@1.10.1 add jayanez/spec-torque --skill spec-author spec-review spec-refine -a codex claude-code -y
for n in spec-author spec-review spec-refine; do cmp ".agents/skills/$n/SKILL.md" "<checkout>/skills/$n/SKILL.md"; done
```

Observed on 8 December 2026 (skills CLI 1.10.1, Node.js 22.20.0, macOS, `DISABLE_TELEMETRY=1` and `DO_NOT_TRACK=1`, fresh `HOME`):

| Source | Result |
|---|---|
| `jayanez/spec-torque` at `develop` `b8c4533` (the revision before these changes) | The CLI listed the three skills plus `typescript-design-patterns`, installed the three into `.agents/skills/` for Codex, and each `SKILL.md` equals `develop` byte for byte. |
| This branch's checkout as a local source | The CLI installed the three into `.agents/skills/` (Codex) and linked them into `.claude/skills/` (Claude Code). Each file equals `skills/<name>/SKILL.md` byte for byte. |

The installation of the 0.4.0 revision from GitHub is pending until this change reaches `develop` and the release is tagged. Repeat the commands above then, with the final `cmp` against that revision.

## Listing status

Status as of 8 December 2026 (13:00 Europe/Madrid, signed out). Submission, indexation and review times are outside this repository's control. Nothing below is claimed as listed.

| Directory | Skill | Listing URL | Status | Baseline search result |
|---|---|---|---|---|
| skills.sh | `spec-author` | `https://www.skills.sh/jayanez/spec-torque/spec-author` | Not listed. The page answers HTTP 200 but its content says the skill “isn't available in this repository”; the same page appears for a nonexistent name. Indexation by skills.sh is pending. | [100 read, none from `jayanez/spec-torque`](https://www.skills.sh/api/search?q=spec-author) |
| skills.sh | `spec-review` | `https://www.skills.sh/jayanez/spec-torque/spec-review` | Not listed, as above. | [100 read, none from `jayanez/spec-torque`](https://www.skills.sh/api/search?q=spec-review) |
| skills.sh | `spec-refine` | `https://www.skills.sh/jayanez/spec-torque/spec-refine` | Not listed, as above. | [33 read, none from `jayanez/spec-torque`](https://www.skills.sh/api/search?q=spec-refine) |
| skills.sh | repository | `https://www.skills.sh/jayanez/spec-torque` (HTTP 404) | Not listed. | [`jayanez/spec-torque`: 0 returned](https://www.skills.sh/api/search?q=jayanez%2Fspec-torque); [`SpecTorque`: 0 returned](https://www.skills.sh/api/search?q=SpecTorque) |
| FindSkills | all three | None | Not found by name. Anonymous results omit author and URL, so a canonical-path match could not be excluded. The anonymous quota ended after six queries (HTTP 401 `registration_required`). A signed-in search by path is pending. Not submitted. | [`SpecTorque`: 0 returned](https://findskills.org/api/v1/search?q=SpecTorque&limit=10); `spec-author` returned 61 and `spec-review` 198, and the ids of the first ten of each include no `spec-author`, `spec-review` or `spectorque` id (names and sources were not read); `spec-torque` returned one unrelated server. Queries `spec-refine`, `jayanez/spec-torque` and `spectorque` hit the quota. |

skills.sh builds its index from installations made with telemetry on. The listing therefore follows genuine use, and this repository's verification installs, run with telemetry off, will not create it.

## FindSkills entries (prepared, not submitted)

The [terms](https://findskills.org/terms/) cite a `/submit` page, which still answers HTTP 404 (checked 8 December 2026 on `findskills.org` and `www.findskills.org`). The published contact is `mail@findskills.org`. Submit nothing until the owner approves, and until a signed-in search by repository path confirms that none of the three is already listed. Then use `/submit` if it exists, or ask the contact how to submit.

All three entries share these fields: repository `https://github.com/jayanez/spec-torque`, license Apache-2.0, category `coding`, tags `spec-driven-development`, `sdd`, `specification-review`, `requirements`.

| Name | Canonical path | Description to submit |
|---|---|---|
| `spec-author` | `skills/spec-author/SKILL.md` | The skill's `description` field. |
| `spec-review` | `skills/spec-review/SKILL.md` | The skill's `description` field. |
| `spec-refine` | `skills/spec-refine/SKILL.md` | The skill's `description` field. |

## Pending, not observable from this repository

- Submission to FindSkills, its review and indexation.
- Appearance on skills.sh and its ranking.
- Signed-in FindSkills search by repository path.
- The 0.4.0 installation check and the shared search measurements after public indexation; record them in the [measurement log](listing-search-measurements.md).
