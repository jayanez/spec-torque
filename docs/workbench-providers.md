# Read provider specs in the standalone Workbench

[Guía en español](workbench-providers.es.md)

This walkthrough applies to the installed 0.6.0 candidate. Use the reviewed
package named in the [qualification record](https://github.com/jayanez/spec-torque/issues/421).
Published 0.5.5 remains the stable version. Open the candidate's standalone
Workbench at its loopback address. All provider steps take place in the browser.

1. Open **Sources**. **Local repository** is the default and works with the
   current Markdown workspace. Choose a provider to enter its scope.
2. Enter a read credential issued for that provider and scope. Use the narrowest
   available access and keep the credential in the local form.
3. Choose **Connect**. The Workbench verifies the selected scope, displays the
   authenticated account when available and shows the session expiration time.
4. Choose **Read and open in Analyze**. Inspect the capture summary or select an item to see
   its original field evidence, revision and coverage. Choose **Refresh and open in Analyze**
   for a new observation.
5. Use **Change source…** to reopen Sources. Refresh a connected capture, disconnect explicitly, or return to the previous review. Selecting a different provider closes the prior connection.

| Provider | Scope | Credential |
|---|---|---|
| Azure Boards | Organization label, project name or ID, exact Area Path and comma-separated work item IDs | Microsoft Entra access token or organization PAT with Work Items read access |
| Jira Cloud | Site label before `.atlassian.net`, team-managed project, criteria field such as `customfield_12345`, and comma-separated issue IDs or keys | Account email and API token compatible with the selected site |
| GitHub Projects | Account login and personal Project number on GitHub.com | Explicit token with Project read access and access to the intended linked Issues |

For Jira, project and issue visibility can differ. For GitHub, a visible Project
can contain redacted cards, and the capture can reach a pagination limit. The
summary exposes incomplete coverage, even when some items read successfully.
Use the captured origin, scope, timestamp and revision to identify each observation.

Credentials go to the local server and expire after 30 minutes. The browser
clears the token field after submission. If a scope cannot be verified or access
is denied, check the selected scope and credential before connecting again.
This interface reads provider data. The hosted and embedded Workbenches and
MCP do not accept these provider credentials.

To inspect a saved capture offline, choose **Inspect a Lifecycle snapshot** in
**Sources** and select the JSON file. The same source selector provides local
reload, public GitHub repository search, Markdown files or folders, pasted drafts
and examples. The
[booking demo](lifecycle-demo.md) uses synthetic captures in English and
Spanish. The CLI capture guide remains available in the inspector.
