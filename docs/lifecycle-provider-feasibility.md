# Lifecycle source trust and provider feasibility

Documentation baseline dated 2026-12-17 for [#270–#273](https://github.com/jayanez/spec-torque/milestone/5). The first matrix records expected API behavior. The [observed candidate capabilities](#observed-candidate-capabilities) record the narrower service evidence. Live routes without observations remain unknown.

## Source trust

- A portable profile defines one provider and its proposed scope, mappings and field owners. Treat profiles, imported text, extension settings and URLs as untrusted data. A credential-free local process can inspect imported snapshots without establishing a trusted provider session.
- Bind explicit consent to the resolved workspace, provider origin, stable project and account IDs, scope and reviewed mapping revision. Establish read and write authority separately. Opening a workspace, changing files or receiving an MCP request cannot initiate a provider refresh, sign-in or write. Revalidate effective authority on every remote operation and invalidate affected approvals on a scope, actor, origin, project or capability change.
- Prefer provider-managed, delegated credentials. Keep access and refresh tokens in the provider's session or the OS credential store. Pass them only to the scoped client in Node. Browser and agent interfaces receive capability states and minimal selected context. Deep links must come from the trusted binding and target identity. Imported hyperlinks cannot establish a trusted destination.
- Store private snapshots and journals in user-local storage outside the checkout, scoped by workspace, effective identity, provider origin and project. Provide explicit removal by binding. On logout, revocation or identity change, stop surfacing cached payloads to the new session and invalidate approvals. Do not remove pending receipt history before the user can reconcile or deliberately purge it. Show the data and scope before exports. Sanitize errors, logs and qualification artifacts, including provider responses and redirects. A previously exported copy remains under the user's control.
- Require explicit selection before sharing private excerpts with a model. Keep provider payloads out of launch arguments, clipboard transfers, prompt context and screenshots by default. Application operations remain available through the bound local CLI or workbench.

## Documented behavior and required observations

| Operation | Azure DevOps Services | Jira Cloud | GitHub Projects v2 |
|---|---|---|---|
| Authenticate and scope | Delegated Entra identity scoped to organization and project. Check Area Path and Wiki permissions separately. | Bind OAuth or an authorized provider-managed session to the selected site and account. Check accessible resources and operation-specific scopes and rights. | Bind actor, Project and underlying repositories. Independently check Project and repository access. |
| Discover and read | Use WIQL with bounded batches of up to 200 IDs. Retain revision, original HTML, relation direction and Wiki ETag. Report omitted items as incomplete coverage. | Use enhanced JQL with bounded page tokens. Bind stable issue and custom field IDs in their effective contexts. Preserve ADF structure and reread the actual issue before review. | Bound nested GraphQL pagination for items, fields and values. Distinguish Issue, DraftIssue, PullRequest, archive and redaction. Process partial errors with data. |
| Create and edit | Read process metadata. Test revision-protected patches and Wiki If-Match, including a stale edit. A successful validation-only call is a separate observation. | Check create and edit metadata for the effective actor. Preserve untouched ADF nodes. Use assisted execution until lossless edits and conditional safety are demonstrated for each direct operation. | Model Issue creation, membership, draft conversion, fields and links as separate effects. A client mutation ID is not a concurrency or deduplication guarantee. |
| Transition and consolidate | Discover effective states and rules. Verify closure and reopening and reread linked or consolidated Wiki/Epic content separately. | Discover valid transition IDs and screen fields. Check required resolution and its readback by stable issue ID. | Verify Project Status option and Issue state independently. Observe automation, archive effects and multi-Project membership where visible. |
| Throttle and recover | Observe Retry-After, including on success. Reconcile a lost acknowledgement by reading the target before retry. | Observe 429 and delayed indexing. Verify by stable issue ID when known and record uncertainty when lookup cannot determine the result. | Check REST and GraphQL budgets and nested cursors. Recover an existing Issue before retrying an interrupted Project add. |
| Restricted access | Test restricted Area Paths, custom processes and separate Boards/Wiki rights under #315. | Test issue security, scoped fields and distinct edit/transition rights under #316. Jira Free alone does not demonstrate these controls. | Test organization policies, restricted Projects and hidden repository content under #317. |

Use [Microsoft Entra guidance](https://learn.microsoft.com/en-us/azure/devops/integrate/get-started/authentication/entra?view=azure-devops), the [Work Item Update contract](https://learn.microsoft.com/en-us/rest/api/azure/devops/wit/work-items/update?view=azure-devops-rest-7.1) and the [Wiki update contract](https://learn.microsoft.com/en-us/rest/api/azure/devops/wiki/pages/create-or-update?view=azure-devops-rest-7.1) for Azure DevOps. Use [Jira OAuth](https://developer.atlassian.com/cloud/jira/platform/oauth-2-3lo-apps/), [Jira issue APIs](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/) and [enhanced search](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-search/) for Jira. Use [GitHub Projects automation](https://docs.github.com/en/issues/planning-and-tracking-with-projects/automating-your-project/using-the-api-to-manage-projects) and the [Projects GraphQL reference](https://docs.github.com/en/graphql/reference/projects) for GitHub.

For each live check record provider, environment and actor aliases, effective permissions, client/API version, storage mode, source revision, action, expected and observed result, sanitized evidence, package digest and limitations. Classify the route as direct, assisted, blocked or unknown. Use separate outcome fields for pending, mismatched and verified execution. Missing permission blocks the route. An ambiguous observation leaves it unknown. Only a readback matching the approved values completes an assisted change.

## Observed candidate capabilities

On 2026-12-20, the installed technical candidate 0.5.5 at
`6b67baec8f8d14d521e6d10969f1dbdc615fe6b6` completed the bilingual
external-only criteria round trip in disposable labs. The CLI reread all four
changes and restorations. The final fields matched the initial HTML and ADF.
The table reports effective permissions for the observed routes.

| Route | Mode and evidence | Effective permissions | Remaining limits |
|---|---|---|---|
| Azure Boards criteria | Direct, two Agile stories, exact HTML and next-revision readback | Selected project and Area Path access, permission to read and update the selected work items | Wiki, restricted identity, other processes, transitions and hybrid live execution remain unqualified |
| Jira Cloud criteria | Assisted, two team-managed stories, exact ADF plus matching history | Site and issue access, editable custom criteria field, readable issue history, signed-in UI account | The UI save is non-atomic. Company-managed, restricted identity, transitions and hybrid live execution remain unqualified |
| GitHub Projects | Synthetic snapshot inspection and offline reconciliation | None for the replay | Live read, write and transitions for this candidate are unavailable through the Lifecycle CLI |
| Local hybrid destination | Synthetic local write and recovery tests on Linux with procfs | Read and write access to the selected workspace file | Native host workflows and live hybrid end-to-end operation remain unqualified |

The CLI has read personal GitHub Projects since [#415](https://github.com/jayanez/spec-torque/pull/415), after this
candidate.

Follow the [offline demo](lifecycle-demo.md) for all three formats and the
[installed CLI journey](lifecycle-sync.md) for the two lab routes.

## Standalone Workbench scope

The observations above apply to the build they name. The provider sessions are
described in the [Workbench guide](workbench-providers.md), and what was read with
real accounts, with its limits, in [compatibility](compatibility.md#060-provider-sources-and-lifecycle).

| Route | Included in 0.6.1 | Evidence boundary |
|---|---|---|
| Azure Boards | Read selected work items, with their descriptions, from a single project and exact Area Path, chosen from lists in the Workbench, using Microsoft Entra or a read PAT | Read live with a PAT in one Agile project. Entra tokens, other processes and restricted Area Paths were not. The reads were made with 0.6.0 development packages, before descriptions were read |
| Jira Cloud | Read selected stories, tasks and subtasks, their descriptions and one optional criteria field, chosen from lists in the Workbench, with an API token with scopes through `api.atlassian.com` or one without scopes on the site | Read live in team-managed projects with an API token with scopes, through `api.atlassian.com`. A token without scopes, company-managed projects and restricted issues were not. The project style is not checked. The reads were made with 0.6.0 development packages, before descriptions were read |
| Personal GitHub Projects on GitHub.com | Read a selected personal project and visible linked Issues, preserving unknown and partial coverage | Read live with classic tokens, with and without `repo`. Access to private Projects and linked Issues varies by credential; organization Projects are tracked in #475 |
| Local repository and capture files | Continue using repository specs or import a saved capture | A fixture or imported capture does not establish current provider access |

## Capture selected items from the CLI

Run `spectorque lifecycle-read` explicitly with one tenant, one project and the IDs you
want to read. The command prints a snapshot to standard output. Use a private
directory if you save it. The snapshot can then be opened with `lifecycle-snapshot`.

```sh
spectorque lifecycle-read azure-devops --tenant sandbox --project Lab \
  --area 'Lab\Booking' --ids 4,6,8 --language en
spectorque lifecycle-read jira-cloud --tenant sandbox --project LAB \
  --criteria-field customfield_10042 --ids LAB-1,LAB-3,LAB-5 --language en
```

Add `--profile <file>` to read types that the provider's rule does not cover, or to read one as another kind: see [how a type becomes a kind](#how-a-type-becomes-a-kind). The profile must be of the same provider, origin and project; its scope and mode are not checked. The command only reads it.

For Azure DevOps, supply a delegated bearer token in `SPECTORQUE_AZURE_ACCESS_TOKEN`
or a PAT in `AZURE_DEVOPS_PAT`. Use the token for the selected organization. For
Jira use `SPECTORQUE_JIRA_EMAIL` and `SPECTORQUE_JIRA_API_TOKEN` from the local
credential environment. This Jira route uses Basic authentication on the Jira site,
or, with `--scoped-token` for an API token with scopes, on `api.atlassian.com` for
that site. The command names on standard error what it did not read.
Use numeric issue IDs to continue following an issue after a key change.

For Jira, `--criteria-field` is optional. A project without a paragraph field for
acceptance criteria is read without it: the specification of an issue is then its
description, and the capture records no criteria field and does not say that
criteria are missing or unread. No changelog is read either. With the field, a
story records it as before: `null` is empty, and a field that Jira leaves out of
the answer is unknown. A capture never records it as `not-applicable`, because
none of the requests that are made gives documented proof that a field does not
apply to an issue. A write needs the field: `lifecycle-reconcile --apply` and
`--recover` refuse to run without it. The local session accepts a scope without
it, and so does the Workbench, where the field is optional.

The Workbench list of issues follows `nextPageToken` of
[the JQL search](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-search/)
up to 200 issues, with at most 10 requests. It says that it is incomplete when
there are more, when Jira does not end it, when a token is empty or repeated or a
page adds no issue, or when a later page meets a server or network failure. A null
token or `isLast: true` ends the list, and a refusal or a rate limit fails it whole. This rests on the published contract and has been tested with
fixtures only.
Credentials and provider URLs are independent of any loaded file.

The capture preserves HTML and ADF and reports incomplete coverage when requested
records are omitted, excluded by scope or linked to an uncaptured dependency.
Azure leaves empty fields out of its answer. A missing description, or missing acceptance criteria, are recorded as empty when the item's type defines that field, and as not applicable when the definition of the type was read and lacks it. That takes one more read per type, of its list of fields; when the read fails, or lists nothing, they stay unknown. A description or acceptance criteria are kept as Markdown when the answer of Azure marks them so and as HTML otherwise.

A bug keeps its text in "Repro Steps" (`Microsoft.VSTS.TCM.ReproSteps`), which [only the Bug type has](https://learn.microsoft.com/en-us/azure/devops/boards/queries/titles-ids-descriptions?view=azure-devops); [the Basic process has no bugs](https://learn.microsoft.com/en-us/azure/devops/boards/backlogs/manage-bugs?view=azure-devops). It is captured under that name, beside the description and by the same rules of format and absence, for the type `Bug`, for a type in the bug category and for any other item that holds a value in it. The request names no fields, so a type without the field is never asked for it. That the answer then holds every field with a value is an assumption: the [reference](https://learn.microsoft.com/en-us/rest/api/azure/devops/wit/work-items/get-work-items-batch?view=azure-devops-rest-7.2) does not say so, in 7.1 or 7.2, and no live read has confirmed it. If one were left out of a bug, its type would be asked about, and it would be recorded as empty. Limit: an empty one is not recorded for a bug type with another name whose kind comes from a profile. The repro steps are only read: nothing plans, retires or writes them. When a profile maps them, a synchronization plan names them as `read-only` and plans the other fields.

Azure documents that mark, `multilineFieldsFormat`, in [version 7.2 of the batch read](https://learn.microsoft.com/en-us/rest/api/azure/devops/wit/work-items/get-work-items-batch?view=azure-devops-rest-7.2), still a preview. Only the batch read of a capture asks for `api-version=7.2-preview.1`; every other request, the item list and the writes included, uses 7.1. That read is repeated once with 7.1, and the rest of the capture uses 7.1, when Azure answers it with HTTP 400 and an error type that refuses the version (`VssVersionOutOfRangeException`, `VssVersionNotSupportedException` or `VssInvalidPreviewVersionException`), or with a 400 that names no readable type. Microsoft does not document how a refused version is answered; this is still to be confirmed. No other answer, no authentication, permission, throttling, not-found, server or network failure, falls back.

On 7.2, a field with no mark, or marked `html`, is HTML, and a field marked `markdown` is Markdown, whatever the case or outer spaces. The reference does not say that no mark means HTML: that is SpecTorque's reading until a live read confirms it. Any other mark or shape, and on 7.1 a text without one of those two marks, leaves the format unproven: the text is kept as HTML, a field `format:<field ID>` is recorded as unknown, so its item is partial, and the text is neither written over nor offered by a synchronization plan (`unproven-format`).

The full move to 7.2 is reviewed before each release, because a preview version [can be deactivated 12 weeks after the version is released](https://learn.microsoft.com/en-us/azure/devops/integrate/concepts/rest-api-versioning?view=azure-devops). That this read gets the mark has not been confirmed with a real account.

Test Plans content is not read: a link to it, such as a test result, is kept as a link of kind `other` with the address that Azure sends, and a link to a test case as `test`. Saved queries are not read, and Azure gives one revision per work item, not one per field. The time of a query is kept only when the query returns it; the capture does not use queries today. Jira sends an empty description as `null`; one that is left out of the answer stays unknown. Azure uses exact Area Path membership and native predecessor links. Jira uses inward Blocks links. Dependency coverage refers to functional predecessor links among the selected items. Azure source identity uses the tenant organization URL on visualstudio.com. Authenticated REST requests use dev.azure.com with the same tenant.

## What a live capture records

A live capture is version 1.1 of the contract. It keeps what the provider already sends for the fields it asks for, and makes no additional request, except for the further pages of a GitHub relation and the two questions about the [Azure process](#how-a-type-becomes-a-kind).

| | Azure DevOps | Jira Cloud | GitHub Projects |
| --- | --- | --- | --- |
| `type` | work item type name | issue type name and ID | issue type name and ID; without one, `Issue`, `DraftIssue`, `PullRequest` or `REDACTED` |
| `parent` | parent relation | `parent` field | the parent Issue, when its card is in the capture; otherwise unknown, or forbidden when GitHub says so |
| `links` | every relation except attachments, parent and predecessors | issue links; partial, because subtasks and development links are not asked for | sub-issues (`child`), issues it blocks (`blocks`) and `duplicateOf` (`duplicate`); unknown for drafts and pull requests |
| `stateCategory` | category of the state in the process: `Proposed` is open, `InProgress` and `Resolved` are in progress, `Completed` is closed and `Removed` is removed; otherwise unknown | status category | open or closed Issue; otherwise unknown |
| `milestones` | unknown | unknown | unknown (forbidden for a redacted card) |

`blocks` means that the item blocks its `target`. "Depends on" stays in `dependencies` only. A link without a work item or issue, such as a branch, a commit or a hyperlink, keeps its address as the provider sends it. So do the Azure links to a work item of another organization (`System.LinkTypes.Remote.*`), and a remote predecessor leaves the item partial because `dependencies` cannot name it.

What is missing from an answer is read as none only when the answer is whole. A Jira issue is asked for with `failFast=true`: the [REST API](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/#api-rest-api-3-issue-issueidorkey-get) states that the whole request then fails if one field fails to load, and otherwise it answers without that field. This rests on the published contract and was not reproduced against a site. A GitHub Issue with a `null` parent in a page that carried errors has an unknown parent, or a forbidden one when a `FORBIDDEN` error names it.

### How a type becomes a kind

An item is read as a `specification`, a `requirement`, a `decision` or a `task`. The first answer counts:

1. The `types` of the profile: an entry with the ID of the type, and otherwise an entry without an ID that has its name. An entry with an ID never matches by name.
2. The rule of the provider, in the table.
3. No answer: the item is not read, and `unread` gives its type and how many there are, as `type-not-mapped`. A type that was not received is treated so too.

| | `specification` | `requirement` | `task` |
| --- | --- | --- | --- |
| Azure DevOps | a type on a portfolio backlog | a type on the requirement backlog, or in the bug category | a type on the iteration backlog |
| Jira Cloud | `hierarchyLevel` of 1 or more | level 0 named `Story`, `Historia`, `Historia de usuario`, `Bug` or `Error` | subtasks, a level under 0, and level 0 named `Task` or `Tarea` |
| GitHub Projects | issue type `Feature` | issue type `Bug`, or an issue without a type | issue type `Task`, and drafts |

Azure DevOps answers with the levels of the project in [`processconfiguration`](https://learn.microsoft.com/en-us/rest/api/azure/devops/work/processconfiguration/get?view=azure-devops-rest-7.1), so a custom process follows its own levels. `Issue` is on the requirement backlog of the Basic process and [on no backlog in Agile or CMMI](https://learn.microsoft.com/en-us/azure/devops/organizations/settings/work/customize-process-backlogs-boards?view=azure-devops): there it is read only with a mapping. A bug is a requirement whatever backlog a team shows it on. The levels are asked for once, only when the profile does not cover every type that was found; if they cannot be read, the capture stops, because no type could be told from another, and the error says which answer came and that a profile with those types avoids the request. The states come from [`backlogconfiguration`](https://learn.microsoft.com/en-us/rest/api/azure/devops/work/backlogconfiguration/get?view=azure-devops-rest-7.1), asked for once without a team. If that fails, the categories are unknown and the capture goes on. Both need the same `vso.work` scope as the items.

Jira sends the [level of the type](https://developer.atlassian.com/cloud/jira/platform/swagger-v3.v3.json) (`IssueTypeDetails`) with each issue, in company-managed and team-managed projects. When it is missing, only the names of level 0 are used, so an epic is not read. GitHub's [default types](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/managing-issue-types-in-an-organization) can be renamed; one with another name needs a mapping. None of this has been confirmed with a live read.

Only an issue that GitHub shows, and that is not archived, has the kind of its type. A pull request, an archived card or a card that was not disclosed stays a `task` that cannot be part of a feature, and no mapping changes it. A mapping of `DraftIssue` applies to drafts. An issue whose type is not read leaves the capture, but the parent and dependencies of other issues still name it by its card.

A token that cannot read issue types gives every issue the type `REDACTED`. To read them as before 0.7.0, map that name:

```json
"types": [{ "type": { "name": "REDACTED" }, "kind": "requirement" }]
```

The acceptance criteria are read for every kind except `task`. A synchronization uses the mappings of its profile each time it reads the provider. The Workbench has no profile: it applies the rule of the provider, and then what a person chooses under **Read as** for the current connection and project.

### GitHub relations

The GitHub reader asks each Issue for [`issueType`, `subIssues`, `blockedBy`, `blocking` and `duplicateOf`](https://docs.github.com/en/graphql/reference/issues). `blockedBy` fills `dependencies`. A related Issue with a card in the capture is named by the card ID; any other one by `owner/repository#number`, and it is not read as part of the Project.

Each connection has its own cursor: 50 entries with the card and at most two further pages, up to 100 per relation, and at most 100 further pages in one capture, those of `blockedBy` first. An item holds at most 100 links. `links` is `observed` only when its three relations were read whole, `unknown` when none was received and `partial` otherwise: a limit, a `null` entry, a count larger than the entries received, an error of GitHub or a repeated cursor. Links carry no reason. Blockers that were not read whole add the `dependencies` field, `forbidden` when a `FORBIDDEN` error names them and `unknown` otherwise. A count of no blockers keeps `dependencies` empty and known. An issue type that was not received is the type `REDACTED` without an ID, also when the two reads below leave in doubt whether the issue has none; the capture does not record why. Without a mapping of that name the issue is not read. When the items do not fit in 1 MB, links are cut before any card and marked `partial`; cutting only links changes no coverage of an item or of the capture, and no notice says so.

When GitHub refuses the query, the page and the rest are read without the relations and with the issue type. If that is refused too, or the refusal names the issue type, they are read as before these fields were asked for. When it answers with a 502, a 504 or more than 4 MB, or does not answer within 15 seconds, they are read without the relations and with the issue type. A refused field that takes its Issue with it has that page read both ways, without the issue type only when that is the refused field, and every error of both answers stays; if the second read fails, the first is kept. A page is also read a second time, without the relations, when an issue has no type beside an error that does not say what it is about: the type that the second answer gives, or that there is none, is used. It stays not received when that answer has such an error too, when an error names the type, after a rate limit, which is not pressed further, and when the page was already being read without the relations, because the same query would be repeated. A 401, a 403 or a rate limit, primary or secondary, is not retried this way, and after a refused or limited further page no more relations are asked for; the capture is then partial.

A read takes one request per 20 cards, 5 for 100 and 25 for 500, plus one per further page of fields or relations. The worst case for 500 cards is 1,651 requests, without counting the repeats that a `Retry-After` asks for: 25 pages of cards, each asked for twice and one of them a third time, 3 further pages of fields per card and 100 of relations. The Workbench discards a read that lasts over 300 seconds, so the worst case fits only below 0.18 seconds per request, which has not been measured. A page of cards asks for at most 3,420 nodes, under the [limit of 500,000](https://docs.github.com/en/graphql/overview/rate-limits-and-query-limits-for-the-graphql-api). GitHub allows 5,000 points an hour; by its published formula each of these requests costs about one point. `rateLimit.cost` is not recorded: the capture contract has no member for it. Token permissions for the new fields are not published per field, and resource limits and the real cost can only be confirmed with a live read, which has not been made.

`unread` names what the read did not capture: `type-not-mapped`, `outside-scope` and `limit`, and `not-received` for an item that was asked for and not returned. Azure and Jira do not say whether such an item was deleted or is hidden from the account, so it is never recorded as `forbidden`. A card that GitHub reports as `REDACTED` stays among the items, with unknown coverage and forbidden fields. A capture with something in `unread` is not complete.

An entry of `unread` can have `parents`: which of its items are under an item (`observed`, with its `id`) and which have no parent (`absent`). It comes from the answer that was already read, and an item that is not there has an unknown parent: one that was not received, one whose relations could not be read, or a GitHub issue whose parent has no card. Items under one parent share a row, so a capture grows with its items. When a capture does not fit in 1 MB, the parents of `unread` go first, all of them, and no item is left out because of them. A file without `parents` is read as before.

A Jira issue that was received and not read is named by its ID, as the captured ones are and as Jira names a parent, whether it was asked for by ID or by key; `keys` holds its key, which is what the texts show. One that was not received keeps the name that was asked for, because Jira gave no other. An entry without `keys` shows its identifiers.

A GitHub card whose Project field values did not all arrive has the field `project-fields` as unknown: no values in the answer, an entry that is null or lacks its value or its field, a repeated field, or a further page that failed, was not valid or is beyond the limit. The values that arrived are kept. Values of a kind that the query does not read, such as labels or assignees, leave the card partial without that field. A Jira issue whose links could not be read, or with a link that names no issue, has `dependencies` as unknown, as in the other two providers.

This CLI path covers explicitly selected items. Saved queries, JQL, Wiki, OAuth
3LO and synchronization have their own acceptance checks.

## Prepare a laboratory round trip

Keep the initial capture in private storage. For the booking lab, prepare the
desired criteria from that capture with the installed CLI. The command
requires exactly one 30-minute value per selected story and changes only that
value. Jira uses the laboratory field `customfield_10042`.

```sh
spectorque lifecycle-round-trip raise baseline.json STLAB-1,STLAB-2 raise
```

Use the generated profile and desired snapshot with the installed CLI's
`lifecycle-reconcile --apply` command, the baseline as both provider and common
snapshot, and the explicit provider and account arguments. Preserve the receipt.
Capture the provider again and verify both 60-minute criteria before preparing
the restoration.

```sh
spectorque lifecycle-round-trip restore baseline.json STLAB-1,STLAB-2 restore observed.json
```

For Azure use the same commands with story keys `4,5`. For restoration, use the
newly observed capture as both provider and common snapshot. This binds the
compensating plan to its current revision. The command rejects a field that
differs from both approved values. After applying restoration, capture the
provider once more and compare the entire criteria fields to the baseline.
Keep unknown and inaccessible observations pending.
