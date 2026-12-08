# Official publication references for SpecTorque

Checked on 4 December 2026 for the 0.4.0 discovery work. These are provider requirements and current observations. For listing copy and media, see the [shared listing kit](listing-kit.md). For versioning and release approvals, see [Releases](releases.md).

## Codex and OpenAI Plugin Directory · #203

- **Repository marketplace.** Use the Codex plugin documentation and manifest contract for installation and presentation. Check the installed repository entry in Codex Desktop with its real logo, description and inline viewer. [Codex plugin documentation](https://learn.chatgpt.com/docs/plugins) · [Codex manifest implementation](https://github.com/openai/codex/blob/main/codex-rs/core-plugins/src/manifest.rs).
- **Public skills-only ZIP.** OpenAI accepts a standalone skills ZIP. The public portal excludes packages that declare `apps`, include `.app.json` references, or declare lifecycle hooks. Prepare three skills for user-provided documents and link to the repository installation for the viewer. Keep upload validation, provider review and publication as distinct observations. [Upload and submit](https://developers.openai.com/plugins/deploy/submission).
- **Submission metadata.** Use up to 25 keywords. For the Codex-format ZIP include `logo` and `composerIcon` with paths relative to the package root. The existing square PNG meets the documented image dimensions and size if included in the ZIP. Recheck the public metadata limits against the exact manifest format before uploading. [OpenAI package fields and listing metadata](https://developers.openai.com/plugins/deploy/submission#listing-metadata).
- **Local MCP exception.** OpenAI documents desktop-only Local MCP submissions for approved partners with an allowlisted submitting organization. This is a separate eligibility check. The general submission guide still excludes packages with app references and the desktop-only guide does not establish an exception for the existing viewer package. SpecTorque eligibility for local MCP was unverified. [Desktop-only plugins](https://developers.openai.com/plugins/deploy/desktop-only).

## Claude Code and Anthropic directory · #203

- **Repository marketplace.** The entry supports `displayName`, `category` and search `tags`. Align them with the plugin manifest and verify the installed listing. [Marketplace fields](https://code.claude.com/docs/en/plugins/marketplace-reference#plugin-entries) · [Plugin manifest](https://code.claude.com/docs/en/plugins/manifest-reference).
- **Public directory.** Choose **Plugin bundle** and give the GitHub repository, branch or tag, and folder containing `.claude-plugin/plugin.json`. Anthropic scans that folder. Stage a self-contained candidate with the runtime, skills, media and legal files it references. Validation applies to a commit. Run the local validator and then verify the portal's separate checks, review and publication. [Submit a plugin](https://claude.com/docs/plugins/submit) · [Pre-submission checklist](https://claude.com/docs/plugins/pre-submission-checklist).

## OpenCode and Awesome OpenCode · #204

- **OpenCode V2.** Its official build guide documents npm publication and `cli.json` for a TUI-only package. The package should export `./tui`. Qualify an installation from the packed or published artifact and record the OpenCode version used. [Build and publish a plugin](https://opencode.ai/docs/build/plugins/) · [Plugin configuration](https://opencode.ai/docs/plugins/).
- **Official ecosystem page.** The unversioned ecosystem URL redirects to the **V1** docs. A corresponding V2 editorial listing route was unverified. Use the V2 npm route and keep any editorial submission pending until the correct V2 destination is confirmed. [OpenCode ecosystem](https://opencode.ai/v1/docs/ecosystem/).
- **Awesome OpenCode.** This community-maintained directory documents a single YAML record in `data/plugins/`, a tagline capped at 120 characters, an accurate statement of V1/V2 support, at least 25 stars and 30 days of repository age. On 4 December the SpecTorque repository had one star and was created on 16 November 2026. A submission is ineligible as of this check. [Community contribution rules](https://github.com/awesome-opencode/awesome-opencode/blob/main/contributing.md).

## Pi · #204

The `pi-package` keyword makes the npm package eligible for discovery. The `pi` manifest supports `image` and `video` as gallery previews. Preserve the existing extension and skills entries, pin the media URLs to their public commits, and check package installation, direct page, loaded media and catalog search. The 0.3.2 direct listing was reachable, but its advertised preview URL returned HTTP 404. [Pi package guide](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/packages.md) · [SpecTorque direct listing](https://pi.dev/packages/pi-spectorque).

## ThinkRail · #205

npm installation by package source and catalog discovery are distinct. Catalog eligibility calls for the `thinkrail-extension` keyword and a valid `thinkrail` manifest. For a server-only extension the API 1.0 fields include `api: "1.0"`, `server` and an optional `title`. The catalog uses the npm description. The guide says gallery and client omit manifest preview images. Verify the packed server descriptor in ThinkRail on a disposable workspace and retain the Pi entry. Check Browse and the public gallery after publication. [Build an extension](https://thinkrail.ai/docs/build-an-extension/) · [Extension API reference](https://thinkrail.ai/docs/extension-reference/) · [Public gallery](https://thinkrail.ai/extensions/).

## Portable skills, FindSkills and skills.sh · #206

- **Agent Skills.** Keep one canonical directory per skill and its matching `name` in `SKILL.md`. Describe when to use it and the environment it requires. Preserve English and Spanish usage examples. [Agent Skills specification](https://agentskills.io/specification).
- **FindSkills.** The site lists a search endpoint. Its terms refer to `/submit`, which returned HTTP 404 signed out. The published contact is `mail@findskills.org`. The submission path remains unverified; on 8 December `/submit` still returned HTTP 404 and the anonymous search quota ended after six queries. See the [skills listing status](skills-directories.md#listing-status). [FindSkills developer endpoints](https://findskills.org/#machine-readable-endpoints) · [FindSkills terms and contact](https://findskills.org/terms/).
- **skills.sh.** Use the official CLI for a clean install from the repository with `DISABLE_TELEMETRY=1`. Record each canonical slug and public search result separately. Installation verification with telemetry disabled does not establish public ranking. [CLI reference](https://www.skills.sh/docs/cli) · [CLI source and commands](https://github.com/vercel-labs/skills/blob/main/docs/commands.md) · [FAQ](https://www.skills.sh/docs/faq).

## Existing release channels

| Channel | Publication reference | SpecTorque application |
|---|---|---|
| npm | [Package metadata](https://docs.npmjs.com/cli/v11/configuring-npm/package-json/) · [Trusted publishing](https://docs.npmjs.com/trusted-publishers/) · [Dist-tags](https://docs.npmjs.com/adding-dist-tags-to-packages/) | Validate the five packed packages and use the repository release workflow for publishing and dist-tag changes. |
| VS Code Marketplace | [Publish and update VS Code extensions](https://code.visualstudio.com/api/working-with-extensions/publishing-extension) | Verify the extension ID, published prerelease and installation in a trusted workspace. |
| Open VSX | [Open VSX publishing guide](https://github.com/eclipse-openvsx/openvsx/wiki/Publishing-Extensions) | Verify publisher agreement, namespace access and VSIX publication independently from the VS Code Marketplace. The SpecTorque direct API lookup returned HTTP 404. |
| MCP Registry | [Registry publishing quickstart](https://github.com/modelcontextprotocol/registry/blob/main/docs/modelcontextprotocol-io/quickstart.mdx) · [Registry](https://registry.modelcontextprotocol.io/) | Match `server.json` and npm package identity, use the authorized GitHub namespace, then verify the registered version through the registry. |
| GitHub Releases | [GitHub release management](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository) | Verify the tagged release and downloadable files. Pin external media URLs to public commit SHAs. |
