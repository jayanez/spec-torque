# 98b: engine message codes (design)

Status: implemented on the 98b branch (stacked on #153), with the maintainer's answers: schema 1.1 with `ENGINE_VERSION` unchanged; `<practiceId>.<slug>` and `reason.*` as a versioned public contract; builder text byte-identical; `language` for `export_report` stays CLI-only; both catalogs in every bundle. Not merged before 2026-12-12 (#154).

Original status: proposed, not implemented. This is part b of [#98](https://github.com/jayanez/spec-torque/issues/98). Part a landed in [#139](https://github.com/jayanez/spec-torque/pull/139): typed EN/ES UI catalogs in `src/locales/*.json`, read through `src/core/i18n.ts`. The error banners landed in [#148](https://github.com/jayanez/spec-torque/pull/148). Engine-impacting work is scheduled after the stable release on 2026-12-11. This document was prepared before that date, so nothing in it is merged.

Written against `develop` at `ea001ef` (engine `0.1.21`, rubric `epic-heuristic-1`, schema `1.0`).

## Goal and non-goals

**Goal.** The engine emits a stable `code` and `params` for every message it produces. Hosts can then show findings, practice reasons, suggestions, decision cards and the Markdown report in Spanish without parsing English text. The English text stays canonical and byte-identical.

**Non-goals.**
- No rule changes and no score changes. Predictions do not move.
- No translation of user or document text: evidence, artifact names, non-applicability reasons and builder answers.
- No language option in analysis.
- No change to the badge, to model prompts (`refinementPrompt`, the exported refinement-context file), or to thrown analysis-limit errors. See [Not covered](#not-covered).

## 1. Message codes

### Naming scheme

| Kind | Wire code | Catalog keys (`src/locales/<locale>.json`) | Params |
|---|---|---|---|
| Finding | `<practiceId>.<kebab-slug>`, e.g. `I2.3.undefined-reference` | `finding.<code>.message`, `finding.<code>.suggestion` | One set, shared by message and suggestion |
| Practice reason | `reason.<kebab-slug>` | `<code>` | Per code |
| Practice suggestion | the practice id (no new field) | `fix.<practiceId>` | none |
| Practice / dimension title | the id (no new field) | `practice.<id>` and `dimension.<id>`, as today (98a) | none |
| Report and presentation text | not on the wire | `report.*`, `presentation.*` | Per key |
| Builder documents | not on the wire | `document.*` | Per key |
| Clarification text | the existing `focus` | `clarify.question.<focus>`, `clarify.reason.<focus>` | none |

The practice id prefix keeps a finding code readable in JSON. It also groups the code under its practice in the catalog. A dotted id nests the same way `practice.E1.1` does today, so `finding.E1.2.unbounded-wording.message` is `finding → E1 → 2 → unbounded-wording → message`. That cannot collide with the `practice.*` leaves.

One finding code covers the message and the suggestion. They always change together, and `I2.3.opposite-obligations` needs the same params in both.

### Findings (`src/core/analyze.ts`, the `add(...)` calls)

| Code | Severity | Params | English message (canonical) | English suggestion (canonical) |
|---|---|---|---|---|
| `E1.2.unbounded-wording` | warning | `term`: the matched text, original case | `Unbounded wording: “{{term}}”.` | `Specify observable behavior and its conditions. Ask for any missing limit.` |
| `E1.3.pronoun-subject` | warning | none | `The subject depends on a pronoun.` | `Name the responsible actor or component.` |
| `I1.2.missing-identifier` | warning | none | `Requirement has no stable identifier.` | `Assign a stable requirement ID and reference it from tasks.` |
| `E2.1.compound-obligation` | warning | none | `This statement may contain independent obligations.` | `Check whether the obligations can fail independently; split them if so.` |
| `I1.2.duplicate-identifier` | error | `id`: the second definition's ID as written (`definingId` group 1, **not** uppercased) | `Duplicate requirement identifier {{id}}.` | `Give distinct obligations distinct IDs within this feature.` |
| `I2.3.undefined-reference` | error | `id`: the reference, uppercased | `Reference {{id}} has no definition in the supplied specs.` | `Correct the reference or include the defining specification.` |
| `I2.3.opposite-obligations` | error | `path`, `line`: the earlier obligation | `Opposite obligations describe the same behavior.` | `Resolve the conflict with {{path}}:{{line}}.` |

These are all seven `add(...)` sites in `analyze.ts`. The param values are exactly the substrings interpolated today. That is what keeps rendering byte-identical: `term` keeps its source case, and `id` is uppercased only for `undefined-reference`.

### Practice reasons (`src/core/analyze.ts`, `PracticeResult.reason`)

| Code | Chosen when | Params | English text (canonical) |
|---|---|---|---|
| `reason.not-applicable` | the caller marked the practice not applicable | `reason`: the caller's text | `{{reason}}` (the same value in every locale: user text is never translated) |
| `reason.select-one-feature` | several features, companion practice (unknown) | none | `Select one feature to assess companion-document completeness and cross-artifact consistency.` |
| `reason.missing-roles` | a required role is absent, or nothing is active (unknown) | `roles`: a list of `Role` ids | `Not assessed: supply {{roles}} artifacts.` |
| `reason.check-satisfied` | a special check returned `supported` | none | `The deterministic check is satisfied; semantic review may still find gaps.` |
| `reason.signals-found` | otherwise, when the check returned any hits | none | `Textual signals found. Presence does not establish completeness or correctness.` |
| `reason.no-evidence` | otherwise | none | `No evidence found by this check in the supplied artifacts.` |
| `reason.unrecognized-requirements` | added by engine 0.1.38 ([H366](../precision-h366.md)): C1.3 has hits, is not `supported`, and specification requirement lines or headings carry, in their defining position, IDs in no recognized form | `count`: the number of distinct IDs; `ids`: the first five, sorted, joined with `, ` | `Identifiers in no recognized form (FR, NFR, REQ, R, RF or RNF and a number) on requirement lines or headings: {{count}} (up to five shown: {{ids}}). Whether tasks reach them cannot be established; if they are requirements, use one of those forms.` |
| `reason.uncited-success-criteria` | added by engine 0.1.40 ([H429](../precision-h429.md)): C1.3 has hits, is not `supported`, no ID is in an unrecognized form, and success criteria (`SC-` and digits) with a normative modal are cited by no tasks line | `count`: the number of distinct IDs; `ids`: the first five, sorted, joined with `, ` | `Success criteria with a normative modal that no task cites: {{count}} (up to five shown: {{ids}}). Cite them in the tasks that meet or verify them.` |
| `reason.unresolved-kiro-references` | added by engine 0.1.41 ([H367](../precision-h367.md)): C1.3 or C2.3 is not `supported` and a part of a Kiro annotation is unresolved, with or without hits; for C1.3 with hits, only when neither of the two codes above applies | `count`: the number of distinct parts; `ids`: the first five in line order, each cut to 40 code points with other characters than letters, digits, spaces and `.-–_` shown as `?`, joined with `, ` | `Kiro requirement references that SpecTorque could not match to a single criterion or to a task: {{count}} (up to five shown: {{ids}}). Check that they exist, and write each number in full, for example 1.2, 1.3.` |
| `reason.unread-kiro-criteria` | added by engine 0.1.41 ([H367](../precision-h367.md)): C1.3 has hits, is not `supported`, no code above applies and some acceptance criteria could not be read | as above, the names (`Requirement 2`) in numeric order, then criteria headings outside a requirement in line order | `Requirements whose acceptance criteria could not be read in full: {{count}} (up to five shown: {{ids}}). Number them under one Acceptance Criteria heading.` |
| `reason.uncited-kiro-criteria` | added by engine 0.1.41 ([H367](../precision-h367.md)): C1.3 has hits, is not `supported`, no code above applies and some Kiro criteria are cited by no task | as above, the criteria (`1.2`) in numeric order | `Acceptance criteria that no task cites: {{count}} (up to five shown: {{ids}}). Cite them in the tasks that implement them.` |

The codes up to `reason.no-evidence` follow the hits, not the status, exactly as `analyze.ts` does today. C1.2, for example, returns `missing` with hits when there are no spec requirements, and its reason is `reason.signals-found`. The implementation must keep that selection rule and must not derive the code from the status.

`roles` is the only list param. One `render(locale, code, params)` function, used both by the engine for the stored English and by presentation, formats it before calling `t`: it renders each id through the existing `role.*` labels and joins them with `', '`. The English `role.*` values equal the ids (`spec`, `plan`, `tasks`, `instructions`, `context`), so English output is unchanged. Spanish gets `especificación, tareas`. Passing the array straight to `t` would not work: `t` uses `String(value)`, which gives `plan,tasks` without the space. A golden case with two missing roles guards this.

The `|| 'source'` fallback in today's `missingRoles.join(', ') || 'source'` is unreachable. With no active artifacts, the role set is empty, so `missingRoles` equals `def.roles`, which is never empty. The implementation should drop the fallback, and a test should pin the empty-scope reason.

### Practice suggestions and titles (`src/core/catalog.ts`)

Every `PracticeDefinition.fix` (40 entries) moves to `fix.<id>` in `en.json`. `catalog.ts` keeps `fix` as the canonical English, read from the catalog. `PracticeResult.suggestion` keeps the same bytes. Titles already have `practice.<id>`, and `tests/i18n.test.ts` already asserts that the English titles equal `PracticeDefinition.title`. The same equality assertion is added for `fix`. `DIMENSIONS` titles keep their existing `dimension.<id>` keys. No new wire field is needed: the practice id already is the code.

### Decision cards

Two kinds of card exist.

1. **Open decision card (workbench).** `src/web/App.tsx` builds a synthetic `Finding` for each `assessment.decisions` entry, with English literals: `Unresolved product decision` and `Record the explicit product decision. Use the source editor to enter new approved values.` These move to a finding code `P2.5.open-decision`, which has no params. A presentation helper `decisionFinding(evidence, index)` builds the synthetic finding. It carries the code, and its message and suggestion are rendered in English. The engine does not emit this finding, so `assessment.findings` is unchanged. The card renders through `presentation(locale)`. `ReviewPanel` passes `finding.suggestion` as the `PatchProposal.reason`, so a proposal records the canonical English whatever the view language.
2. **Clarification card (`src/core/clarify.ts`).** It is already bilingual. The `reasons`, `questions` and `disappearanceQuestion` tuples, and the inline `'The cited evidence leaves this decision open.'` / `'La evidencia deja esta decisión abierta.'`, move to `clarify.reason.<focus>`, `clarify.reason.open`, `clarify.question.<focus>` and `clarify.question.disappearance`. `clarifyE12(…, language)` keeps its signature. It returns the same bytes for both `en` and `es`. The `focus` field already acts as the code.

   `clarify.ts` also parses the finding text with `/^Unbounded wording: “([^”]+)”\.$/`. After 98b it reads `finding.params.term` when `finding.code === 'E1.2.unbounded-wording'`. The cue it derives, lowercased, is the same string.

### Markdown report (`src/core/report.ts`)

Every fixed string in `markdownReport` moves to `report.*`:
- the title;
- the `Revision:`, `Engine: · Rubric:` and `Score:` lines (both the `incomplete (n/10 dimensions assessed)` and the `x/30 · highest reachable for this scope: r` forms);
- the disclaimer paragraph;
- the `## Dimensions`, `## Practices`, `## Findings` and `## Open decisions` headings;
- `not assessed`, `Next:`, and the no-markers sentence.

Two English values are record identifiers, not labels:
- `### {id} {title} — {status}` prints `p.status` (`not_applicable`);
- the findings list prints `**{severity}**`.

The `status.*` labels are display text (`not applicable`), so reusing them would change the English bytes. The report gets its own `report.status.<id>` and `report.severity.<id>` groups. Their English values equal the ids, and the Spanish values are the translated labels.

Dimension and practice titles render through `dimension.*` / `practice.*`. Reasons, suggestions and finding messages render from their codes. Evidence text, paths and the assessment name are printed verbatim. The trailing-whitespace trim (#126) still runs last.

### Presentation text (`src/core/presentation.ts`, `src/integration.ts`)

`DISCLAIMER`, `LABELS`, `replacementLabel` and the `scoreText` / `summaryLine` / `findingCard` / `workbenchLine` fragments move to `presentation.*`. That includes `Incomplete assessment`, `highest reachable`, `finding(s)`, `open decision(s)` (as `_one` / `_other` plurals), `engine`, `Finding {{n}} of {{total}}`, `Evidence:`, `Fix:` and `opens on`. The same applies to `dimensionLines` and its `not assessed` in `src/integration.ts`.

The Spanish values start from the strings that `integrations/codex/spanish.ts` produces today. Codex's Spanish output therefore does not change when `spanishLine` is deleted.

### Wire shape

```ts
// src/core/types.ts (additive)
export type FindingCode = /* derived from the keys of en.json `finding`, as MessageKey is */;
export type ReasonCode = /* derived from en.json `reason` */;
export type MessageParams = Record<string, string | number | readonly Role[]>;
export interface Finding { /* … */ code: FindingCode; params: MessageParams; message: string; suggestion: string }
export interface PracticeResult { /* … */ reasonCode: ReasonCode; reasonParams: MessageParams; reason: string; suggestion: string }
```

`add(code, line, params, severity)` replaces `add(practiceId, line, message, suggestion, severity)`. `practiceId` is derived from the code prefix. A finding therefore cannot be created without a code, and the type allows no literal message. Both new fields are always present: `params` is `{}` when there are none. The text fields stay, so JSON consumers that read `message` see no change.

### Versioning

- **Codes are a public contract**, like practice ids. A released code keeps its meaning and its param names. A rule that needs a different meaning or different params gets a new code. A retired code is never reused, and its catalog entry is deleted with it.
- **The code catalog moves with `ENGINE_VERSION`.** Adding, retiring or changing a code changes findings output, so it gets the same patch bump and [precision-decisions](../precision-decisions.md) entry as any rule change ([releases](../releases.md#versioning-and-releases)). Editing the English text of an existing code is also an engine change: canonical bytes change. A Spanish-only text edit is presentation, and it needs no engine bump.
- **98b itself.** The rules do not change, so predictions and canonical text do not change. Two fields are added to `Finding` and two to `PracticeResult`. The proposal is to bump `schemaVersion` from `'1.0'` to `'1.1'`, since this is the assessment shape. `ENGINE_VERSION` stays at `0.1.21`. See open question Q1.

## 2. Canonical English, byte-identical everywhere

The engine renders the English text from the code at creation time. `message`, `suggestion` and `reason` are `render('en', code, params)`, stored in the assessment as today. There is one English source, `en.json`. `analyze.ts` and `catalog.ts` keep no second copy.

The engine renders through `en.json` only. It is not allowed to fall back. Under `node --test`, the existing strict mode of `i18n.ts` throws on a missing key or param. Outside tests, a missing key would show the key. The `FindingCode` / `ReasonCode` types make that unreachable at compile time.

Rendering through `t` is byte-safe for these templates:
- `{{name}}` replacement uses a callback, so `$` sequences in values are inert. Values are not rescanned, so a value containing `{{x}}` stays literal.
- No code uses a `count` param, so no plural lookup is triggered. Line numbers render with `String(n)`, as template literals do today. (Since engine 0.1.38, `reason.unrecognized-requirements`, since 0.1.40 `reason.uncited-success-criteria` and since 0.1.41 the three `-kiro-` reasons, pass a numeric `count`; they have no plural forms, so the lookup falls back to the base key.)
- The catalogs store the same code points as today's literals, including `“ ” « » — ·`. The equality tests below compare bytes.

Each surface gets the same bytes:

| Surface | English text comes from | Change |
|---|---|---|
| `analyze --json`, MCP `analyze_specs`, the workbench API | the stored `message` / `suggestion` / `reason` | adds `code` / `params` / `reasonCode` / `reasonParams`, and `schemaVersion` (Q1) |
| `report`, MCP `export_report` | `markdownReport(a)`, `locale = 'en'` | none |
| Hosts (`presentation.ts`, `integration.ts`) | `presentation('en')`, which is the existing named exports | none |
| `tests/parity.test.ts` | all of the above | asserts the new fields agree across CLI, MCP, workbench and in-process adapters |

**Why assessment ids do not change.** `Assessment.id` is `contentHash(JSON.stringify(artifacts.map(a => [a.path, a.hash])) + JSON.stringify(options))` (`analyze.ts`). Its only inputs are artifact paths, content hashes and `AnalyzeOptions` (`{ notApplicable? }`). Codes and params are outputs of the same rule evaluation, never inputs. The language is never an analysis option. Locale enters only after `analyze` returns, in `presentation(locale)` and `markdownReport(a, locale)`, so the same set always hashes to the same id. 98b must not add `language` to `AnalyzeOptions`. A test pins `AnalyzeOptions` to `notApplicable`, and checks that one assessment renders to an English and a Spanish report with the same `Revision:` id.

**Older and newer assessments.** An assessment produced before 98b has no `code`. Archived precision comparator engines produce these. An assessment from a later engine, or pasted handoff data, can carry a code this build does not know. In both cases presentation renders the stored `message` / `suggestion` / `reason` verbatim in every locale, without an error, because the record is still valid. It checks that the catalog has the key before calling `t`, so neither the raw key nor a strict-mode throw can appear. A test covers both cases.

## 3. Locale-aware `presentation.ts`

```ts
export function presentation(locale: Language = 'en') {
  return { DISCLAIMER, LABELS, replacementLabel, featureLabel, titleLine, scoreText, summaryLine, dimensionsLine,
           findingCard, findingChoice, findingText, reasonText, suggestionText, decisionFinding, workbenchUrl, workbenchLine };
}
// Back-compatible English exports: every existing import keeps working and keeps its bytes.
export const { DISCLAIMER, LABELS, replacementLabel, featureLabel, /* … */ } = presentation('en');
```

A factory keeps today's positional signatures, for example `findingCard(a, index, evidence?)`, where a trailing optional `locale` would be awkward. It also gives a host one bound object per view. `findingText(f)`, `reasonText(p)` and `suggestionText(p)` render from codes, or return the stored text for a pre-98b record. `presentation.ts` stays browser-safe. It imports `i18n.ts`, so both catalogs are bundled into `dist` and every host runtime. 98a kept them out of the engine bundle. Today the two catalogs are about 30 KB raw. With the 98b groups added they would be roughly 40 to 50 KB raw (an estimate; measure at implementation) (Q5).

How each host picks the locale. 98b wires only the two hosts that already know their language. The others keep `presentation('en')` until their own issue checks the host API through Context7, as `AGENTS.md` requires.

| Host | Locale source | In 98b |
|---|---|---|
| Workbench (`src/web`) | the existing `LanguageToggle` state | Yes: finding list, checklist reason and suggestion, decision cards, review panel suggestion |
| Codex viewer | `hostContext.locale` from `ui/initialize`, else `navigator.language` (already read in `viewer.ts`) | Yes: `presentation(isSpanish ? 'es' : 'en')` replaces `localized()`. `integrations/codex/spanish.ts` and its test are deleted |
| VS Code | `vscode.env.language` | Later. The panel embeds the workbench, which has its own toggle |
| OpenCode, Pi | the host UI locale, if their APIs expose one; otherwise `en` | Later |
| Claude Code pane | `integrations/claude/hooks/text.js` is a hand-kept English copy that the pane uses because it runs the CLI | Later. It stays English. A localized pane would generate the copy at package time instead of hand-keeping a second language |
| CLI terminal summary | none | Stays English. Only `report` takes `--language` |

## 4. `builder.ts` through the catalogs

Later change (#165): the namespace is now `builder.*`, and the Spanish open-question entries are translated. The English `[NEEDS CLARIFICATION: …]` marker stays.

`buildArtifacts` produces specification text that the engine then analyses. Its document strings move to `document.*`: headings, clarification prompts, the open-questions fallback, plan and tasks lines, and the definition of done. They are read with `t(a.language, …)`. The generated `spec.md`, `plan.md` and `tasks.md` must be byte-identical in both languages. A golden test enforces it: `fixtures/builder-en.json` plus an equivalent Spanish answers fixture, with the outputs captured from engine `0.1.21` in the first 98b commit, before any refactor.

The Spanish documents keep today's mixed text, so the catalog reproduces it rather than fixing it:
- every clarification marker is the English `[NEEDS CLARIFICATION: …]`, including the `question()` fallbacks and the plan and tasks placeholders, so the `document.*` values must not use `PENDIENTE DE ACLARAR`;
- the five `unresolved` entry labels are English text in both languages (`Acceptance outcomes`, …);
- `— Plan`, `[Plan](plan.md)` and `Schema: spectorque-1` are the same in both.

Translating them changes generated bytes, though no rule reads the marker's contents. That is Q3, a separate change.

**The Builder banner left over from #147.** `buildArtifacts` throws `es ? 'Indica nombre, objetivo y al menos un comportamiento.' : 'Provide a name, purpose and at least one behavior.'`. The #147 branch (`claude/fix-147-pages-i18n-359434`, not merged at `ea001ef`) works around this in the browser:
- `missingAnswers` in `Builder.tsx` mirrors the check, with key `ui.builder.required`;
- a parity table in `tests/errors.test.ts` keeps the two in step;
- a comment says to remove the copy at 98b.

98b replaces the string with `BuilderError(code: 'missing-answers')`, following the `ArchiveError` / `ScopeError` pattern. Its `.message` is still rendered in `a.language`, so CLI `create` and MCP `create_specs` print the same bytes. `Builder.tsx` maps `BuilderError` to `ui.builder.required` and deletes `missingAnswers`. The parity table becomes a test that `buildArtifacts` throws `BuilderError` for exactly the inputs the table lists. The server's `errorBody` (also #147) sends `reason: code`. If #147 has not merged when 98b starts, 98b depends on it rather than redoing it.

## 5. Opt-in `report --language es`

- CLI: `spectorque report [folder] [--language en|es] [--output report.md]`. The default is `en`. Any other value is a usage error. `analyze`, `--json` and `badge` take no language.
- MCP: `export_report` gains `language: z.enum(['en', 'es']).default('en')`, as `refinement_context` already has. Q4 asks whether to expose it in 98b.
- A Spanish report adds one line under the revision, which the English report does not have: *Informe traducido. El registro canónico es la evaluación JSON (`spectorque analyze --json`), en inglés.*

The JSON assessment is the canonical record. A translated report is a reading aid: it is never parsed back, compared or used as precision evidence.

## 6. Tests that gate 98b

1. **Golden capture first.** The first commit captures, from unchanged engine `0.1.21`:
   - `analyze` JSON, without `createdAt`, for `fixtures/{en-complete,en-draft,es-draft}` and the `fixtures/formats/layouts.json` cases;
   - `markdownReport` for the same sets;
   - `buildArtifacts` outputs for EN and ES answers;
   - the `presentation.ts` lines.

   Every later commit must reproduce them. The only allowed diffs are the new fields and `schemaVersion`.
2. **`tests/i18n.test.ts` extensions.**
   - The existing same-keys, same-placeholders, non-empty and `_other` tests already cover the new groups.
   - The `DYNAMIC` prefixes grow to cover `finding.`, `reason.`, `fix.`, `report.`, `presentation.`, `document.` and `clarify.`. These keys are built from codes, not quoted literals in `src/web`, so they are checked against the engine instead.
   - A code-equality test: the `finding.*` codes equal the codes `analyze.ts` can emit (an exported `FINDING_CODES`), plus `P2.5.open-decision`. The `reason.*` codes equal `REASON_CODES`. `fix.*` equals the `PRACTICES` ids, with each English value equal to `PracticeDefinition.fix`.
   - An English table test: for each code, `render('en', code, sampleParams)` equals the 0.1.21 literal, copied into the test. This catches a catalog edit before the corpus does.
   - Every code renders in `es` with sample params and leaves no `{{`.
   - No `es ?` / `'es'` choice is left in `builder.ts` or `clarify.ts`. This is the 98a lint, extended.
3. **`tests/parity.test.ts`.**
   - CLI `analyze --json`, MCP `analyze_specs`, the workbench and the in-process adapters agree on `code`, `params`, `reasonCode` and `reasonParams`.
   - CLI `report` equals MCP `export_report` in both languages.
   - One assessment renders to EN and ES reports with the same `Revision:` id.
4. **`tests/presentation.test.ts`.**
   - `presentation('en')` equals the named exports for every helper.
   - The Codex Spanish assertions now in that file (`12/30 (máximo alcanzable 20)`, `Evaluación incompleta`, `… · 1 hallazgo · 0 decisiones pendientes · motor …`) are kept against `presentation('es')` before `spanish.ts` is deleted.
   - A pre-98b assessment, with no codes, renders its stored text.
5. **`tests/clarify.test.ts`** passes unchanged in both languages. It also passes with a finding that has a `code` and `params` but a `message` that no longer matches the old regex, which proves the parse is gone.
6. **Corpus and replay.**
   - `npm run corpus:report -- --baseline <pre-98b develop commit> --labels fixtures/calibration/agent-reviews.json` reports **0 prediction changes**.
   - `npm run precision:replay -- synthetic --baseline <pre-98b commit>` and `npm run precision:replay -- scan --baseline <pre-98b commit> --roots <roots.json>` report 0 finding changes. The replay key, `practiceId|path|line|message` (`scripts/precision/replay.ts`), includes the message, so this proves byte-identity across the corpus, not only on the fixtures.
   - Scripts that read English message text keep doing so:
     - keys: `replay.ts`, `scope-judge.ts`, `definitions.ts`, `verification.ts`, `scenario-judge.ts`;
     - prefix checks: `definitions-packet.ts`, `heading-judge.ts`, the `corpus-report.ts` duplicate check;
     - rendering or matching: `rehearsal.ts`, `qualify-codex.mjs`, `qualify-pi.mjs`, `qualify-pi-terminal.mjs`, `pilot-demo.mjs`, `capture-docs.mjs`.

     They keep working because the text is unchanged. Archived comparator engines older than 98b have no codes. A script may switch to codes once every comparator it replays is at or after 98b.
   - `scenario-judge.ts` deep-compares whole practices and assessments, and it treats a `schemaVersion` difference as a violation. Across the 98b boundary, the new fields and the schema version would each count as a change. This only matters for the 98b replay itself, whose comparator is `1.0`. There, the judge ignores `code`, `params`, `reasonCode`, `reasonParams` and `schemaVersion`. Alternatively, the 98b proof relies on message keys alone.
7. **Browser.** The 98a scan of the Spanish view currently allows engine English. It now fails on any finding message, practice reason, suggestion or decision card left in English, across Chromium and WebKit at 375, 768 and 1280.
8. **Release gates.** `npm run check` and `npm run package:integrations`, as `AGENTS.md` requires.

## Order with #94 and #63

98b goes first. It is a no-rule-change engine and schema change, merged after the 2026-12-11 stable release. The two precision issues add or change findings, so both build on it:

- [#94](https://github.com/jayanez/spec-torque/issues/94) (E2.1 on coordinated subjects) narrows when `E2.1.compound-obligation` fires. If it keeps the message, it keeps the code. If it adds a different diagnosis, it adds a new code with EN and ES entries in the same PR.
- [#63](https://github.com/jayanez/spec-torque/issues/63) (E3.3 documented exceptional scenarios) changes E3.3 practice results. It uses the existing `reason.*` codes, or adds one with both locales.

Each then follows the usual precision path: pre-registered hypothesis, replay, `ENGINE_VERSION` bump. With 98b in place, the type system rejects a finding without a code, and `tests/i18n.test.ts` rejects a code without a Spanish entry. If either precision issue has to merge before 98b, its literal messages get converted during the 98b rebase. That costs one table row each, but it reopens the golden capture, so it is not recommended.

Suggested commit sequence inside 98b:
1. golden capture;
2. catalogs and `render`;
3. `analyze.ts` and `catalog.ts` codes, plus types and schema;
4. `report.ts`;
5. `presentation.ts`, the workbench and Codex;
6. `builder.ts`, `BuilderError` and the Builder banner;
7. `clarify.ts`;
8. CLI and MCP `--language`;
9. docs: architecture public contracts, `docs/es.md`, CHANGELOG.

## Not covered

- `badgeSvg` (`incomplete`, `SpecTorque`) stays English: it is an image meant for READMEs.
- `refinementPrompt` and the workbench's exported refinement-context file are model input. They stay English and quote the canonical finding text.
- Thrown engine errors stay English: the analysis limits, unique paths, non-applicability validation, and the `refine.ts` preservation errors. Coding them would follow the #142/#146/#147 error-code pattern in its own issue.

## Open questions for the owner

1. **Q1, versions.** Bump `schemaVersion` to `'1.1'` and keep `ENGINE_VERSION` at `0.1.21`, since no rule changes? Or also bump the engine patch, so that every exported shape change moves the engine too?
2. **Q2, code names.** Is the `<practiceId>.<slug>` scheme and the seven finding slugs above acceptable as a permanent public contract? Is `reason.*` acceptable for practice reasons?
3. **Q3, builder text.** 98b reproduces today's Spanish builder documents byte for byte, including the English open-question entries, `— Plan` and the English marker. Should a later change translate them, which changes generated documents but no findings? Or should they stay as they are?
4. **Q4, MCP.** Should `export_report` get the optional `language` in 98b, matching the CLI, or only the CLI?
5. **Q5, bundle.** Is it acceptable that `dist` and every host runtime ship both locale catalogs (about 30 KB raw today, an estimated 40–50 KB with the 98b groups), since `presentation.ts` and `builder.ts` need them?
