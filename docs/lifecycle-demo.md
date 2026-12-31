# Replay the booking example offline

[Guía en español](lifecycle-demo.es.md)

For direct read-only provider connections in the standalone Workbench (0.6.0 or later), see the [Workbench walkthrough](workbench-providers.md).

Use Node.js 22.20 or later and an installed CLI of the same version as these
fixtures (0.6.0 or later), with `git` on the `PATH`. From the repository root or the unpacked CLI
package, run the replay with the absolute path to the installed CLI entry point.

```sh
node fixtures/lifecycle/replay.mjs /path/to/installed/spectorque/dist/cli.js
```

The six output lines cover Azure DevOps, Jira Cloud and GitHub Projects in
English and Spanish. The replay starts each CLI invocation with a network
guard scoped to the Node process, supplies no provider credentials and removes its temporary files.

1. **Inspect an external-only capture.** The booking item shows the 60-minute
   rule and its separate prohibition on charging an expired booking. Azure
   preserves the HTML, Jira preserves ADF and GitHub preserves Markdown. An
   unknown dependency remains visible in the capture.
2. **Compare in hybrid mode.** The replay commits the Markdown specification,
   plan and task of each language (`fixtures/lifecycle/git/`) to a temporary Git
   repository and reads them from that commit. The committed 30-minute rule
   gives the common capture and the local copy. GitHub takes the Markdown lines
   as written; Azure and Jira keep their own HTML and ADF markup around the Git
   sentence. The external capture still has 60 minutes. The profile assigns
   authority for the criteria to the local side. The report identifies an
   external change, proposes a local update for review and finds the Git design
   unchanged. Field values and profiles use stable item IDs.
3. **Inspect the proposed batch.** The unknown predecessor blocks the update.
   The plan has zero operations and reports `unobserved-predecessor`. This
   demonstrates how an incomplete capture affects planning.

Before it starts, the replay checks every fixture listed in `SHA256SUMS`.

The fixtures and replay use synthetic data. To check a live lab, follow the
[installed CLI journey](lifecycle-sync.md). In that journey, the terminal shows
the selected operations and their digest. Azure can write directly with a
revision guard. Jira waits for a manual edit and verifies it by reading the
field and history. After an interruption, supply the original inputs to
`--recover` and review any remaining operations against a fresh capture.
See the [capability matrix](lifecycle-provider-feasibility.md#observed-candidate-capabilities)
for the scope of the service evidence.

To inspect the same snapshots visually, choose **Inspect a Lifecycle snapshot**
under **Sources** in the Workbench and select a fixture. See [offline inspection](planning.md#inspect-an-offline-lifecycle-snapshot).

## Capture a personal GitHub Project

Set `SPECTORQUE_GITHUB_TOKEN` in the local process environment. A classic
personal access token can use `read:project` for the personal Project. The
token also needs access to any underlying issues you intend to capture.
Use a dedicated credential with the least access available for your setup.

```sh
spectorque lifecycle-read github-projects --tenant OWNER --project 7 --language en > github-capture.json
spectorque lifecycle-snapshot github-capture.json
```

Open the file in the Workbench Lifecycle inspector. The capture records the
Project item IDs separately from linked content and keeps Project field values
separate from Issue state. Inaccessible content and unsupported field values
produce partial coverage. Generate another capture to refresh the observation.
The authenticated Project route is read-only and supports personal Projects on
GitHub.com. Organization Projects are tracked in #475 and wider relationship
coverage in #281.

A parent Issue is identified when it also appears in the capture. Each Issue records its issue type and ID as its `type`, and reads its sub-issues, the Issues that block it or that it blocks, and the one it duplicates, up to 100 per relation and 100 links per item. A related Issue without a card in the Project is named by repository and number and is not read. A relation that was cut, refused or not received is partial or unknown, never empty; an Issue whose blockers were not all read is partial. The evidence is synthetic: no live read has used these fields yet (#281).

For any of the three providers, open **Prepare a provider capture** in the
Workbench Lifecycle inspector. Enter the provider scope and prepare the Bash
or Zsh command. Set credentials in your terminal, run the command and import
the resulting JSON. The generated command protects an existing output file.
