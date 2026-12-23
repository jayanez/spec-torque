# Hosted MCP server for any MCP client — draft

**Status: draft of 2026-12-18, updated 2026-12-19. The server, its protections, tests and bundle are in `src/remote` and `integrations/remote`. Since 0.5.2 it is deployed by the owner at `https://mcp.spectorque.dev/mcp` from a release tag (the job summary of `deploy-remote-mcp.yml` records which); directory submissions are tracked in [#343](https://github.com/jayanez/spec-torque/issues/343), not here.** The history below keeps the state at the time of each decision. Open points are marked **[D-n]** and collected at the end. The user-facing page (how to connect, tools, limits, support) is [hosted MCP server](../connect.md).

**Audience (owner decision 2026-12-18, #359).** The server is for any MCP client that can call a remote streamable-HTTP server, not for one vendor. The OpenAI plugin directory and the Anthropic directory (Claude) are two distribution targets of the same server, with the same URL and tools; ChatGPT and Claude.ai both call from their own servers. Only the submission details differ. The rest of this note was written while OpenAI was the first target and keeps that history in its decision log.

## Why

The first target was OpenAI:

On 2026-12-18 the OpenAI plugin portal refused the 0.5.1 skills ZIP: "Skills-only plugins are not accepted. We are not accepting more skills-only submissions at this time." The ZIP passed every local check ([directory candidates](../directory-candidates.md)). OpenAI's plugin documentation, read the same day, gives two ways for a plugin to be more than skills:

- a **remote MCP server**: streamable HTTP at a stable public HTTPS URL, with authentication `none`, `oauth` or `mixed`. Tunnels and local endpoints are refused for public submission;
- a **local (stdio) MCP server**, which is limited to approved partners on an allowlist.

OpenAI does not host MCP servers; the server runs on infrastructure the publisher operates. An MCP server cannot be added to an existing skills-only plugin, so the submission is a new plugin that includes the server from its first ZIP.

## Decision

- **Host: Cloudflare Workers, one provider only.** Start on the free plan (owner decision of 2026-12-18) with a byte limit on input; measure CPU on the real runtime (`workerd`) and move to the paid plan (about 5 USD a month) before the OpenAI submission if typical requests do not fit 10 ms with margin. Owner decision of 2026-12-18. Vercel was the alternative: its Hobby plan allows only personal or non-commercial use and pauses the whole account when a limit is exceeded, and Pro costs about four times the Workers paid plan. The free Workers plan caps CPU at 10 ms per request; measured on a laptop, one analysis takes under 1 ms for a typical feature, 7–13 ms for 56 KB and about 99 ms for 1.6 MB, so the free plan would fail intermittently. A second provider adds no availability for ChatGPT, which calls the single URL in the plugin's `mcp.json`, and doubles the privacy and abuse surface.
- **Handler: the official MCP SDK.** `createMcpHandler` from `@modelcontextprotocol/server`, the SDK the stdio server already uses, not Cloudflare's `agents` package (pre-1.0, pinned to an older SDK). The handler is a web-standard `fetch` handler, stateless per request.
- **Portability guard.** A CI test runs the same handler under Node, so moving to another host needs no rewrite of the tools.

The full comparison, with sources, is the research report kept with the owner (not in this repository).

## Scope

A separate entry point, for example `src/remote/worker.ts`. `src/mcp.ts` and its stdio behaviour stay as they are. The remote server imports only `src/core`, never `src/node`.

| Tool | Remote form |
|---|---|
| `analyze_specs` | as today with a document set |
| `export_report` | as today, without confirmed credit (that is read from disk) |
| `create_specs` | without `feature` |
| `refinement_context` | takes `content` instead of `path` |
| `propose_refinement` | takes `content` instead of `path` |
| `verify_changes` | takes `base` and `head`, two document sets, instead of a revision: runs the pure `compareChanges` and returns the same `ChangeReport`, with `base.requested` "supplied base set" and an empty `base.commit`, `head.uncommitted` false and scope mode `all`. Both sets share the 32 KB limit. No git is read, so renames and paths outside the sets are not seen |
| `spectorque_status` | takes `set` and a `view` of `status` or `roadmap`: runs `planningFor`, the pipeline of the stdio tool, on the planning files sorted by path, and returns the same `StatusReportV1` (checked against the local tool on the fixture in `tests/remote.test.ts`). `impact`, `changed` and `base` need git and are refused with a "local only" error; the `issues.json` export, `feature` and `paths` are not offered; `.spectorque.json` decisions do not apply, as for any supplied set |

`discover_specs` needs the work tree and stays local only; so do the git-backed forms of `verify_changes` (a revision) and `spectorque_status` (impact, changed). `compareChanges` and `planningFor` already lived in `src/core` (exported from `src/core.ts` for this entry), so nothing moved out of `src/node` and the stdio tools are unchanged. Every remote tool is annotated `readOnlyHint: true`, `openWorldHint: false`, `destructiveHint: false`. No tool writes anything; proposals are returned to the host.

The engine already runs without Node: `src/core` imports no `node:*` module, git or file system, and the browser workbench runs `analyze` client-side. A bundled probe with the `workerd` condition answered `initialize` and `analyze_specs` with no external imports, at about 206 KB gzip.

## Protections

- A byte limit of 32 KB on each request, below the engine's existing bounds.
- Origin and Host validation in front of the handler (the SDK does neither): any request carrying an `Origin` header is refused (hosted assistants such as ChatGPT and Claude.ai call server to server and send none; browsers cannot complete a call anyway: no CORS, `OPTIONS` is refused). Decision for now (#359a): the server is for server-to-server clients only; no CORS allowlist is offered, and browser-based MCP clients are not supported. `Host` must also match the pinned hostname.
- Worker invocation logs off (`invocation_logs = false`); the code logs no tool arguments or results. Nothing is stored.
- The domain-verification token served by the Worker itself at `/.well-known/openai-apps-challenge`, answering 200 with no redirect, and Cloudflare's bot protection checked so it does not challenge ChatGPT on `/mcp` or `.well-known`.
- Zone protections on `spectorque.dev` (#361), before the Worker and configured in the Cloudflare dashboard, not in this repository: WAF rules that block anything other than `POST /mcp` and the domain-verification path and any request with an `Origin` header, and a per-IP rate limit on `/mcp` (10 requests per 10 s, verified bots exempt). The in-Worker Rate Limiting binding is not added (#353): a request it blocks has already run the Worker and counts against the daily quota, and its counters are per location, so it would add no quota protection beyond the zone rule. It stays an optional defence in depth for later.
- `subscriptions/listen` is refused before the SDK handler (a batch holding one is refused whole, one error per request with an id), and `maxSubscriptions` is 0: the server is stateless and holds no streams.

## Measured CPU on workerd

Warm `analyze_specs` on the real runtime: about 1 ms at 2 KB, 3 ms at 20 KB and 5.5 ms at 45 KB; the first tool call on a cold isolate takes up to about 27 ms. Typical requests therefore fit the free plan's 10 ms with the 32 KB limit, but a cold start can exceed it.

Tools added by #359 (part b), measured the same way (Node, warm, 15 calls, laptop, about 30 KB of fixture documents in one request; not `workerd`): `spectorque_status` median 11 ms (status) and 7 ms (roadmap); `verify_changes` median 7 to 8 ms with two sets of about 14 KB each; `analyze_specs` at the same size 6 ms. The first call on a fresh Node process takes 6 to 71 ms (compilation). They cost roughly as much as one or two analyses, so the free plan's 10 ms is tight for them at the size limit, which is the existing paid-plan trigger in [D-3]; re-measure on `workerd` before the first listing.

Expected consequence, decided: a `spectorque_status` call near the 32 KB limit is expected to exceed the free plan's 10 ms and fail with error 1102 for that caller only. No per-tool size cap is added: the cost is linear in the input, the trigger to move to the paid plan is already [D-3], and the figures will be re-measured on `workerd` first. Superseded on 2026-12-19: the account is on Workers Paid with `cpu_ms = 200` ([D-3]).

Adversarial worst case (after #363, warm, on a laptop, at the 32 KB limit): one line of repeated `FR-001 MUST ` takes about 2.7 ms (about 160 ms and quadratic before); one long line of any of the seven backtracking practice terms takes about 1.5 to 2 ms (the E2.4 and E3.1 patterns were cubic); 32 KB of newlines takes 34 to 40 ms, lines of `MUST` about 27 ms and headings about 19 ms. Those last three are linear (about 1 to 4 µs per line) but above the free plan's 10 ms, and such requests still fail with error 1102 for the caller only; nothing else is affected. The backtracking rules were bounded in #363 (#352); the per-line cost on many short lines remains (linear).

## Trust boundary and governance

The hosted server is a new trust boundary: spec text the user gives ChatGPT is sent to a server this project operates. It is opt-in (installing the OpenAI plugin) and leaves local operation unchanged, so constitution principle 2 ("Local by default … Network operations are explicit") is still met. Owner decision of 2026-12-18 ([D-1]): no amendment; the boundary is documented in `docs/privacy.md`.

Changes that ship with the server, all in this branch:

- `docs/privacy.md`: a section on the hosted MCP server — what is received (arguments and host metadata), that nothing is stored or logged, the processor (Cloudflare), the network address it sees, who can call, where it runs (no region pinning), and how to stay local.
- `tests/privacy-surface.test.ts`: a separate rule for the remote entry, which may reach no outbound network code and must not import `src/node`. The stdio rule stays.
- `docs/architecture.md` and `docs/directory-candidates.md`.

The plugin listing text, the `mcp.json` and the hosted-tool wording of the skills belong to the plugin packaging step, not to this branch.

## OpenAI submission requirements (read 2026-12-18)

Stable HTTPS URL, typically ending in `/mcp`; domain verification; justified tool annotations; website, support, privacy policy and terms URLs; a demo video; exactly five positive and three negative test cases; release notes; a current tool scan. Guideline 1.1a requires functionality ChatGPT does not already provide; the case rests on the deterministic engine (scores, finding codes, cross-document references).

## Deployment

Deploy only from a release tag, through `.github/workflows/deploy-remote-mcp.yml`: a manual (`workflow_dispatch`) run with the input `tag` (a `vX.Y.Z` tag that exists), in the GitHub environment `remote-mcp` that holds `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. The job checks out the tag, runs `npm ci --ignore-scripts` and `npm run build:remote`, then `wrangler@4.176.0 deploy`, and writes the deployed tag, commit and wrangler version to the job summary: that is the record of what is live. Nobody deploys from a laptop or a branch, and the tag must be an ancestor of `main`. Wrangler is pinned by version, but its transitive dependencies are not locked. The Worker secret `OPENAI_APPS_CHALLENGE` is set once with `wrangler secret put` and is not touched by the workflow.

The hosted `tools/list` (names, input schemas, annotations, descriptions) and the server instructions are pinned by a snapshot, `tests/fixtures/remote/tools-list.json`, checked by `tests/remote-tools-snapshot.test.ts`. Changing a tool means updating the fixture on purpose in the same change (`UPDATE_SNAPSHOT=1 npx tsx --test tests/remote-tools-snapshot.test.ts`). The change is deliberate because OpenAI re-reviews a plugin's tools after publication, and Anthropic's directory reviews the server as well; a tool change after listing must be planned with that in mind.

## Order

1. Owner actions [D-3] and [D-5].
2. Remote entry, tools and protections, with the Node portability test and the privacy-surface rule.
3. `wrangler` measurement of cold and warm CPU on the real runtime; confirm the paid plan is enough.
4. Privacy and architecture docs.
5. Before any OpenAI submission (blocking):
   - (a) the engine bound is done for the backtracking rules (#363); the linear per-line cost on many short lines remains (about 20 to 40 ms at 32 KB), so the account moved to Workers Paid on 2026-12-19 and `wrangler.toml` sets `[limits] cpu_ms = 200` (about five times the 32 KB cost; the Paid default would be 30 s, billed);
   - (b) the zone rate limit and WAF rules on `/mcp` are applied (#361); Workers metrics (requests, errors, CPU) stay visible with logs off.
6. Deployment from a release tag with the workflow above (owner's account), and an end-to-end test in ChatGPT developer mode and in Claude.
7. New plugin ZIP with `mcp.json`, the skills and the hosted-tool wording, verified, then the owner's upload; the Anthropic directory submission uses the same server URL.

## Open points

- **[D-0] Decided 2026-12-18 (#359):** the server is for any MCP client, with OpenAI and Anthropic as two distribution targets. Browser clients are not supported for now (server-to-server only).

- **[D-1] Decided 2026-12-18:** no constitutional amendment.
- **[D-2] Decided 2026-12-18, revised the same day:** the server is served at `https://mcp.spectorque.dev/mcp`, a custom domain on the project's own zone `spectorque.dev` (registered by the owner in Cloudflare Registrar), with `workers_dev = false`. First choice was `*.workers.dev`; an adversarial and a counterfactual review of the plan reversed it before any URL was published: a published MCP URL cannot change without OpenAI support and Anthropic's server URL is not self-editable, a domain the project owns makes a later host move a DNS change, and the zone allows a rate-limiting rule before the Worker, which the in-Worker binding cannot provide (#361).
- **[D-3] Done:** the account moved to the Workers Paid plan on 2026-12-19, before the first listing, and `wrangler.toml` caps the CPU per request. Cloudflare account: created by the owner on 2026-12-18 on the free Workers plan; zone `spectorque.dev` on the free plan; the Worker `spectorque-mcp` is attached to `mcp.spectorque.dev` (the hostname pinned in `wrangler.toml`). The deploy token (template "Edit Cloudflare Workers") and the account ID are secrets of the GitHub environment `remote-mcp`. The custom domain is attached (#361).
- **[D-4] Decided 2026-12-18:** the plugin carries the MCP server and the three canonical skills (`spec-author`, `spec-review`, `spec-refine`); the canonical skills were left unchanged when this was decided, because they ship to every host and the hosted server was not deployed. Their `compatibility` wording about the seven read-only remote tools (discovery stays local; change verification and status take supplied text, except revisions, impact and changed) moves to the plugin packaging step, where the OpenAI plugin carries its own copy. The Codex Desktop skills (`spec-setup`, `spec-view`, `spec-workbench`) need the local viewer and are left out. The name (`spectorque`, shown as SpecTorque) and the listing text are settled: 0.5.5 was submitted on 2026-12-20 (#355).
- **[D-5]** In parallel: ask OpenAI whether the project qualifies for the local-MCP allowlist, which would keep everything local.
