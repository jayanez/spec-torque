# SpecTorque directory candidates

The candidate ZIP and validation below cover the skills-only route in [#203](https://github.com/jayanez/spec-torque/issues/203) and reuse the canonical skills from [#206](https://github.com/jayanez/spec-torque/issues/206).

## Codex skills-only ZIP

Run `npm ci --ignore-scripts` and `npm run package:codex-skills` with Node.js 22.20 or newer. The archive and SHA-256 file appear in `artifacts/`. The builder reads the product version from the root package manifest and includes the three canonical `SKILL.md` files, the icon, and license notices. The package ID is `spectorque-skills` and the display name is SpecTorque. The full [Codex integration](../integrations/codex/README.md) provides the viewer and local engine.

The listing copy follows the shared text in the [listing kit](listing-kit.md); this change keeps it local to the two Codex manifests until the shared listing content has merged. The ZIP provides English listing copy and Spanish translation metadata. OpenAI retains imported translations but does not yet show them. Check which text the portal and directory display when the candidate is submitted.

Run `npm run verify:codex-skills` on the built ZIP. It reads the archive itself, not its inputs, and fails unless:

- the entries are exactly the manifest, `LICENSE`, `NOTICE`, the icon and the three skills, so a viewer, runtime, MCP configuration or `.app.json` cannot enter;
- the manifest declares no `apps`, `hooks` or `mcpServers` (the public portal excludes packages with them), no onboarding skill and no reviewer credentials;
- the logo and composer icon exist in the ZIP as square PNGs of at least 128 px, and the listing has a category, capabilities, support and privacy links, and at most three starter prompts of 128 characters;
- each translation has a one-line subtitle of at most 30 characters and a description of at most 4,000 characters, and an `es-ES` entry exists;
- each skill matches the canonical skill apart from line endings, names itself, states in `compatibility` what needs the full installation, and does not depend on the viewer or on package files outside the ZIP;
- the `.sha256` file matches.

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

Run `npm run package:claude`, then `npm run verify:claude-package`. The verifier reads the ZIP (or, given a path, the extracted folder) and fails unless every file the manifest, MCP configuration and hooks module name is inside it: the icon, the three canonical skills, the engine entry the MCP server starts, the Mods hooks module and each file it imports, the pane's presentation module and CLI, the workbench and the notices. It also checks that the catalog entry names this plugin, repeats its display name and version, and that every catalog tag is also a plugin keyword. When the `claude` CLI is installed it extracts the bundle and runs `claude plugin validate --profile directory --strict` on it, and says so when it cannot; `--require-claude` turns that skip into a failure. The checks and release workflows do not install `claude`, so they run the content checks only; run the verifier on a machine with `claude` before submitting, and record that run. The Claude catalog entry sets `displayName`, `category` and `tags`; the icon, documentation, support and privacy links live in `plugin.json`, because the directory reads them there and `claude plugin validate` reports them as unknown in a catalog entry.

A source tag alone does not include the generated engine, the pane's presentation module or the workbench, because they are not committed. Prepare a public tag whose tree contains the extracted bundle as a folder, check that folder out and run `node scripts/verify-claude-package.mjs <folder>` from a SpecTorque checkout, then give Anthropic that exact tag and folder. Record the package digest and tag commit before checking the portal. See the [Claude submission guide](https://claude.com/docs/plugins/submit).

Track local packaging, client verification, portal upload and public availability as separate observations.

## Observation states

| Step | Codex skills ZIP | Claude bundle |
|---|---|---|
| Built and content-validated locally | Observed for 0.3.2 development builds (`verify:codex-skills`) | Observed for 0.3.2 development builds (`verify:claude-package`, `claude plugin validate`) |
| Installed through a real client catalog | Observed on 5 December 2026 (below); not repeated for 0.4.0 | Observed on 5 December 2026 (below); not repeated for 0.4.0 |
| Listing shown in a desktop client (screenshot) | Not observed | Not observed |
| Public tag and folder prepared | Not applicable | Not observed |
| Uploaded to the provider portal and portal validation | Not observed | Not observed |
| Provider review decision | Not observed | Not observed |
| Public availability in the directory | Not observed | Not observed |

External submission, review and publication are maintainer actions. Record each only after seeing it, with its date and the artifact digest.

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
