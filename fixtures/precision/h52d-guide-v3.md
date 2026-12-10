# Label guide v3 (H52d, #52)

Frozen by Amendment H52d-3 of `docs/precision-h52d.md`, 2026-12-10. This is the whole instruction of a labeler.

You label one **unit** of a specification: a list item with its wrapped continuation lines, or a paragraph, shown with its
heading chain, two lines of context on each side and, when it has none of its own, the identifier it inherits from its parent
item or heading. Judge the whole unit, not only its first line. Give exactly one label.

- `requirement`: the unit states what the product or system does, must do or must be, **in any wording or tense**, with or
  without a modal verb (`must`, `shall`, `debe`, `guardará`, `can detect`, `No schema change …`, `Reuse … exactly`). A unit that
  states a rule of its own and also quotes an example is a `requirement`. A unit under a requirement heading or an
  `FR`/`NFR`/`REQ`/`RF`/`RNF` identifier is a `requirement` only if its own text states such a rule; the heading alone does not
  make it one.
- `acceptance`: a scenario step or success criterion that imposes no obligation of its own (`THEN the account is locked`,
  `GIVEN a user with 4 failed attempts`, `SC-001: 95% finish in under 2 minutes`). A step with a modal that imposes an obligation
  (`THEN the system SHALL lock the account`) is a `requirement` (decided 2026-11-22; unchanged).
- `other`: rationale, background, a question (`?`, `¿`), a change-log entry, a cross-reference (`See FR-003`, `Ver …`), a
  mention or quote of a modal word or identifier, a note, a heading, a table row, a status or traceability entry, or a template
  placeholder.
- `unknown`: only when the unit and its context do not settle the label.

Whether the requirement is well written, testable, complete or true does not matter. Record the unit's language
(`es`, `pt`, `en`, `other`) and a one-line reason that quotes the unit. Do not guess what any rule or tool would decide.
