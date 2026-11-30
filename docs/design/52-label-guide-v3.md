# Label guide v3: requirement blocks (#52, route 1) — draft

Tracking: [#52](https://github.com/jayanez/spec-torque/issues/52). Wave plan:
[#154](https://github.com/jayanez/spec-torque/issues/154), W5.

**Status: draft, 2026-11-30. Not approved, nothing labeled.** The owner fixes the unit and
approves v3 before any packet is built. Until then this page changes freely; after approval,
changes need a dated amendment. Open points for the owner are marked **[O-n]** and collected at
the end. The error budgets that use these labels are in
[52-error-budgets.md](52-error-budgets.md).

This guide replaces [label guide v2](../requirement-classification.md#label-guide-v2) only for the
route-1 spike: block-level deterministic admission, time-boxed, one attempt on T2/T2b (owner
decision, 2026-11-30, entry condition 1 of #52). v2 stays the guide of record for every line-level
result already published (DEV, T1, H3, H4, H52c-a).

## What changes from v2

| | v2 | v3 |
|---|---|---|
| Unit | one physical line | one **block** (below) |
| Labels | `requirement`, `acceptance`, `other`, `unknown` | unchanged |
| Context | heading chain and two lines on each side | heading chain, the parent block's first line, and one block on each side **[O-3]** |
| Definitions | not labeled | not labeled, and explicitly **independent of the label** (rule D) |
| Scenario steps with a modal | `requirement` | unchanged, with the H52c-a cases settled (rules S1–S3) |

## The unit: a block

A block is built over the engine's H5a units (`src/core/analyze.ts`, `linesOf`): a list item or a
paragraph together with its hard-wrapped continuation lines. v3 groups them as follows.

| Block | Made of | First line |
|---|---|---|
| **Heading block** | A heading and the paragraph units directly under it, up to the first list item, table, fence or next heading | the heading |
| **Item block** | One list item and its continuation lines. Nested items are **not** part of it: each nested item is its own item block | the item's marker line |
| **Paragraph block** | One paragraph unit that is not directly under a heading (for example, after a list) | the paragraph's first line |
| **Row block** | One table row. Header and delimiter rows are not blocks | the row |

Not blocks, never labeled: fenced code, blockquotes, HTML comments, thematic breaks and blank
lines (as in v2 and H3 rule 1).

**[O-1] The owner fixes the unit.** The table above is the proposal. The alternatives the owner
may prefer instead:
- a heading block that also contains its list items (one label per section): fewer items, but one
  wrong line makes the whole section wrong, and nested-ID inheritance becomes invisible;
- row blocks dropped from the unit (table rows stay `other` by construction): simpler, but table
  rows were a known recall miss of H3 and H4, and route 1 would then be scoped to exclude them.

### Nested items inherit the parent's ID

A nested item without an ID of its own carries the defining ID of the nearest enclosing item block
or heading block that has one. The labeler sees that ID in the packet (the parent's first line is
part of the context). Inheritance is a property of the unit, not a label: labelers do not judge it.

Why: 27% of the public candidate lines in the #52 counterfactual are nested sub-items. Without
inheritance, each one that is labeled `requirement` and admitted adds an I1.2 "no stable
identifier" warning, which is the noise that dominated that counterfactual.

### Rule D: definitions are independent of admission

Whether an ID is **defined** is decided by the defining-position rule (H3a: first on the line after
an optional heading marker, list marker, task checkbox and bold or code markup; never in a table
cell), not by the block's label. A block labeled `other` that starts with `- **REQ-003**:` still
defines `REQ-003`. Labelers never label definitions, and the packet does not ask about them.

Why: in H52b, 52 group-infixed references became undefined-reference errors because their
defining lines were not admitted; in the #52 counterfactual, removing wrongly admitted lines also
removed the definitions on them and added I2.3 errors. #122's line-level definition rule is assumed
as it stands on `develop` (entry condition 5 of #52) **[O-6]**.

## Labels

Judge the block's own text (the heading or item and its continuation lines), using its context.
Child blocks are labeled separately. Give a one-line reason grounded in the supplied text.

- `requirement`: the document itself imposes an obligation, constraint or rule on the product, in
  any wording.
- `acceptance`: an acceptance scenario step or a success criterion that imposes no obligation of
  its own.
- `other`: prose, rationale, a question, a change-log entry, a cross-reference, a template, or a
  mention or quote of a modal word or ID.
- `unknown`: the block and its context do not settle the label. Adjudicated `unknown` counts as an
  error in the gate, as in v2.

## Rules with examples

Each rule has an English and a Spanish example of the same construct. Examples marked *(#52)* or
*(H52c-a)* come from those records; the others are constructed for this guide.

### R1. Any wording can state a requirement (from v2)

| EN | ES | Label |
|---|---|---|
| `- No schema change to the events table.` | `- Ningún cambio de esquema en la tabla de eventos.` | `requirement` |
| `- Reuse the existing session token exactly.` *(#52)* | `- Reutilizar exactamente el token de sesión existente.` | `requirement` |
| `The system will keep the change history.` | `EL SISTEMA guardará el historial de cambios.` *(v2)* | `requirement` |
| `The system can detect duplicate entries.` (under Requirements) *(v2)* | `El sistema puede detectar entradas duplicadas.` (bajo Requisitos) | `requirement` |

### R2. A heading block is labeled by its title and the text directly under it

```md
### REQ-001 — Keep the export a draft until it is adopted
```
```md
### REQ-001 — Mantener la exportación como borrador hasta que se adopte
```
`requirement`: the title states the rule *(#52, pilot re-triage)*. A title that only names a topic
(`### REQ-002 — Export formats`, `### REQ-002 — Formatos de exportación`) with no text under it
that states a rule is `other`; its item blocks are labeled on their own. A heading without a family
ID (`### Requirement 1`, `### Requisito 1`) follows the same test: the ID is not what makes it a
requirement.

### R3. Nested items are labeled on their own and inherit the parent's ID

```md
- REQ-004: Exports MUST use one of these formats:
  - PDF with embedded fonts.
  - CSV in UTF-8.
```
```md
- REQ-004: Las exportaciones DEBEN usar uno de estos formatos:
  - PDF con fuentes incrustadas.
  - CSV en UTF-8.
```
The parent item and each nested item are `requirement`. Each nested item carries `REQ-004`. A
noun-phrase bullet under a requirements heading or a requirement item is a `requirement` when it
completes the rule (here, an allowed format); it is `other` when it is commentary
(`  - See the export ADR.`, `  - Ver el ADR de exportación.`).

### R4. Continuation lines belong to their item

```md
- FR-010: The service MUST retry a failed upload up to three times
  before it reports the failure to the operator.
```
```md
- FR-010: El servicio DEBE reintentar una subida fallida hasta tres veces
  antes de informar del fallo al operador.
```
One block, `requirement`. The second line is not labeled on its own.

### R5. Tables: one label per row; rows never define

| Row (EN) | Row (ES) | Label |
|---|---|---|
| `\| NFR-002 \| Response under 200 ms at p95 \|` under Non-functional requirements | `\| NFR-002 \| Respuesta por debajo de 200 ms en p95 \|` bajo Requisitos no funcionales | `requirement` |
| `\| FR-001 \| US-2 \| T-004 \|` (traceability) | the same row under `Trazabilidad` | `other` |

A row labeled `requirement` still defines nothing (H3a; rule D).

### R6. Questions, change logs, cross-references and mentions are `other` (from v2)

| EN | ES |
|---|---|
| `See FR-003 for the full rule.` | `Ver FR-003 para la regla completa.` |
| `C-2: Does this apply to guests?` | `C-2: ¿Aplica a invitados?` *(v2)* |
| `Changed MUST to SHOULD in FR-004.` | `Se cambió DEBE por DEBERÍA en FR-004.` |
| `The word "MUST" is reserved.` | `La palabra "DEBE" está reservada.` |

A block that states its own rule and also quotes an example is a `requirement`.

## Scenario steps (H52c-a cases)

Scenario steps are `GIVEN`/`WHEN`/`THEN` and `DADO`/`CUANDO`/`ENTONCES` lines. v2's decision
stands: a step that imposes an obligation through a normative modal is `requirement`; a step
without one is `acceptance`.

### S1 (case a). The label does not depend on the step's form

A step's label is the same whether it is a plain bullet, a bold keyword or a numbered item, and
whether or not it cites an ID. An ID cited in a step is a reference, not an obligation.

| Form | EN | ES | Label |
|---|---|---|---|
| plain, ID, no modal | `- THEN REQ-007 the export is marked draft` | `- ENTONCES REQ-007 la exportación queda como borrador` | `acceptance` |
| bold | `- **THEN** REQ-007 the export is marked draft` | `- **ENTONCES** REQ-007 la exportación queda como borrador` | `acceptance` |
| numbered | `1. THEN REQ-007 the export is marked draft` | `1. ENTONCES REQ-007 la exportación queda como borrador` | `acceptance` |
| any form, modal | `- **THEN** the export MUST be marked draft` | `1. ENTONCES la exportación DEBE quedar como borrador` | `requirement` |

Engine 0.1.21 treats these forms differently: the plain step with an ID and no modal is excluded,
while its bold or numbered form is admitted by the ID (the inconsistency recorded under H52c-a).
The guide does not follow the engine; the gate measures the difference.

**[O-4]** A step whose ID is in a defining position (`- REQ-007: THEN the export is marked draft`)
is labeled `acceptance` under S1 and, by rule D, still defines `REQ-007`. The owner confirms this.

### S2 (case b). Permissive or descriptive modals: decided by role, never by letter case

A modal in a step makes it a `requirement` only when it binds the product (the system, a
component or a responsible party the spec governs) to the step's outcome. A modal that describes
an option, a precondition, a quotation or a template slot does not. **Letter case never decides**:
the pilot writes 5 of its 6 modal steps with a lowercase `must`, and in the public sample 13 of 320
are lowercase mandatory (H52c-a follow-ups in #52).

| Case | EN | ES | Label |
|---|---|---|---|
| lowercase mandatory | `- THEN the export must be marked draft` | `- ENTONCES la exportación debe quedar como borrador` | `requirement` |
| permission granted by the product | `- THEN the system MAY offer a retry` | `- ENTONCES el sistema PUEDE ofrecer un reintento` | `requirement` **[O-5]** |
| option open to a user, described | `- THEN the user may retry later` | `- ENTONCES el usuario puede reintentar más tarde` | `acceptance` |
| modal in the precondition clause *(H52c-a)* | `- WHEN a user MUST re-authenticate, THEN the session is closed` | `- CUANDO un usuario DEBE volver a autenticarse, ENTONCES se cierra la sesión` | `acceptance` |
| quoted modal *(H52c-a)* | `- THEN the banner reads "Changes MUST be saved"` | `- ENTONCES el aviso dice "Los cambios DEBEN guardarse"` | `acceptance` |
| template *(H52c-a)* | `- THEN [outcome] SHOULD [result]` | `- ENTONCES [resultado] DEBERÍA [efecto]` | `other` |
| purpose statement | `- THEN the user should understand why` | `- ENTONCES el usuario debería entender por qué` | `acceptance` |

In H52c-a's blind review, 4 of 100 sampled entering lines failed; 2 of them were permissive or
descriptive (a `MAY` permission and a purpose statement). S2 states how such steps are labeled so
that the two labelers do not resolve them differently.

**[O-5]** v2 does not say whether a permission the product grants ("the system MAY offer a retry")
is a requirement. The E1.4 proposition in [corpus labeling](../corpus-labeling.md) counts "a normative
obligation, recommendation or permission as a requirement". H52c-a's labelers agreed `negative` on
a `MAY` permission. The proposal follows the E1.4 proposition when the product is the subject, and
`acceptance` when a user's option is only described. The owner decides.

### S3 (case c). `AND`, `BUT` and `Y` steps: labeled, and recorded as a limit

`AND`/`BUT`/`Y` steps (and `+` items) are labeled like the step they continue: `requirement` with a
binding modal, `acceptance` otherwise.

| EN | ES | Label |
|---|---|---|
| `- AND the system MUST notify the owner` | `- Y el sistema DEBE notificar al propietario` | `requirement` |
| `- AND the owner is notified` | `- Y se notifica al propietario` | `acceptance` |
| `- BUT the draft is kept` | `- PERO se conserva el borrador` | `acceptance` |

**Limit, recorded rather than fixed.** The engine has never treated these forms as scenario lines:
it admits them like any other line, by a modal or an ID. Widening the step forms changes 0 public
features and 1 pilot feature (#52), so route 1 does not change them. Their labels are kept so the
gate can report how the limit behaves, but the candidate is not required to change them, and a
`requirement`/`acceptance` mismatch on these forms is reported separately from the gate errors
**[O-7]**. The Spanish `Y` is a step keyword only in upper case at the start of a step inside a
scenario; a line that starts with a lowercase `y` is ordinary prose. The Spanish `PERO` and the
`e` conjunction are not step keywords.

## Spanish lineages

Entry condition 4 of #52: the test set includes Spanish lineages, or results are scoped to English.
Spanish modal lines are under 2% of the existing samples. Every rule above has a Spanish example;
labelers who read Spanish label Spanish blocks with the same rules, not a translated reading.

## What labelers see and do not see

- **See:** the block's full text, its heading chain, its parent block's first line (for nested
  items and heading-block items), and one block before and after **[O-3]**.
- **Do not see:** engine output, the key, the candidate's rules, predictions, implementation
  diffs, other labelers' answers, and this guide's open-point discussion (they receive the
  approved guide only).
- Labelers are counted only under the rules in
  [52-error-budgets.md](52-error-budgets.md#labelers).

## Open points for the owner

- **[O-1] Unit.** Approve the four block types, or choose a heading block that contains its list
  items, or drop row blocks.
- **[O-2] Engine mapping (pre-registration, not labels).** An admitted block's lines are what
  line-local practices read (E1.2, E1.3, E2.1 read one physical line, a known H5a limit). The
  pre-registration must say whether they read each physical line of the block or the joined block
  text, and which line evidence cites. The proposal: evidence cites the line that triggers the
  finding, and the first line when the finding is about the whole block (I1.2).
- **[O-3] Context window.** One block on each side, plus the parent's first line. v2 used two lines;
  a block can be much longer than a line, so the packet may need a length cap.
- **[O-4] Steps with a defining ID** stay `acceptance` and still define.
- **[O-5] Product-granted permissions** (`the system MAY …`): `requirement` as proposed, or
  `acceptance`.
- **[O-6] Definition rule.** #122 is closed as not planned. The spike assumes the line-level
  defining-position rule on `develop` (H3a, H5a, H52, H9).
- **[O-7] `AND`/`BUT`/`Y` mismatches** are reported outside the gate as a limit, or counted.
- **[O-8] Approval.** The owner approves v3; the approval date and commit are recorded here and in
  [requirement classification](../requirement-classification.md) before any packet is built.
