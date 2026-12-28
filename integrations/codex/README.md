# SpecTorque in Codex Desktop

![SpecTorque icon](https://raw.githubusercontent.com/jayanez/spec-torque/c3c4ea58eb86ae891869c447a1d91a888a703506/docs/assets/brand/icon-256.png)

The package includes the inline viewer, project MCP server, skills and local workbench. The workbench's **Planning** tab shows status, roadmap and impact reports; this host's MCP server does not include `spectorque_status`. Use Node 22.20 or later. The desktop scenario uses a local project or worktree.

**En español:** Vincula un worktree de confianza para abrir el visor integrado de Codex. Consulta la evidencia en la línea de origen y previsualiza cambios en el contexto. El motor local de análisis no necesita un modelo. La pestaña de planificación del banco de trabajo muestra informes de estado, hoja de ruta e impacto; el servidor MCP de este host no incluye `spectorque_status`.

Connecting Azure Boards, Jira Cloud or GitHub Projects is available only in the standalone workbench (`npx -y spectorque@latest serve --root .`), not in the one this plugin opens.

**Español:** La conexión con Azure Boards, Jira Cloud o GitHub Projects solo está disponible en el Workbench independiente (`npx -y spectorque@latest serve --root .`), no en el que abre este plugin.

![SpecTorque inline viewer in Codex Desktop, with the dimension scores and the first of five findings, captured from 0.6.0](https://raw.githubusercontent.com/jayanez/spec-torque/17dfc82d391ace1b5834f3e712807fa56d677c7a/docs/assets/panels/codex-desktop.jpg)

## Install and bind a worktree

1. Add this repository's marketplace and install the plugin:

   ```sh
   codex plugin marketplace add jayanez/spec-torque
   codex plugin add spectorque@spectorque --json
   ```

   The catalog installs the `spectorque-codex` npm package. Use the emitted `installedPath` in step 3. For an offline install, verify the release ZIP against its SHA-256 and extract it into a local marketplace directory, for example as `plugins/spectorque`, with this `.agents/plugins/marketplace.json` at the marketplace root:

   ```json
   {
     "name": "spectorque-local",
     "plugins": [{
       "name": "spectorque",
       "source": { "source": "local", "path": "./plugins/spectorque" },
       "policy": { "installation": "AVAILABLE", "authentication": "ON_INSTALL" },
       "category": "Developer Tools"
     }]
   }
   ```

2. For the offline route, run `codex plugin marketplace add .` and `codex plugin add spectorque@spectorque-local --json` from that marketplace root. Either route supplies the skills. The MCP connection comes from the trusted project.
3. In Codex Desktop, open the local worktree and trust the folder. In a local chat, type `$` and choose **Spectorque: Spec Setup** (`$spec-setup`). Confirm the displayed Git root and review the proposed `spectorque-workspace` block. Approve the write to the protected `.codex/config.toml` when prompted. Setup reports when the binding already matches the installed plugin and updates obsolete Node or runtime paths after approval. Invalid TOML and custom layouts that setup cannot validate are left for manual repair.
4. Once setup finishes, open a new local chat in the same worktree and invoke `$spec-view` from the `$` menu (optionally `$spec-view specs/001-booking` or `$spec-view changed`). The skill calls the read-only `open_spectorque` tool in the project MCP server. It takes one model turn. The inline viewer opens with **All documents** and supports feature selection and exact source evidence. **Changed on this branch** assesses every feature changed on the branch together and lists only those features to narrow to one. A scope that cannot be read (an unknown feature, an unusable base, no git work tree, an invalid `.spectorque.json`) fails in the tool with its cause instead of opening the viewer.

If you just ran setup and `open_spectorque` is unavailable in that chat, open a new local chat in the same worktree. Multiple installed copies of SpecTorque can show identical entries in the `$` menu. In **Plugins**, keep the intended copy enabled for this walkthrough. [Desktop qualification](../../docs/codex-desktop-probe.md#native-onboarding-2026-11-28-issue-117)

For manual setup or the workbench action, run `node /path/to/installed/plugin/setup-workspace.mjs /path/to/trusted/worktree [feature-id]`, quoting paths as needed. The script prints the project MCP block, environment action and terminal fallback. If you set up the viewer manually, merge the MCP block into `.codex/config.toml` and replace any earlier block for that server. For the action, create `.codex/environments/environment.toml` with the printed content, or merge the printed action into the existing file and keep the other actions and setup script. The skill can also show that action for manual setup. Bind each worktree separately, including linked worktrees. With a feature ID, the action and fallback open on that feature. On Windows the script prints the terminal fallback and omits the environment action.

## Open the workbench

Use one workbench per worktree. If one is already running, reuse it or stop it before switching launch methods. The workbench opens at `/` in the integrated browser.

| Launch | Open | Stop |
| --- | --- | --- |
| **Environment action** (recommended with approval-based permissions) | In a local chat, press **⌘K**, search for **Open SpecTorque workbench** and select **Run: Open SpecTorque workbench** under **Project**. Click the printed URL in the integrated terminal. The action runs in that terminal outside the model sandbox and takes no model turn. | Press **Ctrl+C** in the action's terminal, close its terminal tab, or archive the chat. |
| **Optional skill** (convenient with **Full access**) | In a local chat invoke `$spec-workbench`. It takes one model turn and opens the URL with `@Browser` when available. Under **Ask for approval**, the sandbox can deny the listener and Desktop can offer **Allow once**. If it finds an existing workbench for this worktree, it asks before reusing it. | For a skill-launched process, verify its command and worktree with `ps -p <PID> -o command=`, then run `kill -TERM <PID>`. When reusing a process, follow the original launcher's stop method. |

In the tested Desktop version the action needed a click on the terminal URL, and no action button appeared in the header. Switching chats left the action running. Closing the Desktop window with the server active was untested. [Desktop qualification](../../docs/codex-desktop-probe.md#workbench-launch-in-codex-desktop-2026-11-28-issue-116)

## Review and export

Open **Preview a change**, enter the proposed line and inspect the exact diff. For a proposal from the inline viewer, open the running workbench’s loopback URL with `?review=1` in the integrated browser. Copy the data from **Review in local workbench**. Paste it, verify the review and explicitly approve or reject the displayed change. Refresh the original scope in Codex after approval. A stale or different worktree review is rejected.

Use **Export in local workbench** to select the scope data and paste it into the same loopback URL with `?export=1`. Download JSON or ZIP there. Export checks the worktree and revision. Refresh and copy a new selection if the revision changed.

## If the chat is in another worktree

A binding is written for one worktree. If a `.codex/config.toml` from another checkout reaches a worktree (it was committed, or copied), the server would read that other checkout. When the Codex host reports that the chat works in a different work tree than the bound one, `open_spectorque` still opens the viewer and adds a warning, without paths, to run `$spec-setup` in this worktree and open a new chat. The warning is advisory: the server never takes its root from the host. Why: [Codex root binding](../../docs/codex-binding.md).

## Update and remove

On update, run `codex plugin marketplace upgrade spectorque` and reinstall the plugin (offline: verify and extract the replacement ZIP into the marketplace source and reinstall). Run `$spec-setup` in each affected worktree to check and repair the MCP binding, and replace the action command separately if you use it. Then start a new local chat. To remove the integration for a worktree, stop the workbench using the method in the table, remove its `spectorque-workspace` block and **Open SpecTorque workbench** action, and open a new chat. When the plugin is no longer needed, run `codex plugin remove spectorque@spectorque` and `codex plugin marketplace remove spectorque` (offline: `spectorque@spectorque-local` and `spectorque-local`).
