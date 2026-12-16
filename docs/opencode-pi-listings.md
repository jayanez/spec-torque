# OpenCode and Pi listing candidates

Use the [shared listing kit](listing-kit.md) for the name, icon, Spanish copy and discovery terms. This handoff covers [#204](https://github.com/jayanez/spec-torque/issues/204).

## OpenCode 2.x

SpecTorque opens a terminal panel with the `/spectorque` command. Choose a feature, inspect findings at the source line and preview a change before applying it. The panel runs local analysis without a model turn.

The [OpenCode README](../integrations/opencode/README.md) includes the observed terminal panel. The [compatibility record](compatibility.md) identifies OpenCode 2.1.4 and the package version used for that evidence. Repeat qualification with the 0.4.0 package before claiming support for that release.

The official [OpenCode build guide](https://opencode.ai/docs/build/plugins/) describes the 2.x npm route: export `./tui` and list a TUI-only package under `plugins` in `cli.json`. `opencode-spectorque` follows that route.

### Submission states

Preparation, submission, eligibility and acceptance are separate states. Last checked 16 December 2026 (first read 8 December 2026). The cross-directory record is the [directory observations](directory-candidates.md#directory-observations) table, tracked in [#343](https://github.com/jayanez/spec-torque/issues/343).

| Route | Prepared | Submitted | Eligible | Accepted |
|---|---|---|---|---|
| Official ecosystem page | Draft below | Not submitted | Unknown: the page is V1-only (`services/site/src/docs/v1/content/ecosystem.mdx`, `dev` branch of `anomalyco/opencode`); no 2.x destination verified | Not started |
| Awesome OpenCode | Draft below | Not submitted | **No** on 16 December 2026: 2 stars (25 required); created 16 November 2026, so the 30 days are reached. On 8 December 2026: 1 star | Not started |
| opencode.cafe | Not prepared | Not submitted | Unknown: a reviewed submission form ([guidelines](https://www.opencode.cafe/guidelines)) | Not started |

The channels sweep reports the star count as `directory-awesome-opencode-ineligible` until it reaches 25 ([releases](releases.md#directories)). Also observed on 8 December 2026 with the GitHub API and `gh`: commits within 90 days; no SpecTorque file or pull request in Awesome OpenCode's `data/plugins/`, and no near-duplicate name. Re-run the checks on the submission day; the star count is not under this project's control.

### Official ecosystem entry draft

The [OpenCode ecosystem page](https://opencode.ai/v1/docs/ecosystem/) is the only editorial route found. It is V1 documentation (`services/site/src/docs/v1/content/ecosystem.mdx` in [anomalyco/opencode](https://github.com/anomalyco/opencode)); the unversioned URL redirects to it and asks for a pull request. SpecTorque supports OpenCode 2.x only, so submit after the maintainers confirm a 2.x destination. The Plugins table takes a name and a one-line description:

| Name | Description |
|---|---|
| [opencode-spectorque](https://github.com/jayanez/spec-torque) | Review specs in OpenCode 2.x with source-line evidence and reviewed changes. Local analysis, no model turn. |

### Awesome OpenCode draft

The [contribution rules](https://github.com/awesome-opencode/awesome-opencode/blob/main/contributing.md) (also summarized in the [platform notes](listing-platforms.md#opencode-and-awesome-opencode--204)) ask for one kebab-case YAML file in `data/plugins/`, a tagline of at most 120 characters, the supported major versions, a commit within 90 days and no duplicate. The optional `min_version` is omitted: 2.1.4 is the lowest release exercised, not a verified floor. Submit as `data/plugins/spectorque.yaml` once eligible.

```yaml
name: SpecTorque
repo: https://github.com/jayanez/spec-torque
tagline: Review software specifications in OpenCode 2.x with exact source evidence.
description: OpenCode 2.x only, not V1. Terminal plugin for local specification review in spec-driven development (SDD). Run /spectorque to choose a scope, see findings at their source lines, and preview proposed changes before applying them. Analysis runs locally and uses no model turn.
```

## Pi

The [Pi package page](https://pi.dev/packages/pi-spectorque) belongs to the existing npm package. The 0.4.0 candidate retains `pi-package` and uses an immutable PNG link. Record whether the image loads on the published card and on its detail page.

The candidate `pi.video` points to the [silent MP4](https://cdn.jsdelivr.net/gh/jayanez/spec-torque@af6cacfaa449742f91ad7c595f382fab96a77715/docs/assets/listing/pi-booking-review.mp4) at the immutable GitHub commit that added it. The CDN returned HTTP 200 as `video/mp4`, supported a 64-byte range request with HTTP 206 and served bytes matching the committed file. The in-app browser played the MP4 directly and reported 22.96 seconds, 1440 × 810 and no media error. The published Pi card still needs a playback check after the package is indexed.

Observed on 16 December 2026: the direct page showed `pi-spectorque` 0.5.1, and the ThinkRail catalog listed the same version. Observed on 8 December 2026: the [direct page](https://pi.dev/packages/pi-spectorque), the pinned `pi.image` (`image/png`) and the pinned `pi.video` (`video/mp4`) each returned HTTP 200. Card and detail-page rendering of the new media stays unobserved until a version carrying this manifest is published and indexed.

Coordinate the Pi manifest with [#205](https://github.com/jayanez/spec-torque/issues/205). Record installation, direct page and search visibility separately in the [measurement log](listing-search-measurements.md).

## Candidate checks on 5 December 2026

| Route | Observed result |
|---|---|
| OpenCode V2 local ZIP | OpenCode 2.1.4 on macOS arm64 with Node 22.20.0 installed the extracted candidate in isolated profiles. The EN and ES walkthroughs passed. The qualifier covered terminal panels, reviewed changes and the workbench handoff. Source commit `4639078`, version 0.3.2, ZIP SHA-256 `6b0bf7196f8de2456317ebf56c540fe7953ff8c425d138270367711e939a4c24`. |
| Pi published npm package | Pi 1.6.1 installed `npm:pi-spectorque@0.3.2` in a temporary project. Offline `/spectorque` returned the expected finding at `specs/booking/spec.md:5`. The source matched the original bytes. |
| Pi local tarball and video | Pi 1.6.1 installed the packed candidate from `4639078` offline and opened the interactive review. The [silent MP4](https://cdn.jsdelivr.net/gh/jayanez/spec-torque@af6cacfaa449742f91ad7c595f382fab96a77715/docs/assets/listing/pi-booking-review.mp4) reproduces four observed terminal screens from that run, cropped to omit startup diagnostics and temporary paths. It shows the finding picker, source evidence, before and after wording, and **Keep unchanged**. A byte comparison after rejection confirmed the original source. Tarball SHA-256 `16027ebf38669cdd2727174cc4c886279ac99d45359ed5cf75f0e6c4f112c195`. |
| Pi direct listing and media | The public 0.3.2 page returned HTTP 200. Its npm metadata still references `pi.jpg`, which returned 404. The replacement PNG at the pinned revision returned HTTP 200 as `image/png`. A direct HTTP query returned 403. The browser search later returned the package first for `SpecTorque`; the public screenshot dialog loaded no image pixels. See the [dated observation](listing-search-measurements.md#pi-brand-search--prepublication-observation). |

MP4 transcript: Run `/spectorque` on the booking draft, select finding 1 and read line 5. Preview a proposal to ask for a maximum response time. Choose **Keep unchanged** to leave FR-001 intact.

Transcripción: Ejecuta `/spectorque` en el borrador de reservas, selecciona el primer hallazgo y consulta la línea 5. Previsualiza una propuesta que pide definir el tiempo máximo de respuesta. Elige **Keep unchanged** para conservar FR-001.

The public 0.4.0 install and gallery playback checks are pending. Preserve the media commit when merging this PR so its pinned URL stays reachable.
