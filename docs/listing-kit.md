# SpecTorque listing kit

Status for 0.5.5: copy and media aligned with the 0.5.0 features (status, roadmap and impact reports; Spec Kit extension) and the hosted MCP server, with 0.5.1 recordings, which still show the product (0.5.2 to 0.5.5 change no interface of the local tools). The OpenAI directory refused the 0.5.1 skills-only ZIP on 2026-12-18; the 0.5.4 ZIP declares the hosted MCP server and shares the Anthropic listing copy and terms, and the 0.5.5 ZIP adds the review test cases and release notes, which the [hosted MCP demo video](https://jayanez.github.io/spec-torque/assets/demo/connect.mp4) runs against the live server; see [directory candidates](directory-candidates.md). The 0.4.0 candidate was tracked in [#202](https://github.com/jayanez/spec-torque/issues/202). Check the released package and the target host before using any capability claim. See the [provider documentation](listing-platforms.md) for channel requirements.

## Standalone Workbench 0.6.0 candidate

Candidate copy for use after qualification and publication. Existing media
continues to show the released versions named in the [image inventory](assets/README.md).

| English | Español |
|---|---|
| In the standalone Workbench, choose a local repository, Azure Boards, Jira Cloud or personal GitHub Projects. Connect on demand and inspect the captured items as read-only evidence; they are not scored. [Walkthrough](workbench-providers.md). | En el Workbench independiente, elige un repositorio local, Azure Boards, Jira Cloud o un proyecto personal de GitHub Projects. Conecta bajo demanda y consulta los elementos capturados como evidencia de solo lectura; no se puntúan. [Guía](workbench-providers.es.md). |

## Shared copy

| | English | Español |
|---|---|---|
| Display name | SpecTorque | SpecTorque |
| Short description | Review specs before coding | Revisa specs antes de programar |
| Description | Draft and review software specifications for spec-driven development (SDD) in English and Spanish. Find unclear requirements, missing acceptance evidence and references that need review. Follow findings to their source lines and preview a change before deciding whether to apply it. The SpecTorque engine runs locally. Model assistance is optional in integrations that offer it. | Redacta y revisa especificaciones de software en inglés y español para el desarrollo guiado por especificaciones (SDD). Detecta requisitos ambiguos, criterios de aceptación sin evidencia y referencias que conviene revisar. Ve a la línea del hallazgo y previsualiza el cambio antes de decidir si lo aplicas. El motor de SpecTorque se ejecuta en local. La asistencia de un modelo es opcional en las integraciones que la ofrecen. |

Use the short descriptions where they fit. For a 30-character cap use **Revisa specs antes del código** in Spanish.

Use these keywords where a catalog supports them, in its documented format: `spec-driven-development`, `sdd`, `spec-review`, `requirements-engineering`, `acceptance-criteria`, `requirements-traceability`, `agent-specifications`.

| English | Español |
|---|---|
| spec-driven development (SDD) | desarrollo guiado por especificaciones (SDD) |
| specification review | revisión de especificaciones |
| source-line evidence | evidencia en la línea de origen |
| acceptance criteria | criterios de aceptación |
| requirements traceability | trazabilidad de requisitos |
| proposed change | cambio propuesto |
| open decision | decisión pendiente |

## Copy by installation route

| Route | English | Español |
|---|---|---|
| Browser workbench and VS Code | Review local specifications, inspect source-line evidence and preview edits before applying them. The workbench also guides drafting from questions. | Revisa especificaciones locales, consulta la línea que sustenta cada hallazgo y previsualiza las ediciones antes de aplicarlas. El banco de trabajo también guía la redacción mediante preguntas. |
| CLI and MCP Registry | Run local checks on Markdown specs, plans and tasks. Get findings with file and line evidence. The MCP server is read-only. | Ejecuta comprobaciones locales sobre especificaciones, planes y tareas en Markdown. Obtén hallazgos con archivo y línea. El servidor MCP es de solo lectura. |
| Codex repository catalog | Bind a trusted worktree, then use a model turn to open the inline SpecTorque viewer in Codex Desktop. Inspect local findings and preview changes in context. | Vincula un árbol de trabajo de confianza y usa un turno de modelo para abrir el visor integrado en Codex Desktop. Consulta los hallazgos del análisis local y previsualiza cambios en su contexto. |
| Portable skills candidate | Use three agent skills to draft, review and propose revisions to documents you provide. For local engine checks and the inline viewer, install the full Codex integration from the repository. | Usa tres skills del agente para redactar, revisar y proponer mejoras en los documentos que proporciones. Para usar el motor local y el visor integrado, instala la integración completa de Codex desde el repositorio. |
| Claude Code, OpenCode and Pi packages | Open the host's specification review with `/spectorque`. Inspect evidence and review a proposed refinement before choosing whether to apply it. | Abre la revisión de especificaciones con `/spectorque`. Consulta la evidencia y revisa el cambio propuesto antes de decidir si lo aplicas. |
| Hosted MCP server (Claude connectors directory, ChatGPT and other remote clients) | Review specs, plans and tasks you paste into the conversation: find unclear requirements and missing acceptance evidence, follow each finding to its line and check a proposed rewrite. This hosted server is read-only, analyzes only the text sent in each call, stores nothing and needs no account. For work tree discovery and git-based change checks, install SpecTorque locally. | Revisa especificaciones, planes y tareas que pegues en la conversación: detecta requisitos ambiguos y criterios de aceptación sin evidencia, ve a la línea de cada hallazgo y comprueba una reescritura propuesta. Este servidor alojado es de solo lectura, analiza solo el texto de cada llamada, no guarda nada y no necesita cuenta. Para explorar un árbol de trabajo y comprobar cambios con git, instala SpecTorque en local. |
| ThinkRail gallery candidate | Review specifications in the active workspace and get findings with file and line evidence. Review runs locally in read-only mode. | Revisa las especificaciones del espacio de trabajo activo y obtén hallazgos con archivo y línea. La revisión se ejecuta en local y es de solo lectura. |

The shared description's sentence "The SpecTorque engine runs locally" ("El motor de SpecTorque se ejecuta en local") is not true of the hosted server: a hosted listing uses its route copy above instead, with the [hosted MCP server](connect.md) page as documentation and the [hosted section of privacy](privacy.md#hosted-mcp-server-optional) as privacy policy and the [terms of use](terms.md) as terms of service. For a skills-only package, using the host assistant can involve the host's model. Claims about local engine checks apply to an integration that includes or invokes that engine. Scores and findings are advisory.

## Hosted connector listing

One set of values for every directory that lists the hosted MCP server (Anthropic connectors directory, OpenAI plugin directory, others). Portal fill sheets copy from here; change a value here first. Only a field limit justifies a shorter variant, noted in the last column.

| Field | Value | Variants forced by a limit |
|---|---|---|
| Name | SpecTorque | — |
| One-liner | Review specs before coding: find unclear requirements and missing acceptance evidence in your spec, plan and task documents. | OpenAI `shortDescription` (30): "Review specs before coding"; Spanish subtitle: "Revisa specs antes del código" |
| Description | Draft and review software specifications for spec-driven development (SDD) in English and Spanish. Find unclear requirements, missing acceptance evidence and references that need review. Follow findings to their source lines and preview a change before deciding whether to apply it. This hosted server analyzes only what each call carries, is read-only, stores nothing and needs no account. For work tree discovery and git-based change checks, install SpecTorque locally. | — |
| Use cases | Review a spec, plan and tasks for ambiguous requirements and missing acceptance evidence; draft a spec, plan and tasks from explicit decisions; compare two versions of a document set to see which requirement changes need re-checking; read the status or roadmap of a set of planning documents. | OpenAI starter prompts (3 × 128): the first three, one prompt each, in `integrations/codex-directory/.codex-plugin/plugin.json` |
| Developer / company | SpecTorque | — |
| Website | https://jayanez.github.io/spec-torque/ | — |
| Documentation | https://jayanez.github.io/spec-torque/connect/ (Spanish: `/es/connect/`). | — |
| Support | https://github.com/jayanez/spec-torque/issues | — |
| Privacy policy | https://github.com/jayanez/spec-torque/blob/main/docs/privacy.md#hosted-mcp-server-optional | — |
| Terms of use | https://jayanez.github.io/spec-torque/terms/ ([source](terms.md)); one provider-neutral text | — |
| Icon | `docs/assets/brand/icon-256.png` | — |
| Server URL and auth | `https://mcp.spectorque.dev/mcp`, no authentication | — |
| Review cases and release notes (OpenAI) | Five positive and three negative review test cases and `publication.release_notes` live in `extensions.com.openai` of `integrations/codex-directory/.codex-plugin/plugin.json`; prompts carry their spec text inline and `tools_triggered` names only hosted tools. The demo video URL, reviewer credentials and reviewer instructions are entered in the portal, never in the ZIP. | — |

## Requirements for each publication

Apply the following to every catalog listing, package publication and repository entry for SpecTorque.

| Element | How to publish it |
|---|---|
| Product icon | Use the project icon in the catalog's icon or logo field, or in the linked repository or package README when the surface lacks one. |
| Representative image | Use a screenshot of SpecTorque in that host or of the workflow that the published package actually supports. Add alt text where supported. If the surface has no image field, place the screenshot in the linked README or documentation. |
| Description | Explain what this integration does and name its main entry point. Use spec-driven development (SDD) in the full description. Use the shared English and Spanish copy where the surface supports localization. |
| Discovery tags | Set relevant keywords, tags or topics in the supported metadata. Use GitHub topics for the repository and package keywords for npm. Record an unavailable field in the listing verification. |

Check the published card and detail page to confirm that the text and tags appear as expected and that the icon and screenshot URLs load.

## Media

Use the project's existing square icon ([256 px](https://raw.githubusercontent.com/jayanez/spec-torque/c3c4ea58eb86ae891869c447a1d91a888a703506/docs/assets/brand/icon-256.png), [128 px](https://raw.githubusercontent.com/jayanez/spec-torque/c3c4ea58eb86ae891869c447a1d91a888a703506/docs/assets/brand/icon-128.png)). Existing host screenshots and their provenance are in the [image inventory](assets/README.md). The Pi metadata previously referenced a missing `pi.jpg`; its candidate now uses the existing [Pi capture](https://raw.githubusercontent.com/jayanez/spec-torque/c3c4ea58eb86ae891869c447a1d91a888a703506/docs/assets/panels/pi.png). State its historical version from the inventory. From 0.5.0, `pi.image` points to the [0.5.0 Pi capture](https://raw.githubusercontent.com/jayanez/spec-torque/b4d86e053687a617e3dbcbae2f89eb7002e38f17/docs/assets/panels/pi.png). The new booking captures and demo are publicly available from the implementation branch at immutable commit `14c97baf1b1f13ada5f6c6ddc1bd2123e929623c`. Both screenshots returned HTTP 200 as `image/png`, and their fetched SHA-256 matched the committed bytes. The MP4 returned HTTP 200 as `application/octet-stream`, with matching bytes; link it as a download rather than promising inline video playback. Continue to pin every external asset URL to a full commit SHA.

| Asset | English alt text | Texto alternativo en español |
|---|---|---|
| ![SpecTorque flags “fast” as unbounded wording and selects requirement FR-001 at line 5 of the room booking specification](https://raw.githubusercontent.com/jayanez/spec-torque/14c97baf1b1f13ada5f6c6ddc1bd2123e929623c/docs/assets/listing/booking-evidence.png) | SpecTorque flags “fast” as unbounded wording and selects requirement FR-001 at line 5 of the room booking specification. | SpecTorque señala que «fast» carece de un límite medible y selecciona el requisito FR-001 en la línea 5 de la especificación de reservas. |
| ![A preview compares FR-001 with a proposed line that asks for a response-time limit and measurement conditions; the source remains unchanged](https://raw.githubusercontent.com/jayanez/spec-torque/14c97baf1b1f13ada5f6c6ddc1bd2123e929623c/docs/assets/listing/booking-difference.png) | A preview compares FR-001 with a proposed line that asks for a response-time limit and measurement conditions. The source remains unchanged. | Una vista previa compara FR-001 con una línea propuesta que pide definir el límite de tiempo de respuesta y las condiciones de medición. El archivo fuente sigue intacto. |

[Download the silent workbench demo (MP4)](https://raw.githubusercontent.com/jayanez/spec-torque/3c1747797cc198f2aca7956336852f394ffa86e6/docs/assets/listing/booking-review.mp4) (0.5.1). Transcript: Open the public room booking draft in the workbench. Select the unbounded wording finding for `specs/booking/spec.md:5`. The source panel selects FR-001. Enter a proposed clarification about the response-time limit and measurement conditions. Open **Review difference**, read both versions, then choose **Reject**. The original source is unchanged. Then open a synthetic Spec Kit project, expand **Status and planning** and choose **Roadmap** to see the order from declared dependencies.

Transcripción: Abre el borrador público de reservas en el banco de trabajo. Selecciona el hallazgo de expresión sin límite en `specs/booking/spec.md:5`. El panel de origen selecciona FR-001. Introduce una aclaración sobre el límite de tiempo de respuesta y las condiciones de medición. Abre **Revisar diferencia**, lee ambas versiones y elige **Rechazar**. El archivo original sigue intacto. Después abre un proyecto sintético de Spec Kit, despliega **Estado y planificación** y elige **Hoja de ruta** para ver el orden según las dependencias declaradas. La grabación muestra la interfaz en inglés.

Reproduction: run `npm run package:integrations && npm run pack:hosts`, then `npm run docs:capture -- --only workbench-video,pi-video` (needs ffmpeg and the capture tools listed in `scripts/capture-docs.mjs`). The script copies [the booking fixture](../fixtures/en-draft/specs/booking/spec.md) to a temporary folder, follows the transcript and checks the source is unchanged, using `FR-001: The system MUST be [NEEDS CLARIFICATION: define the response-time limit and measurement conditions].` as the proposed line. The 0.5.1 workbench video was recorded in Chromium at 1440 × 900; the Pi gallery video comes from the `pi-video` step.

## Channel matrix

Use the [0.4.0 channel matrix](listing-channel-matrix-0.4.0.md) to prepare the icon, image, copy, tags and verification for every supported listing surface.

## Verification

Record the published version and URL, then open the listing in the stated client or public site. Verify title, summary, category and tags where available, image/video, install links and the promised action in an isolated profile. Retain the client and package versions and a fixture result. Use [tested compatibility](compatibility.md) to scope claims. Record preparation, submission, review, publication and indexing as separate dated events.

Measure search at baseline, publication, +7 days and +30 days per surface. If a listing indexes later, record its first observed indexing date and continue the scheduled measurements. Use the fixed [baseline queries and surface settings](listing-search-baseline-2026-12-04.md) each time. Use a signed-out profile when possible, default sorting and no extra filters. Record locale, account state, version filters, the exact date/time and time zone, query text and query URL, matching listing URL, position, top-ten status and the evidence link. Use positions 1–10 for the first ten organic results in the surface's native ordering. Record “outside first ten” if no verified match appears there, or “unknown” for access and parsing failures. A direct page verifies availability only. A surface with no search uses a direct entry check.

The initial goal is brand visibility. Task-query top-ten presence is a metric. Directory review timelines and search placement are independent of release approval. Use the dated event template in [listing search measurements](listing-search-measurements.md) to record exact date/time, query, filters, result position and top-ten status at each surface's publication, +7 days and +30 days.
