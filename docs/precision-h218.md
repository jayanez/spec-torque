# Pre-registered hypothesis H218: an outcome-observability predicate for E3.1 (#218)

Tracking: [#218](https://github.com/jayanez/spec-torque/issues/218), increment 4 of
[#172](https://github.com/jayanez/spec-torque/issues/172). Method: [precision replay](precision-replay.md) (#39). Results go to
[precision decisions](precision-decisions.md). Engine order: #217, then #218, then #52 and H188a, then 0.4.0.

**Status: Phase A measured (Amendment H218-1); gate 6 run and FAILED (Amendment H218-2): H218 stops, no Phase B.** Frozen before any candidate. This page, `fixtures/precision/h218-twins.json` and the gates below are
committed before `scripts/precision/h218-predicate.ts` exists. Nothing before [Amendments](#amendments) is changed after the
predicate is written; later facts go in dated amendments, and a gate's row keeps the result of the frozen harness.

Two phases:

- **Phase A (this page's PR).** The predicate, its twins and its measurement script, measured where no model call is needed.
  No change to `src/core`, no engine finding changes, no `ENGINE_VERSION` bump.
- **Phase B (not started).** The E3.1 check in `src/core`, `supportable` for E3.1, the engine bump and the replay entry in
  `docs/precision-decisions.md`. It starts only after every #217 check has merged or stopped, and only if gates 1 to 5 below
  hold and the owner has authorized the blind labels (gate 6). If a gate fails, the attempt stops with a recorded reason, as
  #218 allows.

## The gap

E3.1 (verification criteria and outcomes) has no deterministic check, so it reports `partial` at most. #172 measured why a
naive check fails: requiring every requirement to be linked to a Given/When/Then scenario with an observable outcome passed
0 of 101 features, and the reused E1.2 cue (`hasObservableCue`) accepted 17 of 823 scenario outcomes, because it tests
*quantification* (a number, a bound, a duration, a denial), not *observability*. "The page loads in under 2 seconds" is
quantified and still names nothing a reviewer can see; "the order is marked as shipped" is observable and carries no number.

## Baseline engine

**Comparator = `develop` at the freeze commit of this page (d6b072f, engine 0.1.31, rubric `epic-heuristic-2`).** Phase A
changes no engine file, so the comparator is trivially identical. The comparator is **re-pinned by an amendment when the engine
slot opens** (the `develop` head after the last #217 check), and Phase B's gates run against that pin.

## Definitions

**Scenario outcome.** The text of a *Then* step of an acceptance scenario, after the keyword, plus each directly following
*And/But* step. Recognized in English (`Then`, `And`, `But`) and Spanish (`Entonces`, `Y`, `E`, `Pero`), case-insensitively,
with or without a list marker, a number or Markdown emphasis (`**Then**`). Three shapes are read:

1. a line that starts with the keyword (Gherkin, OpenSpec `- **THEN** …`);
2. a one-line scenario `Given …, When …, Then …` (Spec Kit acceptance scenarios): the text after the last `Then`;
3. `When …, then …`, with no Given.

An And/But/Y/E/Pero step continues the previous outcome only while no blank line, heading, Given/When step or scenario title
intervenes. Fenced lines are read (Gherkin is often fenced). A `Then` that is not at the start of a line and has no earlier
`Given`/`When` in it (prose such as "and then …") is not an outcome.

**Observable outcome (the predicate).** An outcome is *observable* when its text, with Markdown emphasis removed, names at
least one of four kinds. The predicate returns the kinds it found; `observable = kinds ≠ ∅`. The word lists are in
`scripts/precision/h218-predicate.ts` and are frozen with it; the kinds are:

| Kind | An outcome names… | Examples (EN / ES) |
|---|---|---|
| `state` | a resulting condition of the system or an entity: a transition or copula (`is`, `becomes`, `remains`, `changes to`; `queda`, `está`, `pasa a`) with a state word (`locked`, `shipped`, `paid`, `pending`; `bloqueada`, `enviado`, `completada`), or a state-changing or display verb with an object (`displays`, `hides`, `disables`, `deletes`, `redirects to`; `muestra`, `oculta`, `elimina`, `redirige a`) | "the account is locked", "the order status becomes `shipped`" / "la cuenta está bloqueada", "la tarea pasa a completada" |
| `artifact` | a produced, sent or recorded thing: a creation verb or passive (`creates`, `generates`, `writes`, `sends`, `is saved`; `genera`, `envía`, `se registra`) with an artifact noun (`file`, `report`, `email`, `entry`, `log`, `invoice`; `archivo`, `informe`, `correo`, `entrada`, `factura`) | "a CSV file is created", "an audit log entry is written" / "se genera un archivo CSV", "se registra una entrada en el log" |
| `refusal` | a rejection or an error: `rejects`, `denies`, `blocks`, `is not allowed`, `shows an error`, `validation error`; `rechaza`, `deniega`, `no se permite`, `mensaje de error` | "the system rejects the request", "access is denied" / "el sistema rechaza la solicitud", "se deniega el acceso" |
| `exit-code` | a process exit status or protocol status code: `exits with code <n>`, `non-zero exit code`, `HTTP <nnn>`; `código de salida`, `HTTP <nnn>` | "the command exits with code 2", "the API responds with HTTP 404" / "el comando termina con código de salida 2" |

Not observable, whatever its numbers: wording about performance, satisfaction, correctness or intuition with no kind
("responds within 200 ms", "the user is satisfied", "works correctly", "behaves as expected"). Quantification neither makes an
outcome observable nor stops one from being (`the invoice is marked as paid` is observable with no number). An outcome longer
than 1,000 characters is cut at 1,000 before matching (a bound for the regular expressions, recorded, not tuned).

The predicate answers "can a reviewer see this happen", not "is it true" and not "is it measurable": it is a text check on a
scenario's *outcome*, and it does not read the Given or When.

## Predictions

1. **Twins.** `fixtures/precision/h218-twins.json` (48 cases, EN/ES): for each kind, 3 EN + 3 ES twins accepted with exactly that
   kind (24); 8 *quantified but unobservable* twins rejected; 8 *observable but unquantified* twins accepted with the stated
   kind; 8 plain unobservable twins rejected. `tests/precision-h218.test.ts` also pins the extraction shapes above and the
   non-outcome prose.
2. **Not E1.2 again.** On the outcomes of the earlier roots the predicate accepts a share that differs from E1.2's 17/823 (2.1 %)
   and is not near 0 or 1: **between 5 % and 85 %** of outcomes. Outside that band the predicate is vacuous or rejects
   everything, and the attempt stops (stop rule 2).
3. **Stable on a fresh set.** The acceptance share on the fresh set differs from the earlier roots' by **at most 15 percentage
   points** (absolute).
4. **Robust.** Deterministic (two runs give the same result), no exception on any outcome of any set, and bounded time: the
   whole earlier-roots run completes in the time a bounded linear pass allows, and a 1,000-character adversarial outcome of
   repeated words matches in under 50 ms.
5. **History.** The 716 historical line predictions are unchanged (Phase A touches no engine file; Phase B re-runs
   `npm run corpus:report -- --baseline <pin>` and `npm run precision:replay -- synthetic --baseline <pin>`).
6. **Blind labels** (needs owner authorization, see below). On the labeled sample the predicate's precision is **≥ 0.90** and
   its miss rate on rejected outcomes is **≤ 0.15**, with the labelers agreeing at Cohen's κ **≥ 0.6**.

## Gates (all must hold before Phase B)

| Gate | Holds when | Measurable in Phase A |
|---|---|---|
| 1. Twins | every case of prediction 1, EN and ES, and `npm run check` | yes |
| 2. Earlier roots | prediction 2 and prediction 4 over the earlier roots (below) | yes |
| 3. Historical documents | the predicate runs without exception on the documents of `fixtures/calibration` (the corpus the 716 predictions are made on), and its acceptance share is reported by root and language | yes |
| 4. Fresh set | the fresh set is selected by the frozen rule (below) before any candidate output is read, and prediction 3 holds | yes (selection and counts; no file text is labeled) |
| 5. History unchanged | prediction 5 | yes (trivial in Phase A, re-run in Phase B) |
| 6. Blind labels | prediction 6, from two labelers who see only the outcome and a few lines of context | **no: needs model calls, not run, awaiting owner authorization** |

Phase B starts only with gates 1 to 6 holding. A failed gate 6 stops the attempt even if gates 1 to 5 hold.

## Stop rules

1. A twin fails and cannot be fixed without reading a root's outcomes: the predicate is rewritten from the definitions only,
   and the rewrite is an amendment; a second rewrite stops H218.
2. The acceptance share on the earlier roots is outside 5 %–85 %: stop (a predicate that accepts almost nothing repeats E1.2;
   one that accepts almost everything checks nothing).
3. Acceptance on the fresh set differs by more than 15 points: stop (the predicate is tuned to the earlier roots).
4. Precision below 0.90 or miss rate above 0.15 on the blind labels, or κ below 0.6: the first two stop H218; a low κ makes the
   labels inconclusive and the owner decides.
5. Reading any root's or fresh outcome text to adjust a word list, after the freeze, voids the gate that read it: a changed list
   is a new candidate with a new amendment and a new fresh draw.

## Earlier roots

The 30 distinct repositories of the earlier Spec Kit sets `h6`, `h6a`, `h6a-2`, `h7` and `h7-2`, at their pinned commits, built
by `scripts/precision/h188-roots.ts` into the git-ignored `.spec-torque/precision/roots-h188/` (the roots of H176, H187 and
H188). They were chosen for H6/H7, not for this predicate. A root that cannot be fetched is listed, never substituted. Only
documents the engine classifies as an active specification (`role: spec`, not archived, not a template) are read.

## Fresh set

**Unseen:** every repository and owner in any `fixtures/precision/*-sources.json` file (the H218 file excluded) and the
maintainer are excluded; one repository per owner. Selected **before the predicate exists and before any outcome text is
read**, from repository metadata and code-search hits only, by `scripts/precision/h218-sources.ts` as frozen here
(H171b's script with these queries):

- GitHub REST code search, in search order, up to **5** eligible repositories per query: public, non-fork, not archived, MIT or
  Apache-2.0; pinned to the default-branch head SHA; incomplete pages fetched again at most three times and recorded; a
  repository that fails a call is skipped and recorded;
- queries, in order: `"Acceptance Scenarios" "**Then**" filename:spec.md`, `"Escenarios de aceptación" "**Entonces**"
  filename:spec.md`, `"#### Scenario:" "**THEN**" filename:spec.md`, `"Dado" "Cuando" "Entonces" filename:spec.md`;
- reserve queries, used only if the selection holds fewer than **100** outcomes: `"Given" "When" "Then" extension:feature`,
  `"Dado" "Cuando" "Entonces" extension:md`.

A short query is recorded and not replaced. The roots are shallow-fetched at the pinned commits into the git-ignored
`.spec-torque/precision/roots-h218/`. The result is committed as `fixtures/precision/h218-sources.json`.

## Blind labels (not run; needs owner authorization)

*Superseded: run on 2026-12-09, see [Amendment H218-2](#amendment-h218-2-gate-6-blind-labels-run-2026-12-09).*

No model call is authorized for Phase A. `h218-measure.ts sample` builds the packet **without sending it anywhere**: **100**
outcomes drawn with **seed 218218** from the earlier roots and the fresh set together, 50 from those the predicate accepts and
50 from those it rejects (distinct texts, one per feature when possible), shuffled, with three lines of context each, and a
separate `key.json` (the predicate's verdict and kinds) never shown to a labeler. Two **new** Sonnet agent sessions, one packet
each, with no other model call, read every item and answer: *"Does this outcome name a state, an artifact, a refusal or an exit
code that a reviewer could see?"* with yes or no, the kind, and a one-line reason grounded in the text. Neither is told the
predicate, the key or the other labeler's answers.

Scoring (frozen): an item is *positive* when both labelers say yes, *negative* when both say no, and *discordant* otherwise
(discordant counts as not positive for precision and as not negative for the miss rate, and is listed). Precision = positive
items among the 50 accepted; miss rate = positive items among the 50 rejected; κ = Cohen's κ over all 100 items.

**Owner decision needed:** authorize the two labeler sessions (2 model calls, one per packet). Until then gate 6 is *not run*
and Phase B does not start.

## Measurement script

`scripts/precision/h218-measure.ts` (modes: `twins`, `documents`, `roots`, `sample`) and the predicate
`scripts/precision/h218-predicate.ts`. They read documents, never write to a root, make no network call apart from
`h218-sources.ts` and `h218-roots.ts` (metadata and `git fetch`), and call no model.

## Amendments

### Amendment H218-1: Phase A measurements, 2026-12-09

Recorded after the predicate and the measurement script were written, on the frozen twins, fresh set and gates. Nothing in the
sections above was changed; no outcome text was read to adjust a word list (the twins were written from the definitions, and the
two twin failures found while writing the predicate were fixed from the definitions: `enviado` is a state word, not an artifact
verb, and `records` counts as a verb only before a determiner). Comparator: `develop` at `d6b072f` (engine 0.1.31); no `src`
file differs from it.

| Gate | Result |
|---|---|
| 1. Twins | holds: 48/48 (`h218-measure.ts twins`, `tests/precision-h218.test.ts`: 56 tests, extraction shapes, robustness, sampling, κ) |
| 2. Earlier roots | holds: 30 of 30 roots fetched, 22 with outcomes, 798 specification documents, **10,255 outcomes, 2,057 accepted (20.1 %)**, inside 5 %–85 %; kinds (an outcome can name several): state 1,135, refusal 570, artifact 500, exit-code 31; no exception, deterministic, whole run 3 min 24 s including `git` reads |
| 3. Historical documents | holds: the 36 cases of `fixtures/calibration` (the corpus of the 716 predictions) run without exception; 15 have outcomes: 66 outcomes, 13 accepted (19.7 %) |
| 4. Fresh set | holds: 20 repositories selected by the frozen script on 2026-12-09 (4 queries × 5, none short, no incomplete page, 828 earlier repositories and 848 owners excluded), 20 of 20 fetched, 19 with outcomes, 320 documents, **8,026 outcomes, 1,601 accepted (19.9 %)**: 0.1 percentage points from the earlier roots (limit 15); kinds: state 806, refusal 555, artifact 317, exit-code 51 |
| 5. History unchanged | holds trivially: no `src`, test fixture or golden file of the engine is touched; Phase B re-runs `corpus:report` and `precision:replay synthetic` on the re-pinned comparator |
| 6. Blind labels | **not run: needs two model calls, awaiting owner authorization.** The packet builder works: `h218-measure.ts sample --roots <earlier> --roots <fresh> --out <dir>` drew 100 outcomes (50 accepted, 50 rejected) from 17,262 distinct outcome texts with seed 218218, writing `packet.json` and a separate `key.json` into a git-ignored folder; nothing was sent to any labeler |

Limits, recorded and not corrected: (a) the Spanish outcomes of the earlier roots are 31 by a crude language test (accented letters
or common Spanish words), so Spanish acceptance there (0 of 31) says little; the fresh set has 523 Spanish outcomes with 161
accepted (30.8 %), against about 19 % overall. Gate 6's labelers record each outcome's language. (b) The acceptance share is a
share of accepted text, not a precision: only gate 6 measures precision and miss rate. (c) A scenario-level or feature-level
E3.1 check (every requirement linked to a scenario with an accepted outcome) is Phase B and is not measured here. (d) Fenced
Gherkin and tables of scenarios in prose are read as written; a scenario outcome split over several lines without a keyword is
not.

**Phase B starts only when** every #217 check has merged or stopped (the comparator is then re-pinned by an amendment), the
owner authorizes the two labeler sessions and gate 6 holds. Otherwise H218 stops with the recorded reason.

### Amendment H218-2: gate 6, blind labels run, 2026-12-09

Owner authorization of 2026-12-09 (comment on #218): two Sonnet labelers, the sample of this page, no other spend. Nothing above was
changed apart from the Status line and a "superseded" note under the Blind labels heading; the draw, the question and the scoring are those of [Blind labels](#blind-labels-not-run-needs-owner-authorization). Not
specified there and fixed here before the draw, none of which touches a threshold: the roots are the two sets of Amendment H218-1 (the 30
earlier roots from `.spec-torque/precision/h188-roots.json` and the 20 fresh ones fetched by `h218-roots.ts`); "three lines of context" is
the scenario lines around the outcome that `h218-measure.ts sample` writes into `packet.json` (as built in Phase A, not changed);
the packet ids are the pool index (`item-NNNN`), which carries no verdict; each labeler also records `language` (`en`, `es`, or what it
sees) and a `kind` of `state`, `artifact`, `refusal`, `exit-code` or `none`.

Run: `h218-measure.ts sample --roots <earlier> --roots <fresh> --out <dir>` (seed 218218) drew 100 outcomes, 50 accepted and 50 rejected
by the predicate, from the distinct outcome texts of 50 roots (18,281 outcomes before deduplication). Two new Sonnet sessions each read
only `packet.json` and the question, with no key, predicate or other labeler's answers, and wrote 100 labels. Files in
`fixtures/precision/h218-labels/`: `packet.json`, `labeler-a.json`, `labeler-b.json`, then `key.json` (added after both label files) and
`result.json`, from `scripts/precision/h218-labels.ts` (`tests/precision-h218-labels.test.ts` covers the scoring).

| Measure | Result | Threshold | |
|---|---|---|---|
| Precision (positive among the 50 accepted) | **42/50 = 0.84** | ≥ 0.90 | **fails** |
| Miss rate (positive among the 50 rejected) | **32/50 = 0.64** | ≤ 0.15 | **fails** |
| Cohen's κ over 100 items | **0.83** | ≥ 0.6 | holds |

Labelers agreed on 94 of 100 items (6 discordant, listed in `result.json`); A said yes to 78, B to 76. The labels are conclusive (κ
holds), so by stop rule 4 **H218 stops**: precision and miss rate both fail, gate 6 fails, Phase B does not start, and no word list is
adjusted (stop rule 5). Where the predicate missed: of the 32 rejected outcomes both labelers called observable, the kinds named were
`artifact` 13, `state` 12, `refusal` 6 and `exit-code` 1 (the kind each labeler gave; both labelers' counts are identical); the predicate's word lists are too narrow for the
verbs and nouns real specifications use (for example a tool "returns" or "lists" a thing). Limits, recorded and not corrected: (a) both
labelers are Claude-family agents (the owner's declared same-family limit); (b) 8 of the 100 outcomes are neither English nor Spanish (7 Chinese, 1 Portuguese, by both labelers' language fields): all 8 were drawn from the rejected side, 7 were called observable by both labelers; scored as drawn, and without them the miss rate is 25/42 = 0.60 and precision 42/50, so the failure does not depend on them; (c) the "yes" question is broad ("a reviewer
could see"), so the labelers' yes rate (about 77%) is higher than the predicate's design intent; the pre-registered thresholds were not
changed after seeing labels. A successor predicate would be a new hypothesis with its own pre-registration and fresh draw.

## Resumen en español

H218 preregistra un predicado de observabilidad de resultados para E3.1: un resultado de escenario (`Entonces …`, `Y …`, `Then …`,
`And …`) es observable cuando nombra un estado, un artefacto, un rechazo o un código de salida; lo cuantificado pero no observable
("responde en menos de 200 ms") y lo observable sin cifra ("el pedido queda marcado como enviado") están cubiertos por gemelos
en español e inglés. La fase A mide el predicado sin llamadas a modelo (48 gemelos, 10.255 resultados de 30 raíces anteriores con un
20,1 % aceptado, 8.026 resultados de una serie nueva de 20 repositorios con un 19,9 %) y no cambia el motor. Las etiquetas ciegas
(dos etiquetadores) necesitan autorización de la persona responsable y no se han ejecutado; la fase B (la comprobación E3.1 en
`src/core`) no empieza hasta que terminen las comprobaciones de #217 y se cumplan todas las puertas.

**Actualización (enmienda H218-2, 2026-12-09):** la puerta 6 se ejecutó con dos etiquetadores Sonnet ciegos sobre 100 resultados
(50 aceptados y 50 rechazados por el predicado, semilla 218218). Precisión 42/50 = 0,84 (mínimo 0,90: **falla**), tasa de fallos
32/50 = 0,64 (máximo 0,15: **falla**), κ de Cohen 0,83 (mínimo 0,6: se cumple). Por la regla de parada 4, **H218 se detiene**: no
hay fase B ni cambio de motor, y no se ajusta ninguna lista de palabras. Un predicado sucesor sería una hipótesis nueva.
