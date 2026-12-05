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
description: OpenCode V2 terminal plugin for local specification review. Run /spectorque to choose a scope, see findings at their source lines, and preview proposed changes before applying them.
```

## Pi

The [Pi package page](https://pi.dev/packages/pi-spectorque) belongs to the existing npm package. The 0.4.0 candidate retains `pi-package` and uses an immutable PNG link. Record whether the image loads on the published card and on its detail page.

For the gallery video, use an isolated Pi client and the public [room booking draft](../fixtures/en-draft/specs/booking/spec.md). Open the `/spectorque` widget, select the unbounded wording finding for FR-001, show the file and line evidence, then preview a clarification and choose **Keep unchanged**. Show the observed Pi and SpecTorque versions in the video caption or nearby copy. Verify that the source stays unchanged. Use an immutable public video URL only after checking that the host serves a video type the gallery can play.

Coordinate the Pi manifest with [#205](https://github.com/jayanez/spec-torque/issues/205). Record installation, direct page and search visibility separately in the [measurement log](listing-search-measurements.md).


## Candidate checks on 5 December 2026

| Route | Observed result |
|---|---|
| OpenCode V2 local ZIP | OpenCode 2.1.4 on macOS arm64 with Node 22.20.0 installed the extracted candidate in isolated profiles. The EN and ES walkthroughs passed. The qualifier covered terminal panels, reviewed changes and the workbench handoff. Source commit `4639078`, version 0.3.2, ZIP SHA-256 `6b0bf7196f8de2456317ebf56c540fe7953ff8c425d138270367711e939a4c24`. |
| Pi published npm package | Pi 1.6.1 installed `npm:pi-spectorque@0.3.2` in a temporary project. Offline `/spectorque` returned the expected finding at `specs/booking/spec.md:5`. The source matched the original bytes. |
| Pi local tarball and video | Pi 1.6.1 installed the packed candidate from `4639078` offline and opened the interactive review. The [silent MP4](assets/listing/pi-booking-review.mp4) reproduces four observed terminal screens from that run, cropped to omit startup diagnostics and temporary paths. It shows the finding picker, source evidence, before and after wording, and **Keep unchanged**. A byte comparison after rejection confirmed the original source. Tarball SHA-256 `16027ebf38669cdd2727174cc4c886279ac99d45359ed5cf75f0e6c4f112c195`. |
| Pi direct listing and media | The public 0.3.2 page returned HTTP 200. Its npm metadata still references `pi.jpg`, which returned 404. The replacement PNG at the pinned revision returned HTTP 200 as `image/png`. Gallery search for `SpecTorque` returned HTTP 403, so its rank remains unknown. |

MP4 transcript: Run `/spectorque` on the booking draft, select finding 1 and read line 5. Preview a proposal to ask for a maximum response time. Choose **Keep unchanged** to leave FR-001 intact.

Transcripción: Ejecuta `/spectorque` en el borrador de reservas, selecciona el primer hallazgo y consulta la línea 5. Previsualiza una propuesta que pide definir el tiempo máximo de respuesta. Elige **Keep unchanged** para conservar FR-001.

The public 0.4.0 media and install checks are pending. Set `pi.video` once an immutable URL has been verified for playback by the Pi gallery.
