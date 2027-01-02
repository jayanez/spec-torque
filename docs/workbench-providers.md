# Read provider specs in the standalone Workbench

[Guía en español](workbench-providers.es.md)

Provider connections are available from SpecTorque 0.6.0. Start the standalone
Workbench with `npx -y spectorque@latest serve --root .` and open the loopback
address it prints. All provider steps take place in the browser. Connections need this
standalone Workbench: the one that Claude Code, Codex, OpenCode or VS Code opens
does not accept them. What was checked with real accounts is in
[compatibility](compatibility.md#060-provider-sources-and-lifecycle).

1. Open **Sources**. **Local repository** is the default and works with the
   current Markdown workspace. Choose a provider to open its assistant.
2. **Authenticate.** Enter a read credential for that provider. **Create token**
   opens the provider's own token page in a new tab and names the minimum
   permissions. Azure and Jira also ask for the organization or site, as a name
   or a pasted URL, and for the kind of credential. Choose **Connect**. The Workbench verifies the credential
   and shows the authenticated account and the time left in the session. If it
   cannot connect, it says whether the provider rejected the token, denied access
   or does not know the organization or site. For a classic GitHub token without
   `read:project`, it names that permission.
3. **Choose the scope.** Pick the project from the list the credential can see.
   Azure then lists its area paths. Jira lists its paragraph custom fields and
   preselects one named for acceptance criteria. The field is optional: with
   **None: use the description**, only the description of each issue is read.
4. **Select items.** Azure lists the items of that area path, and Jira the
   issues of the project, with at most 10 result pages: up to 200 that can be
   chosen, besides those of a type that is not read. Items in an area below
   the chosen one are not included: choose that area to read them. The list is a
   tree by parent; an item whose parent is not in the list is marked **Parent not
   read**. **Add their children** adds every level under what is
   selected and says how many items that is; what does not fit in one read is
   counted as not added. A type that the
   [rules](lifecycle-provider-feasibility.md#how-a-type-becomes-a-kind) give no
   kind is listed above the items under **Other types**, with its count. Its control
   says **Not read**, and its items are left out, until you choose a kind in it. In an Azure area of more
   than 400 items, and when a Jira list stops before its end, a type has no
   count. An item whose type the provider did not send is counted there too, with
   no control. When Azure refuses or does not give the backlog levels, which say
   what each type is, the list says so. The choice is kept for
   this connection and project only; nothing is stored or written to the
   provider. Filter the list and select the items to read, or add identifiers by
   hand. **Reload list** asks the provider again and keeps your selection. A
   personal GitHub Project is read whole: the types that were not read appear in
   the summary of the capture, where **Read as** and **Read again** read the
   same scope with your choice. A type that GitHub did not send is called **Type
   not sent by GitHub**.
5. Choose **Read and open in Analyze**. Inspect the provenance summary or select
   an item to see its captured fields. A field with no mark was read; a warning
   and a short text mark one that was not received, is not supported, that the
   account may not see, or whose format is not proven. **Empty** and **Not part
   of this type** are not failures. Select a field name, or rest the pointer on
   it, to see its identifier and the reason of a warning. No identifier is shown
   in the line: two fields with one label are told apart by where they come from
   or by a number, and items outside the capture are numbered. In the provenance, the scope holds
   the project identifier and the capture date holds the revision,
   and a card without a key shows its type, which holds its identifier.
   **Evidence as text** lists everything. Above the fields, one line of the item
   says which relations (dependencies, parent, other links) were not read or were
   read in part. A gap that every item of the capture has alike is said once, in
   the summary under **What is missing**. When an item
   is partial because its dependencies or its parent were not read, it carries no
   other note about additional data and the summary does not count it. Other
   links never make an item partial, so they do not remove that note. A title
   that was not read is not shown as missing. A scope without a readable name is
   called by its provider, for example **Jira project**.
6. The source card at the top of the left panel shows the scope, coverage,
   account and time left. **Refresh** takes a new observation. **Change** reopens
   Sources, where you can disconnect or return to the previous review. The
   connection stays open while you visit other tabs, and the navigation bar says
   so. It ends when you disconnect, Sources shows another source, or 30
   minutes pass.
7. **Assessment**, beside **Evidence**, scores one feature of the capture as a
   local specification. Choose the feature and its plan, which is a document of
   the open repository or an item, change its items if needed, and select
   **Assess**. The result has the score, the dimensions, the findings and the 40
   practices. A finding or a cited line opens the **Original passage** with its
   item, field and revision. A feature without a plan, without tasks or with text
   that was not read has no total, and **What is missing** says why. A result says
   so when your choice or the capture changed after it. **Open profile** and
   **Download profile** use the same `source-profile` file as the CLI. All of it
   runs in the browser and writes nothing; **Export private report** downloads a
   file with the text of the items, after saying so. Assessment works on an
   imported capture too.

| Provider | You enter | You choose from lists | Credential |
|---|---|---|---|
| GitHub Projects | Token | Personal Project of the authenticated account | Classic token with `read:project`. Add `repo` for issues in private repositories. Fine-grained tokens cannot read personal Projects |
| Azure Boards | Organization, token | Project, area path, work items | Organization PAT with Work Items (Read) and Project and Team (Read), or a Microsoft Entra access token |
| Jira Cloud | Site, account email, token type, token | Project, acceptance criteria field, issues | API token with scopes `read:jira-work` and `read:jira-user`, or an API token without scopes |

Lists are bounded: at most 200 projects, areas or items that can be chosen, and 50 personal Projects.
A list says when it is incomplete. Item identifiers can be added by hand, also when the list does not load.
For Jira, select the token type: a token with scopes is sent only to
`api.atlassian.com` for that site, and a token without scopes only to the site
itself. Requests run when you connect, choose a scope or read. A session that
expires keeps your choices for the next connection.

For Jira, project and issue visibility can differ. For GitHub, a visible Project
can contain redacted cards, and the capture can reach a pagination limit. If a
classic token does not have `repo`, the summary says so next to those cards.
Draft cards are read with their description. For a pull request, only the title
and the Project fields are read. A pull request or an archived card will not be part
of a feature when a capture is assessed, in the **Assessment** tab or with `lifecycle-assess`. A draft
can be part of one. The blockers of an issue are read as its dependencies; an issue
whose blockers were not all read is marked partial. Its issue type, sub-issues, the issues
it blocks and the one it duplicates are read too. These relations can put into a capture the
names of repositories outside the Project, private ones included, that the token can read;
check them before you share a capture. The issue type says what an issue is: `Feature` a specification,
`Bug` or no type a requirement, and `Task` a task. An issue with any other type, or whose type
was not received (`REDACTED`), is not read. Choose **Read as** in the capture summary, or map it in the
`types` of a profile for the CLI. A read takes one request for every 20 cards (5 for
100 cards, 25 for 500), one more for each further page of field values or of relations, and
at most 100 of the latter. At worst, 500 cards take 1,651 requests; the Workbench discards
a read that lasts over 300 seconds, so select open cards or a smaller Project if it does. For Azure and Jira, a capture
holds the title, state and description of each item, and the acceptance criteria of each one that is not a task.
Azure marks which of those texts are Markdown; acceptance criteria written in Markdown are not
updated directly. Test Plans content is not read.
When the format of a text cannot be proven, its field is marked **Format not proven**, and its
card says that it is kept as HTML and is not updated; the summary counts those items, apart from
other missing data.
For Jira the criteria field is optional in the CLI: without `--criteria-field` the
specification is the description, and nothing says that criteria are missing. In the Workbench, choose **None: use the description**. A capture never records that field as not
applicable: when Jira leaves it out, it is unknown. The list of issues is incomplete
when Jira does not end it, repeats or empties its page token, sends a page that
adds no issue, or fails on a later page.
Each item also records its type,
parent and links where the provider sends them, and the capture names what it did not
capture: see [what a live capture records](lifecycle-provider-feasibility.md#what-a-live-capture-records).
Other text fields, such as those a team adds, are not read. A field that does not apply to an item's
type counts as read. A description that Jira leaves out of its
answer is shown as not received, never as empty. A capture holds at most 1 MB: when the scope is
larger, it keeps the first items that fit and says how many. Long descriptions fill it with fewer
items. A GitHub capture first drops links between issues, whole relations at a time, and marks them as
not fully read; only then does it leave items out. The CLI does the same when it writes a capture; `--account-id`, `--apply` and `--recover`
[stop instead](lifecycle-sync.md#review-and-apply). The
summary exposes incomplete coverage, even when some items read successfully.
A Jira capture is named by its project key and also keeps the internal project number.
Use the captured origin, scope, timestamp and revision to identify each observation.

Credentials go to the local server and expire after 30 minutes. The browser
clears the token field after submission. If a scope cannot be verified, check it
and choose it again. When Azure or Jira denies access to a request (403), the
message names the permissions and the connection stays open. Any other refusal
looks the same as an expired token, so the Workbench asks for your account again.
If the account answers, the token only lacks a permission or access to that
project, and the connection stays open too. If it does not answer, the connection
ends and your choices are kept.
This interface reads provider data. The hosted and embedded Workbenches and
MCP do not accept these provider credentials.

To inspect a saved capture offline, choose **Inspect a Lifecycle snapshot** in
**Sources** and select the JSON file. The same source selector provides local
reload, public GitHub repository search, Markdown files or folders, pasted drafts
and examples. The
[booking demo](lifecycle-demo.md) uses synthetic captures in English and
Spanish. The CLI capture guide remains available in the inspector.
