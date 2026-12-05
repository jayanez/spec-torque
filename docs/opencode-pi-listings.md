# OpenCode and Pi listing candidates

Use the [shared listing kit](listing-kit.md) for the name, icon, Spanish copy and discovery terms. This handoff covers [#204](https://github.com/jayanez/spec-torque/issues/204).

## OpenCode V2

SpecTorque opens a terminal panel with the `/spectorque` command. Choose a feature, inspect findings at the source line and preview a change before applying it. The panel runs local analysis without a model turn.

The [OpenCode README](../integrations/opencode/README.md) includes the observed terminal panel. The [compatibility record](compatibility.md) identifies OpenCode 2.1.4 and the package version used for that evidence. Verify the 0.4.0 package in a clean V2 client profile before updating that record.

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
