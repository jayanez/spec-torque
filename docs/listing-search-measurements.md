# Listing search measurements

Measurement log format for [#202](https://github.com/jayanez/spec-torque/issues/202). The immutable pre-change baseline is [4 December 2026](listing-search-baseline-2026-12-04.md). Keep later measurements separate from that baseline and from listing availability checks.

**Resumen en español.** Cada registro anota superficie, fecha y hora (local y UTC), consulta, filtros, URL del listado, posición y si aparece entre los diez primeros resultados orgánicos. Las mediciones tras la publicación (publicación, +7 y +30 días) se hacen por superficie con las mismas consultas, idioma y orden que la línea base del 4 de diciembre de 2026. Un error de acceso se registra como `unknown`, y la disponibilidad directa se anota aparte del posicionamiento. Estar entre los diez primeros en consultas de tarea es una métrica de mejora, no una posición garantizada; la visibilidad de la marca es el objetivo inicial. Las filas pendientes no implican que exista ni esté indexado ningún listado de la versión 0.4.0.

## Schedule

Set a separate publication timestamp for every surface because listings can be submitted, reviewed, published and indexed on different dates. At the publication event, record the exact public version, URL and client/provider result. Repeat the same searches at seven and thirty calendar days after that surface's publication timestamp. Keep the baseline queries, locale, sorting and filters fixed. Record the first observed indexing date separately if indexing happens after publication; continue the scheduled measurements from the publication date.

| Surface | Listing/version | Published at (local time and UTC) | Publication observation | +7 days | +30 days |
|---|---|---|---|---|---|
| GitHub repository About metadata | Description and topics updated; software release remains 0.3.2 | 2026-12-05 00:02:22 CET / 2026-12-04 23:02:22Z | Captured 2026-12-05 00:05:13–00:05:27 CET / 2026-12-04 23:05:13–23:05:27Z | 2026-12-12 00:02:22 CET | 2027-01-04 00:02:22 CET |
| npm packages | 0.5.0: `spectorque`, `spectorque-claude`, `spectorque-codex`, `opencode-spectorque`, `pi-spectorque` | 2026-12-15 16:25:45–16:26:50 CET / 15:25:45–15:26:50Z (registry `time`) | Pending | 2026-12-22 | 2027-01-14 |
| npm packages | 0.5.1: `spectorque`, `spectorque-claude`, `spectorque-codex`, `opencode-spectorque`, `pi-spectorque` | 2026-12-16 11:03:12 CET / 10:03:12Z (registry `time`, first package) | Pending | 2026-12-23 | 2027-01-15 |
| npm packages | 0.5.2: `spectorque`, `spectorque-claude`, `spectorque-codex`, `opencode-spectorque`, `pi-spectorque` | 2026-12-19 01:12:58 CET / 00:12:58Z (registry `time`, first package) | Pending | 2026-12-26 | 2027-01-18 |
| npm packages | 0.5.3: `spectorque`, `spectorque-claude`, `spectorque-codex`, `opencode-spectorque`, `pi-spectorque` | 2026-12-19 17:20:57 CET / 16:20:57Z (registry `time`, first package) | Pending | 2026-12-26 | 2027-01-18 |
| npm packages | 0.5.4: `spectorque`, `spectorque-claude`, `spectorque-codex`, `opencode-spectorque`, `pi-spectorque` | 2026-12-19 23:42:15 CET / 22:42:15Z (registry `time`, first package) | Pending | 2026-12-26 | 2027-01-18 |
| npm packages | 0.5.5: `spectorque`, `spectorque-claude`, `spectorque-codex`, `opencode-spectorque`, `pi-spectorque` | 2026-12-20 07:32:52 CET / 06:32:52Z (registry `time`, first package) | Pending | 2026-12-27 | 2027-01-19 |
| npm packages | 0.6.0: `spectorque`, `spectorque-claude`, `spectorque-codex`, `opencode-spectorque`, `pi-spectorque` | 2026-12-29 13:44:32 CET / 12:44:32Z (registry `time`, first package) | Pending | 2027-01-05 | 2027-01-28 |
| npm packages | 0.6.1: `spectorque`, `spectorque-claude`, `spectorque-codex`, `opencode-spectorque`, `pi-spectorque` | 2026-12-31 16:02:13 CET / 15:02:13Z (registry `time`, first package) | Pending | 2027-01-07 | 2027-01-30 |
| Codex repository catalog | 0.5.0 (`main` at `b7442c3`) | 2026-12-15 16:08:07 CET / 15:08:07Z (merge of #327) | Pending | 2026-12-22 | 2027-01-14 |
| Claude Code repository catalog | 0.5.0 (`main` at `b7442c3`) | 2026-12-15 16:08:07 CET / 15:08:07Z (merge of #327) | Pending | 2026-12-22 | 2027-01-14 |
| VS Code Marketplace | `jayanez.spectorque` 0.5.0 | 2026-12-15 16:28:43 CET / 15:28:43Z (gallery `lastUpdated`) | Pending | 2026-12-22 | 2027-01-14 |
| VS Code Marketplace | `jayanez.spectorque` 0.5.1 | 2026-12-16 11:09:53 CET / 10:09:53Z (gallery `lastUpdated`) | Pending | 2026-12-23 | 2027-01-15 |
| VS Code Marketplace | `jayanez.spectorque` 0.5.2 | 2026-12-19 01:20:13 CET / 00:20:13Z (gallery `lastUpdated`) | Pending | 2026-12-26 | 2027-01-18 |
| VS Code Marketplace | `jayanez.spectorque` 0.5.3 | 2026-12-19 17:25:32 CET / 16:25:32Z (gallery `lastUpdated`) | Pending | 2026-12-26 | 2027-01-18 |
| VS Code Marketplace | `jayanez.spectorque` 0.5.4 | 2026-12-19 23:46:47 CET / 22:46:47Z (gallery `lastUpdated`) | Pending | 2026-12-26 | 2027-01-18 |
| VS Code Marketplace | `jayanez.spectorque` 0.5.5 | 2026-12-20 07:37:52 CET / 06:37:52Z (gallery `lastUpdated`) | Pending | 2026-12-27 | 2027-01-19 |
| VS Code Marketplace | `jayanez.spectorque` 0.6.0 | 2026-12-29 13:48:58 CET / 12:48:58Z (gallery `lastUpdated`) | Pending | 2027-01-05 | 2027-01-28 |
| VS Code Marketplace | `jayanez.spectorque` 0.6.1 | 2026-12-31 16:08:01 CET / 15:08:01Z (gallery `lastUpdated`) | Pending | 2027-01-07 | 2027-01-30 |
| Open VSX | `jayanez/spectorque` 0.5.0 | 2026-12-15 16:22:33 CET / 15:22:33Z (API `timestamp`) | Pending | 2026-12-22 | 2027-01-14 |
| Open VSX | `jayanez/spectorque` 0.5.1 | 2026-12-16 11:00:59 CET / 10:00:59Z (API `timestamp`) | Pending | 2026-12-23 | 2027-01-15 |
| Open VSX | `jayanez/spectorque` 0.5.2 | 2026-12-19 01:10:43 CET / 00:10:43Z (API `timestamp`) | Pending | 2026-12-26 | 2027-01-18 |
| Open VSX | `jayanez/spectorque` 0.5.3 | 2026-12-19 17:19:18 CET / 16:19:18Z (API `timestamp`) | Pending | 2026-12-26 | 2027-01-18 |
| Open VSX | `jayanez/spectorque` 0.5.4 | 2026-12-19 23:40:39 CET / 22:40:39Z (API `timestamp`) | Pending | 2026-12-26 | 2027-01-18 |
| Open VSX | `jayanez/spectorque` 0.5.5 | 2026-12-20 07:31:03 CET / 06:31:03Z (API `timestamp`) | Pending | 2026-12-27 | 2027-01-19 |
| Open VSX | `jayanez/spectorque` 0.6.0 | 2026-12-29 13:41:08 CET / 12:41:08Z (API `timestamp`) | Pending | 2027-01-05 | 2027-01-28 |
| Open VSX | `jayanez/spectorque` 0.6.1 | 2026-12-31 15:59:34 CET / 14:59:34Z (API `timestamp`) | Pending | 2027-01-07 | 2027-01-30 |
| MCP Registry | `io.github.jayanez/spectorque` 0.5.0 | 2026-12-15 16:29:51 CET / 15:29:51Z (`publishedAt`) | Pending | 2026-12-22 | 2027-01-14 |
| MCP Registry | `io.github.jayanez/spectorque` 0.5.1 | 2026-12-16 11:06:31 CET / 10:06:31Z (`publishedAt`) | Pending | 2026-12-23 | 2027-01-15 |
| MCP Registry | `io.github.jayanez/spectorque` 0.5.2 | 2026-12-19 09:15:19 CET / 08:15:19Z (`publishedAt`) | Pending | 2026-12-26 | 2027-01-18 |
| MCP Registry | `io.github.jayanez/spectorque` 0.5.3 | 2026-12-19 17:38:15 CET / 16:38:15Z (`publishedAt`) | Pending | 2026-12-26 | 2027-01-18 |
| MCP Registry | `io.github.jayanez/spectorque` 0.5.4 | 2026-12-19 23:43:35 CET / 22:43:35Z (`publishedAt`) | Pending | 2026-12-26 | 2027-01-18 |
| MCP Registry | `io.github.jayanez/spectorque` 0.5.5 | 2026-12-20 07:34:30 CET / 06:34:30Z (`publishedAt`) | Pending | 2026-12-27 | 2027-01-19 |
| MCP Registry | `io.github.jayanez/spectorque` 0.6.0 | 2026-12-29 13:52:45 CET / 12:52:45Z (`publishedAt`) | Pending | 2027-01-05 | 2027-01-28 |
| MCP Registry | `io.github.jayanez/spectorque` 0.6.1 | 2026-12-31 16:04:29 CET / 15:04:29Z (`publishedAt`) | Pending | 2027-01-07 | 2027-01-30 |
| Pi package directory | `pi-spectorque` 0.5.0 (from npm) | 2026-12-15 16:26:40 CET / 15:26:40Z (npm `time`) | Pending | 2026-12-22 | 2027-01-14 |
| Pi package directory | `pi-spectorque` 0.5.1 (from npm) | 2026-12-16 11:03:12 CET / 10:03:12Z (npm `time`) | Pending | 2026-12-23 | 2027-01-15 |
| Pi package directory | `pi-spectorque` 0.5.2 (from npm) | 2026-12-19 01:12:58 CET / 00:12:58Z (npm `time`) | Pending | 2026-12-26 | 2027-01-18 |
| Pi package directory | `pi-spectorque` 0.5.3 (from npm) | 2026-12-19 17:20:57 CET / 16:20:57Z (npm `time`) | Pending | 2026-12-26 | 2027-01-18 |
| Pi package directory | `pi-spectorque` 0.5.4 (from npm) | 2026-12-19 23:42:17 CET / 22:42:17Z (npm `time`) | Pending | 2026-12-26 | 2027-01-18 |
| Pi package directory | `pi-spectorque` 0.5.5 (from npm) | 2026-12-20 07:33:39 CET / 06:33:39Z (npm `time`) | Pending | 2026-12-27 | 2027-01-19 |
| Pi package directory | `pi-spectorque` 0.6.0 (from npm) | 2026-12-29 13:45:26 CET / 12:45:26Z (npm `time`) | Pending | 2027-01-05 | 2027-01-28 |
| Pi package directory | `pi-spectorque` 0.6.1 (from npm) | 2026-12-31 16:02:13 CET / 15:02:13Z (npm `time`) | Pending | 2027-01-07 | 2027-01-30 |
| ThinkRail gallery | Pending | Pending | Pending | Pending | Pending |
| OpenAI public directory | Pending | Pending | Pending | Pending | Pending |
| Claude public directory | Pending | Pending | Pending | Pending | Pending |
| OpenCode ecosystem / Awesome OpenCode | Pending per destination | Pending | Pending | Pending | Pending |
| skills.sh | Pending per skill | Pending | Pending | Pending | Pending |
| FindSkills.org | Pending per skill | Pending | Pending | Pending | Pending |

The dated baseline covers npm, MCP Registry, Open VSX, Pi, FindSkills and skills.sh. For surfaces not searchable or accessible there, the baseline states `unknown` or records a direct page check. Search rank is not inferred from a direct listing URL.

GitHub repository search was not included in that 4 December baseline, so a pre-change rank for GitHub cannot be reconstructed. Its 5 December observation below is the first GitHub search measurement, after the About metadata update; do not treat it as a before/after comparison.

## Late seven-day follow-up · 28 December 2026

One shared observation covers the six reminders below. All seven surfaces showed 0.5.5. The search positions on the scheduled dates are **unknown** for all 32 version and surface pairs. Delay counts calendar days in Europe/Madrid. The schedule above retains the original publication and follow-up dates.

| Issue | Scheduled version | Due (+7 days) | Days late | Coverage on 28 December |
|---|---|---|---:|---|
| [#431](https://github.com/jayanez/spec-torque/issues/431) | 0.5.0 | 2026-12-22 | 6 | Five searchable surfaces and two catalog checks |
| [#437](https://github.com/jayanez/spec-torque/issues/437) | 0.5.1 | 2026-12-23 | 5 | Five searchable surfaces |
| [#447](https://github.com/jayanez/spec-torque/issues/447) | 0.5.2 | 2026-12-26 | 2 | Five searchable surfaces |
| [#448](https://github.com/jayanez/spec-torque/issues/448) | 0.5.3 | 2026-12-26 | 2 | Five searchable surfaces |
| [#449](https://github.com/jayanez/spec-torque/issues/449) | 0.5.4 | 2026-12-26 | 2 | Five searchable surfaces |
| [#451](https://github.com/jayanez/spec-torque/issues/451) | 0.5.5 | 2026-12-27 | 1 | Five searchable surfaces |

The 0.5.5 searches ran one calendar day late. For 0.5.0 through 0.5.4, the shared results describe the successor visible on 28 December. The two extra checks for #431 cover the Codex and Claude Code repository catalogs.

### Search results

The [53 search observations](listing-search-2026-12-28.csv) give the time in CET and UTC, request URL, number of results read, position, top-ten status and ordered identifiers. The [HTTP log](listing-http-2026-12-28.csv) records 41 API searches, 12 blocked Pi requests and six direct checks. It includes the SHA-256 of each saved response body. A blank query marks a direct check. Pi browser positions come from the rendered results.

Each number below is a one-based position. “No (n)” means no match in the n results read. Zero indicates an empty response with a complete result set. A dash marks a query specific to another catalog.

| Query | npm | MCP Registry | Open VSX | VS Code Marketplace | Pi |
|---|---|---|---|---|---|
| `SpecTorque` | 1, 2, 3, 4, 5 | 1 | 1 | 1 | 1 |
| `Spec Torque` | 1, 2, 3, 4, 5 | No (0) | No (10) | No (10) | 1 |
| `spec review` | No (10) | No (0) | 5 | No (10) | 9 |
| `spec-driven development` | No (10) | No (0) | No (10) | No (10) | 8 |
| `requirements traceability` | No (10) | No (0) | 8 | No (10) | 1 |
| `acceptance criteria` | No (10) | No (0) | 2 | No (10) | 2 |
| `revisión de especificaciones` | 3 | No (0) | No (10) | No (10) | No (0) |
| `criterios de aceptación` | No (10) | No (0) | No (10) | No (10) | No (0) |
| `desarrollo guiado por especificaciones` | No (10) | No (0) | No (10) | No (10) | No (0) |
| `trazabilidad de requisitos` | No (10) | No (0) | No (10) | No (10) | No (0) |
| `SDD` | — | — | — | No (10) | — |
| `spec` | — | — | — | — | 42 |
| `specs` | — | — | — | — | 6 |

- **npm** returned [pi-spectorque](https://www.npmjs.com/package/pi-spectorque), [opencode-spectorque](https://www.npmjs.com/package/opencode-spectorque), [spectorque-codex](https://www.npmjs.com/package/spectorque-codex), [spectorque-claude](https://www.npmjs.com/package/spectorque-claude) and [spectorque](https://www.npmjs.com/package/spectorque) in that order for `SpecTorque`. For `Spec Torque` the order was core, Pi, Codex, Claude, OpenCode. The Spanish match at position 3 was Pi.
- **Open VSX** returned [jayanez.spectorque](https://open-vsx.org/extension/jayanez/spectorque) first for the brand, up from zero results in the [4 December baseline](listing-search-baseline-2026-12-04.md). **MCP Registry** returned [io.github.jayanez/spectorque](https://registry.modelcontextprotocol.io/v0/servers?search=SpecTorque&limit=10&version=latest) first on both dates.
- **VS Code Marketplace** used the [8 December gallery request](#vs-code-marketplace-search--prepublication-observation) with each query substituted for `TEXT`. The two original Spanish searches each reported 37,342 results, led by debuggers. Their relevance remains uncertain. In-editor position is unknown.
- **Pi** returned HTTP 403 for all 12 direct search requests (22:12:33–38 UTC). The signed-out [browser search](https://pi.dev/packages?q=SpecTorque&sort=downloads) succeeded in English with all types and Downloads selected. For `spec`, the browser loaded 48 results across two pages. The CSV records the first 42 through the match. The [5 December observation](#short-pi-queries) placed it at 117 for `spec` and outside all 25 for `specs`. The result totals changed and the sort label now reads Downloads.

The API searches ran signed out at 23:12:33–38 CET (22:12:33–38 UTC) with the baseline URLs, native order and no locale override. Pi browser readings ran at 23:14:48–23:15:03 CET (22:14:48–22:15:03 UTC). The ten shared queries include both Spanish baseline extensions. The three supplemental queries follow the earlier per-catalog observations.

### Direct checks and repository catalogs

All six direct requests returned HTTP 200 on 28 December. The five npm versions came from the exact package matches in the brand response. The table records the visible version separately from search position.

| Surface | CET / UTC | Evidence for 0.5.5 |
|---|---|---|
| VS Code Marketplace | 23:12:38 / 22:12:38 | [Listing](https://marketplace.visualstudio.com/items?itemName=jayanez.spectorque) showed `VersionValue` 0.5.5. |
| Open VSX | 23:12:38 / 22:12:38 | [Latest extension](https://open-vsx.org/api/jayanez/spectorque/latest) returned version 0.5.5. |
| MCP Registry | 23:12:38 / 22:12:38 | [Latest server](https://registry.modelcontextprotocol.io/v0/servers/io.github.jayanez%2Fspectorque/versions/latest) returned version 0.5.5. |
| Pi | 23:12:38 / 22:12:38 | [Package detail](https://pi.dev/packages/pi-spectorque) displayed pi-spectorque 0.5.5. |
| Codex | 23:14:33 / 22:14:33 | [Repository catalog](https://github.com/jayanez/spec-torque/blob/main/.agents/plugins/marketplace.json) listed `spectorque-codex` 0.5.5. |
| Claude Code | 23:14:34 / 22:14:34 | [Repository catalog](https://github.com/jayanez/spec-torque/blob/main/.claude-plugin/marketplace.json) listed `spectorque-claude` 0.5.5. |

The two repository manifests provide direct entries without a ranked search interface (`not searchable`, zero search results inspected). Discovery inside either native client remains unknown. The January +30 checks keep their scheduled dates.

## GitHub repository search · publication observation

The repository About description and four discovery topics were updated at the timestamp above, after the 4 December baseline. This event only measures the GitHub repository search result; it is not the 0.4.0 software publication. Searches used the unauthenticated GitHub Search API, `per_page=10`, no qualifiers or filters, the API's default relevance order and the exact fixed queries below. The returned `full_name` identifies SpecTorque at its observed one-based position; `outside first ten` means the target did not appear in the ten returned rows (or no rows were returned). The exact listing URL for every match is <https://github.com/jayanez/spec-torque>. The API request set no locale override.

| Query | Search URL | Results read | Position | Top ten |
|---|---|---:|---|---|
| `SpecTorque` | [search](https://api.github.com/search/repositories?q=SpecTorque&per_page=10) | 0 | outside first ten | No |
| `Spec Torque` | [search](https://api.github.com/search/repositories?q=Spec+Torque&per_page=10) | 10 | 10 | Yes |
| `spec review` | [search](https://api.github.com/search/repositories?q=spec+review&per_page=10) | 10 | outside first ten | No |
| `spec-driven development` | [search](https://api.github.com/search/repositories?q=spec-driven+development&per_page=10) | 10 | outside first ten | No |
| `requirements traceability` | [search](https://api.github.com/search/repositories?q=requirements+traceability&per_page=10) | 10 | outside first ten | No |
| `acceptance criteria` | [search](https://api.github.com/search/repositories?q=acceptance+criteria&per_page=10) | 10 | outside first ten | No |
| `revisión de especificaciones` | [search](https://api.github.com/search/repositories?q=revisi%C3%B3n+de+especificaciones&per_page=10) | 3 | outside first ten | No |
| `criterios de aceptación` | [search](https://api.github.com/search/repositories?q=criterios+de+aceptaci%C3%B3n&per_page=10) | 10 | outside first ten | No |

The queries were read successfully in the recorded observation window. A later repeat reached GitHub's unauthenticated search rate limit on six queries; that retry is not substituted for the complete successful capture above. This rank is one surface's metric and makes no ranking promise.

## Pi brand search · prepublication observation

On 5 December 2026 at 08:41 CET (07:41 UTC), the public [Pi package catalog](https://pi.dev/packages?name=SpecTorque) returned one organic result for `SpecTorque` under **All types** and **Most downloads**. The first result was [pi-spectorque 0.3.2](https://pi.dev/packages/pi-spectorque?name=SpecTorque), so top-ten presence was yes. Locale was English and the browser was signed out. The package detail page opened its screenshot dialog, but the old image URL returned HTTP 404 and the browser reported zero natural dimensions. This browser observation precedes the 0.4.0 package and retains the original HTTP-only baseline separately.

### Short Pi queries

On 5 December 2026, the signed-out English Pi catalog used **All types** and **Most downloads**. The target was [pi-spectorque 0.3.2](https://pi.dev/packages/pi-spectorque).

| Query | Organic results | Position | Top ten |
|---|---:|---|---|
| [`spec`](https://pi.dev/packages?name=spec) | 186 | [117, page 3](https://pi.dev/packages?name=spec&page=3) | No |
| [`specs`](https://pi.dev/packages?name=specs) | 25 | Absent from all 25 results | No |

Repeat these supplemental queries with the same filters at publication, +7 days and +30 days. The catalog searches package name, description and author. The candidate description contains “review specs before coding” and “spec-driven development (SDD)”. Check whether the package is returned once the catalog indexes the description. The selected ordering ranks matching packages by downloads.

## VS Code Marketplace search · prepublication observation

The 4 December baseline left the VS Code Marketplace search unmeasured. On 8 December 2026 at 13:01 CET (12:01 UTC) the signed-out Marketplace gallery API (`POST https://marketplace.visualstudio.com/_apis/public/gallery/extensionquery`, target `Microsoft.VisualStudio.Code`, search-text filter, `pageSize` 10, `sortBy` 0 for the default relevance order, `flags` 0) returned the following for the target `jayanez.spectorque`. The version in the listing was not read (the request used `flags` 0); the observation precedes the 0.4.0 package and is not a before/after comparison. The Extensions view inside the editor was not exercised, so this API result is not the in-editor rank. Listing URL: <https://marketplace.visualstudio.com/items?itemName=jayanez.spectorque>.

Request body per query (`TEXT` is the exact query; header `Accept: application/json;api-version=3.0-preview.1`): `{"filters":[{"criteria":[{"filterType":8,"value":"Microsoft.VisualStudio.Code"},{"filterType":10,"value":"TEXT"}],"pageNumber":1,"pageSize":10,"sortBy":0,"sortOrder":0}],"flags":0}`. Locale: queries were sent as written (English and Spanish), with no locale header. Profile: signed out. Filters: none beyond the VS Code target. The responses were not saved; the table is the evidence. For `SpecTorque` the API returned a complete result set of one, so top ten is yes.

| Query | Results read | Position | Top ten |
|---|---:|---|---|
| `SpecTorque` | 1 | 1 | Yes |
| `Spec Torque` | 10 | outside first ten | No |
| `spec review` | 10 | outside first ten | No |
| `spec-driven development` | 10 | outside first ten | No |
| `requirements traceability` | 10 | outside first ten | No |
| `acceptance criteria` | 10 | outside first ten | No |
| `revisión de especificaciones` | 10 | outside first ten | No |
| `criterios de aceptación` | 10 | outside first ten | No |
| `SDD` (supplemental) | 10 | outside first ten | No |

The two Spanish rows are weak signals: the gallery reported the same total (36053 matches) for both, and its first page was unrelated tooling, so it appears not to match the accented phrases. Read them as a query-handling limit of this API, not as a ranking. Repeat with the same request at publication, +7 days and +30 days after the 0.4.0 extension is published.

## Direct availability · 8 December 2026

Direct checks between 13:01 and 13:20 CET (12:01–12:20 UTC) on 8 December, after the search above (exact per-request times were not recorded), signed out, HTTP status only (availability, not rank): [VS Code Marketplace listing](https://marketplace.visualstudio.com/items?itemName=jayanez.spectorque) 200; [Open VSX API lookup](https://open-vsx.org/api/jayanez/spectorque) 404 (unchanged from the baseline); [Pi direct page](https://pi.dev/packages/pi-spectorque) 200; [ThinkRail public gallery](https://thinkrail.ai/extensions/) 200, and the served page text contained no SpecTorque entry (the page was not rendered in a browser, so a client-rendered list is unmeasured). `npm view spectorque dist-tags` returned `latest` 0.3.2 and `next` 0.3.2. No 0.4.0 listing exists yet, so the publication, +7 and +30 rows stay pending.

## Pinned media check · 8 December 2026

Same window as above. Each pinned URL was fetched signed out and its bytes compared by SHA-256 with the committed file in this repository. The check proves the URL serves the committed bytes, not that a client plays or renders it.

| Asset | Pinned URL | Status and type | Bytes match |
|---|---|---|---|
| `booking-evidence.png` | [raw, commit `14c97baf`](https://raw.githubusercontent.com/jayanez/spec-torque/14c97baf1b1f13ada5f6c6ddc1bd2123e929623c/docs/assets/listing/booking-evidence.png) | 200, `image/png` | Yes |
| `booking-difference.png` | [raw, commit `14c97baf`](https://raw.githubusercontent.com/jayanez/spec-torque/14c97baf1b1f13ada5f6c6ddc1bd2123e929623c/docs/assets/listing/booking-difference.png) | 200, `image/png` | Yes |
| `booking-review.mp4` | [raw, commit `14c97baf`](https://raw.githubusercontent.com/jayanez/spec-torque/14c97baf1b1f13ada5f6c6ddc1bd2123e929623c/docs/assets/listing/booking-review.mp4) | 200, `application/octet-stream` | Yes |
| `pi-booking-review.mp4` | [jsDelivr, commit `af6cacfa`](https://cdn.jsdelivr.net/gh/jayanez/spec-torque@af6cacfaa449742f91ad7c595f382fab96a77715/docs/assets/listing/pi-booking-review.mp4) | 200, `video/mp4` | Yes |

The Pi video is not present at commit `14c97baf` (HTTP 404 there); its listing and `integrations/pi/package.json` pin commit `af6cacfa`, which is the one checked.

## One search observation

Copy one record per query and surface; use one of the baseline queries or the additional canonical skill/repository query listed for that directory.

```text
surface:
event: baseline | publication | +7 days | +30 days | first indexed | direct availability
observed_at_local: YYYY-MM-DD HH:MM:SS TZ
observed_at_utc: YYYY-MM-DD HH:MM:SSZ
listing_version:
listing_url:
query:
query_url:
locale:
profile: signed out | signed in (identify account type, not personal credentials) | isolated client
filters: none | exact filters
sort: platform default | exact alternative
results_read: 0-10
match_position: 1-10 | outside first ten | unknown
top_ten: yes | no | unknown | not searchable
evidence: screenshot, saved response, or recording link
notes: include access/parse errors and relevant client/package version
```

Use the platform's first ten organic results in its native ordering. For a match, store its exact listing URL and one-based position. When there is no match, record the number of results inspected. Record `outside first ten` after inspecting ten results or confirming that the platform returned a complete result set of fewer than ten. Use `unknown` for errors, blocked access, incomplete results or an unverified match. A direct page check records availability and content, not search rank. A surface with no search is `not searchable` for ranking and receives a separately dated direct-entry verification.

## Fixed cross-catalog queries

Use the eight issue queries on each surface that supports them. Also repeat the two Spanish task queries where they were measured at baseline, so those results stay comparable.

- `SpecTorque`
- `Spec Torque`
- `spec review`
- `spec-driven development`
- `requirements traceability`
- `acceptance criteria`
- `revisión de especificaciones`
- `criterios de aceptación`

Baseline extensions: `desarrollo guiado por especificaciones` and `trazabilidad de requisitos`.

On skills directories, also search `jayanez/spec-torque`, `spec-author`, `spec-review` and `spec-refine` as separate records. Do not combine repository results with individual skill results.

Top-ten presence for task queries is an improvement metric. It is not a promised position or a publication gate.
