# OpenCode and Pi listing candidates

Use the [shared listing kit](listing-kit.md) for the name, icon, Spanish copy and discovery terms. This handoff covers [#204](https://github.com/jayanez/spec-torque/issues/204).

## OpenCode V2

SpecTorque opens a terminal panel with the `/spectorque` command. Choose a feature, inspect findings at the source line and preview a change before applying it. The panel runs local analysis without a model turn.

The [OpenCode README](../integrations/opencode/README.md) includes the observed terminal panel. The [compatibility record](compatibility.md) identifies OpenCode 2.1.4 and the package version used for that evidence. Repeat qualification with the 0.4.0 package before claiming support for that release.

The official [OpenCode build guide](https://opencode.ai/docs/build/plugins/) describes the V2 npm route. The known [ecosystem page](https://opencode.ai/v1/docs/ecosystem/) is the V1 page. An official editorial destination for V2 remains unverified.

### Awesome OpenCode draft

The [contribution rules](https://github.com/awesome-opencode/awesome-opencode/blob/main/contributing.md) require 25 stars and 30 days of repository age. The GitHub API reported one star and a creation date of 16 November 2026 on 5 December 2026. Recheck both thresholds and search for duplicates before submitting this draft as `data/plugins/spectorque.yaml`.

```yaml
name: SpecTorque
repo: https://github.com/jayanez/spec-torque
tagline: Review software specifications in OpenCode with exact source evidence.
description: OpenCode V2 terminal plugin for local specification review in spec-driven development (SDD). Run /spectorque to choose a scope, see findings at their source lines, and preview proposed changes before applying them.
```

## Pi

The [Pi package page](https://pi.dev/packages/pi-spectorque) belongs to the existing npm package. The 0.4.0 candidate retains `pi-package` and uses an immutable PNG link. Record whether the image loads on the published card and on its detail page.

The candidate `pi.video` points to the [silent MP4](https://cdn.jsdelivr.net/gh/jayanez/spec-torque@af6cacfaa449742f91ad7c595f382fab96a77715/docs/assets/listing/pi-booking-review.mp4) at the immutable GitHub commit that added it. The CDN returned HTTP 200 as `video/mp4`, supported a 64-byte range request with HTTP 206 and served bytes matching the committed file. The in-app browser played the MP4 directly and reported 22.96 seconds, 1440 × 810 and no media error. The published Pi card still needs a playback check after the package is indexed.

Coordinate the Pi manifest with [#205](https://github.com/jayanez/spec-torque/issues/205). Record installation, direct page and search visibility separately in the [measurement log](listing-search-measurements.md).

## Candidate checks on 5 December 2026

| Route | Observed result |
|---|---|
| OpenCode V2 local ZIP | OpenCode 2.1.4 on macOS arm64 with Node 22.20.0 installed the extracted candidate in isolated profiles. The EN and ES walkthroughs passed. The qualifier covered terminal panels, reviewed changes and the workbench handoff. Source commit `4639078`, version 0.3.2, ZIP SHA-256 `6b0bf7196f8de2456317ebf56c540fe7953ff8c425d138270367711e939a4c24`. |
| Pi published npm package | Pi 1.6.1 installed `npm:pi-spectorque@0.3.2` in a temporary project. Offline `/spectorque` returned the expected finding at `specs/booking/spec.md:5`. The source matched the original bytes. |
| Pi local tarball and video | Pi 1.6.1 installed the packed candidate from `4639078` offline and opened the interactive review. The [silent MP4](assets/listing/pi-booking-review.mp4) reproduces four observed terminal screens from that run, cropped to omit startup diagnostics and temporary paths. It shows the finding picker, source evidence, before and after wording, and **Keep unchanged**. A byte comparison after rejection confirmed the original source. Tarball SHA-256 `16027ebf38669cdd2727174cc4c886279ac99d45359ed5cf75f0e6c4f112c195`. |
| Pi direct listing and media | The public 0.3.2 page returned HTTP 200. Its npm metadata still references `pi.jpg`, which returned 404. The replacement PNG at the pinned revision returned HTTP 200 as `image/png`. A direct HTTP query returned 403. The browser search later returned the package first for `SpecTorque`; the public screenshot dialog loaded no image pixels. See the [dated observation](listing-search-measurements.md#pi-brand-search--prepublication-observation). |

MP4 transcript: Run `/spectorque` on the booking draft, select finding 1 and read line 5. Preview a proposal to ask for a maximum response time. Choose **Keep unchanged** to leave FR-001 intact.

Transcripción: Ejecuta `/spectorque` en el borrador de reservas, selecciona el primer hallazgo y consulta la línea 5. Previsualiza una propuesta que pide definir el tiempo máximo de respuesta. Elige **Keep unchanged** para conservar FR-001.

The public 0.4.0 install and gallery playback checks are pending. Preserve the media commit when merging this PR so its pinned URL stays reachable.
