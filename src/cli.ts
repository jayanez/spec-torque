#!/usr/bin/env node
import { readPlanning } from './node/planning.js';
import { planningText } from './core/planning.js';
import { LifecycleSnapshotError, snapshotFile, snapshotJson, type CaptureLimit } from './core/lifecycle.js';
import { LifecycleProfileError, parseSourceProfile, rebindProfile } from './core/lifecycle-profile.js';
import { lifecycleReviewText, reviewLifecycleItem } from './core/lifecycle-review.js';
import { inspectLifecycle, lifecycleInspectionText, lifecycleRebindText } from './core/lifecycle-inspection.js';
import { profileFileStates } from './node/lifecycle-profile-files.js';
import { isLifecycleView } from './core/lifecycle-status.js';
import { assessLifecycle, FeatureLimitError } from './core/lifecycle-assessment.js';
import { assessmentChoices, LifecycleChoiceError } from './core/lifecycle-defaults.js';
import { writePrivateFile } from './node/private-file.js';
import { gateLines, lifecycleRecord, lifecycleReports, lifecycleSummary, featureLimitMessage } from './core/lifecycle-report.js';
import { failedGates, minimumScore, type Thresholds } from './core/gate.js';
import { captureAgeText, notReadLines, type SourceSnapshotV1 } from './core/lifecycle.js';
import { defaultProfile } from './core/lifecycle-defaults.js';
import { LIST_KINDS, listRecord, listText, type ListKind } from './core/lifecycle-list.js';
import { listLifecycle, providerFailure, requireNoCredential, signInAsRefusal } from './node/lifecycle-list.js';
import { jiraApiBase } from './node/lifecycle-jira.js';
import { credentials } from './node/lifecycle-read.js';
import { paced } from './node/lifecycle-transport.js';
import { readLifecycleFile, readSourceSnapshot } from './node/lifecycle-snapshot.js';
import { t } from './core/i18n.js';
import { realpath } from 'node:fs/promises';
import { selectSyncBatch } from './core/lifecycle-sync-batch.js';
import { planFieldUpdates } from './core/lifecycle-sync-plan.js';
import { reconcileSnapshots } from './core/lifecycle-reconciliation.js';
import { prepareLifecycleRoundTrip } from './node/lifecycle-round-trip.js';
import { describeMeaningChanges, describeMissingAccess } from './node/lifecycle-sync-confirm.js';
import { runLifecycleProviderSync } from './node/lifecycle-provider-sync.js';
import { connectLifecycleUpdates, readLifecycleProvider } from './node/lifecycle-read.js';
import { readPersonalGitHubProject } from './node/lifecycle-github-read.js';
import { PRODUCT_VERSION } from './version.js';
import { parseArgs } from 'node:util';
import { resolve, dirname, basename, relative, sep, posix } from 'node:path';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { analyze, classifyArtifact, markdownReport, badgeSvg, createProposal, contentHash, listFeatures, selectFeature, reachableTotal } from './core.js';
import { applyWorkspaceProposal, draftSpecs, noDocumentReason, readChanges, readScope, writeNewArtifacts } from './node/workspace.js';
import { changeReportText } from './core/changes.js';
import { changedFeatures, hasFeature, indexWorkspace, resolveImplicitRoot, resolvesInside, within, workTreeTarget } from './node/scope.js';
import { importGitHub } from './node/github.js';
import { startServer } from './node/server.js';
import { terminalSummary } from './integration.js';
import { loadCredit } from './node/confirmations.js';
import { presentation } from './core/presentation.js';
import { builderSchema, proposalSchema } from './node/schemas.js';
import { isFrameworkTemplate, notAnalyzedReason, READ_LIMIT } from './core/artifacts.js';
import { isPlanningView, type Language } from './core/types.js';
/** Text reports are localized. JSON output uses stable keys and values. */
function reportLanguage(value: string | undefined, command: string): Language {
  if (value === undefined) return 'en';
  if ((command === 'report' || command === 'lifecycle-snapshot' || command === 'lifecycle-read' || command === 'lifecycle-rebind' || command === 'lifecycle-assess' || command === 'lifecycle-list' || command === 'lifecycle-setup' || isPlanningView(command)) && (value === 'en' || value === 'es')) return value;
  if (command === 'lifecycle-snapshot') throw new Error('--language takes en or es with lifecycle-snapshot.');
  throw new Error('--language takes en or es, and only with report, status, roadmap or impact.');
}
/** The language of the command, for an error that has a message in both. */
let language: Language = 'en';
async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { recover: { type: 'boolean' }, 'scoped-token': { type: 'boolean' }, 'account-id': { type: 'boolean' }, 'select-operation': { type: 'string', multiple: true }, 'plan-for': { type: 'string' }, 'first-binding': { type: 'boolean' }, 'retire-item': { type: 'string' }, 'retire-field': { type: 'string' }, tenant: { type: 'string' }, project: { type: 'string' }, ids: { type: 'string' }, area: { type: 'string' }, 'criteria-field': { type: 'string' }, 'review-fields': { type: 'boolean' }, view: { type: 'string' }, profile: { type: 'string' }, 'base-snapshot': { type: 'string' }, item: { type: 'string' }, issues: { type: 'boolean' }, json: { type: 'boolean' }, min: { type: 'string' }, root: { type: 'string' }, port: { type: 'string' }, embedded: { type: 'boolean' }, output: { type: 'string' }, answers: { type: 'string' }, proposal: { type: 'string' }, line: { type: 'string' }, replacement: { type: 'string' }, reason: { type: 'string' }, feature: { type: 'string' }, 'plan-item': { type: 'string' }, 'plan-file': { type: 'string' }, path: { type: 'string', multiple: true }, changed: { type: 'boolean' }, base: { type: 'string' }, 'expect-hash': { type: 'string' }, apply: { type: 'boolean' }, 'fail-on-open': { type: 'boolean' }, 'require-complete': { type: 'boolean' }, language: { type: 'string' }, help: { type: 'boolean', short: 'h' } } });
  const [command = 'help', explicitSource] = positionals;
  if (values.issues && !isPlanningView(command)) throw Error('--issues is only available for planning reports.');
  if (command !== 'lifecycle-snapshot' && command !== 'lifecycle-reconcile' && command !== 'lifecycle-rebind' &&
      (values.item !== undefined || (values.profile !== undefined && command !== 'lifecycle-read' && command !== 'lifecycle-assess') || values['base-snapshot'] !== undefined || values['review-fields'] || values.view !== undefined))
    throw Error('--item, --review-fields and --view require lifecycle-snapshot; --base-snapshot requires lifecycle-snapshot or lifecycle-reconcile; --profile requires lifecycle-read, lifecycle-assess, lifecycle-snapshot, lifecycle-reconcile or lifecycle-rebind.');
  const reconciliationOptions = ['recover', 'select-operation', 'plan-for', 'first-binding', 'retire-item', 'retire-field'];
  if (command !== 'lifecycle-reconcile' && Object.keys(values).some(option => reconciliationOptions.includes(option))) {
    throw new Error('Reconciliation options require lifecycle-reconcile.');
  }
  const liveOptions = ['tenant', 'project', 'ids', 'area', 'criteria-field'];
  if (values['scoped-token'] && !['lifecycle-read', 'lifecycle-list', 'lifecycle-reconcile'].includes(command ?? '')) throw new Error('--scoped-token requires lifecycle-read or lifecycle-list.');
  if (command !== 'lifecycle-read' && command !== 'lifecycle-list' && !(command === 'lifecycle-reconcile' && (values.apply || values.recover)) &&
      Object.keys(values).some(option => liveOptions.includes(option))) {
    throw new Error('Lifecycle provider options require lifecycle-read.');
  }
  if (values['account-id'] && command !== 'lifecycle-read') throw new Error('--account-id requires lifecycle-read.');
  if (command !== 'lifecycle-assess' && (values['plan-item'] !== undefined || values['plan-file'] !== undefined))
    throw new Error('--plan-item and --plan-file require lifecycle-assess.');
  language = values['scoped-token'] && command === 'lifecycle-reconcile' ? 'en' : reportLanguage(values.language, command);
  if (command === 'lifecycle-reconcile' && values['scoped-token']) throw new Error(t(language, 'lifecycle.connection.scopedNoWrite'));
  const source = explicitSource ?? '.';
  if (values.help || command === 'help') { console.log(`SpecTorque ${PRODUCT_VERSION}\n\n  spectorque serve [--root .] [--port 4317] [--feature id | --changed [--base rev]]\n  spectorque status|roadmap [folder] [--issues] [--feature id | --path prefix | --changed] [--language en|es] [--json]\n  spectorque impact [folder] --base rev [--issues] [--feature id | --path prefix | --changed] [--language en|es] [--json]\n  spectorque lifecycle-read azure-devops|jira-cloud --tenant name --project id --ids id,id [--area path | --criteria-field id] [--profile file] [--language en|es] [--account-id]\n      Azure DevOps needs --area. For Jira Cloud --criteria-field is optional: without it the specification is the description.\n  spectorque lifecycle-read github-projects --tenant owner --project number [--profile file] [--language en|es]\n      --profile reads the work item types that the profile maps (types, contract 1.1). It writes nothing.\n      --scoped-token says that a Jira Cloud API token has scopes: it goes only to api.atlassian.com for that site.\n      What was not read is named on standard error.\n  spectorque lifecycle-list azure-devops areas|types|items --tenant name --project id [--area path] [--language en|es] [--json]\n  spectorque lifecycle-list jira-cloud fields|types|items --tenant name [--project key] [--scoped-token] [--language en|es] [--json]\n      types and items of Azure DevOps need --area. It asks the provider only when you run it. GitHub Projects has no such list.\n  spectorque lifecycle-setup <capture> [--language en|es]\n      Proposes a source profile from a capture, on standard output. It reads the capture only and writes nothing.\n  spectorque lifecycle-round-trip raise|restore <baseline.json> <keys.csv> <new-output-dir> [observed.json]\n  spectorque lifecycle-reconcile <local.json> <external.json> --profile file (--base-snapshot file | --first-binding) [--retire-item id --retire-field id] [--plan-for account-id [--select-operation id ...]] [--apply|--recover with provider arguments]\n  spectorque lifecycle-snapshot <file> [--item id] [--profile file] [--base-snapshot file] [--review-fields] [--view status|roadmap] [--root folder] [--language en|es] [--json]\n  spectorque lifecycle-assess <capture> [--profile file] [--feature id] [--plan-item id | --plan-file path] [--min N] [--require-complete] [--fail-on-open] [--language en|es] [--json] [--output file]\n      The thresholds and exit codes are those of analyze, for each feature.\n      One result per feature, without a total of the capture. It reads local files only; --output is the only write: a new file that only you can read, with private text.\n  spectorque lifecycle-rebind <file> --profile file [--language en|es] [--json]\n  spectorque features [folder] [--changed [--base rev]] [--json]\n  spectorque discover [folder] [--json]\n  spectorque analyze [file|folder|owner/repo] [--feature id | --path prefix... | --changed [--base rev]] [--json] [--min N] [--fail-on-open] [--require-complete]\n  spectorque report [folder] [--language en|es] [--output report.md]\n  spectorque credit [folder] [--feature id | --path prefix... | --changed [--base rev]] [--json]\n  spectorque badge [folder] [--output badge.svg]\n  spectorque changes [folder] --base rev [--feature id | --path prefix...] [--json] [--output file]\n  spectorque create --answers answers.json [--root .] [--feature id] [--apply]\n  spectorque refine file.md --line N --replacement 'text' [--expect-hash sha256] [--apply]\n  spectorque mcp\n\nWithout a folder, the workspace is the git work tree of the current directory, focused on it when it is a subfolder.\nAnalysis is heuristic. Scores are not correctness guarantees. Writes require --apply.\nstatus, roadmap and impact exit 2 when no report can be produced; analyze exits 2 below --min or with --fail-on-open or --require-complete.\nlifecycle-assess exits 2 when a feature fails --min, --require-complete or --fail-on-open.\nlifecycle-reconcile --apply exits 2 when the batch is cancelled or a selected change is not verified; --recover exits 2 when a selected change is not verified.\nScores are out of 30, but most practices stop at partial: the highest reachable total for a full scope is ${reachableTotal()}. Choose --min at or below it.`); return; }
  if (command === 'lifecycle-round-trip') {
    if (Object.keys(values).length) throw new Error('lifecycle-round-trip accepts positional arguments only.');
    await prepareLifecycleRoundTrip(positionals.slice(1));
    return;
  }
  if (command === 'lifecycle-reconcile') {
    const allowed = new Set([...reconciliationOptions, 'profile', 'base-snapshot', 'json']);
    if (values.apply || values.recover) for (const option of [...liveOptions, 'apply']) allowed.add(option);
    const { profile, 'base-snapshot': baseFile, 'first-binding': first, 'retire-item': itemId, 'retire-field': fieldId, 'plan-for': accountId } = values;
    if (positionals.length !== 3 || !explicitSource || !positionals[2] || !profile ||
        Boolean(baseFile) === Boolean(first) || Boolean(itemId) !== Boolean(fieldId) ||
        (itemId && !baseFile) || (values['select-operation'] && !accountId) || (accountId !== undefined && (!accountId || !baseFile || itemId)) ||
        Object.keys(values).some(option => !allowed.has(option))) {
      throw new Error('Use spectorque lifecycle-reconcile --help for the required arguments.');
    }
    const [mapping, local, external, base] = await Promise.all([
      readLifecycleFile(resolve(profile)).then(parseSourceProfile),
      readSourceSnapshot(resolve(explicitSource)),
      readSourceSnapshot(resolve(positionals[2])),
      baseFile ? readSourceSnapshot(resolve(baseFile)) : undefined,
    ]);
    if (values.apply || values.recover) {
      if (values.apply && values.recover) throw new Error('Choose either --apply or --recover.');
      const { tenant, project, ids, area, 'criteria-field': criteriaField } = values;
      // A Jira plan without its field goes on to the refusal that names it.
      if (!base || !accountId || !tenant || !project || !ids || (area && criteriaField) ||
          (!area && !criteriaField && external.source.provider !== 'jira-cloud')) {
        throw new Error('Applying a Lifecycle plan requires --plan-for, --base-snapshot, --tenant, --project, --ids and one provider scope.');
      }
      const request = { tenant, project, ids: ids.split(','), language: external.language };
      const result = await runLifecycleProviderSync(area
        ? { ...request, provider: 'azure-devops', area }
        : { ...request, provider: 'jira-cloud', criteriaField },
      mapping, local, external, base, accountId, values['select-operation'], values.recover);
      console.log(snapshotJson(result ?? { outcome: 'declined' }, 2));
      // A batch that was cancelled, or that did not finish verified, is not an applied one.
      if (!result?.complete) process.exitCode = 2;
      return;
    }
    if (accountId && base) {
      const plan = await planFieldUpdates(mapping, local, external, base,
        { accountId, workspace: await realpath(process.cwd()) });
      // On stderr, so the plan that scripts read on stdout keeps its shape. Said before a selection that may be refused.
      process.stderr.write(describeMissingAccess(plan.blockers, external.language));
      const selected = values['select-operation'];
      const batch = selected && await selectSyncBatch(plan, selected);
      process.stderr.write(describeMeaningChanges((batch ?? plan).operations, external.language).join(''));
      console.log(snapshotJson(batch ? { plan, batch } : plan, 2));
      return;
    }
    const report = reconcileSnapshots(mapping, local, external, base,
      itemId && fieldId ? { itemId, fieldId } : undefined);
    process.stderr.write(describeMissingAccess(report.items.flatMap(item => item.coverage === 'forbidden'
      ? [{ itemId: item.id, reason: item.coverage }]
      : item.fields.map(field => ({ itemId: item.id, fieldId: field.fieldId, reason: field.state }))), external.language));
    console.log(snapshotJson(report, 2));
    return;
  }
  if (command === 'lifecycle-read') {
    // The capture itself says only that it is partial.
    const onLimit = (limit: CaptureLimit) => console.error(limit.kind !== 'size' ? t(language, 'lifecycle.connection.pagination')
      : t(language, explicitSource === 'github-projects' ? 'lifecycle.connection.sizeLimited' : 'lifecycle.connection.sizeLimitedSelection',
        { kept: limit.kept, total: limit.total }));
    const { tenant, project, ids, area, 'criteria-field': criteriaField } = values;
    const scoped = values['scoped-token'];
    if (scoped && (explicitSource !== 'jira-cloud' || values['account-id'])) {
      throw new Error(t(language, values['account-id'] ? 'lifecycle.connection.scopedNoWrite' : 'lifecycle.connection.scopedJira'));
    }
    const fetcher = signInAsRefusal(fetch);
    const printCapture = (snapshot: SourceSnapshotV1) => {
      const output = snapshotFile(snapshot);
      requireNoCredential(output, process.env);
      process.stdout.write(output);
      // On stderr, so the capture that scripts read on stdout keeps its shape.
      const missed = notReadLines(snapshot, language);
      if (missed.length) console.error([t(language, 'lifecycle.connection.notRead'), ...missed].join('\n'));
    };
    const readProfile = async () => values.profile === undefined ? undefined : parseSourceProfile(await readLifecycleFile(resolve(values.profile)));
    if (explicitSource === 'github-projects') {
      const allowed = new Set(['tenant', 'project', 'profile', 'language', 'json']);
      if (!tenant || !project || positionals.length !== 2 || Object.keys(values).some(option => !allowed.has(option))) {
        throw new Error('Select a personal GitHub Project using --tenant owner --project number.');
      }
      printCapture(await readPersonalGitHubProject(tenant, project, language, undefined, fetcher, onLimit, undefined, await readProfile())
        .catch(error => { throw providerFailure(error); }));
      return;
    }
    if (!tenant || !project || !ids || positionals.length !== 2 ||
        Object.keys(values).some(option => option !== 'language' && option !== 'json' && option !== 'account-id' && option !== 'profile' && option !== 'scoped-token' && !liveOptions.includes(option))) {
      throw new Error('Use spectorque lifecycle-read --help for the required provider arguments.');
    }
    const common = { tenant, project, ids: ids.split(','), language, profile: await readProfile() };
    const request = explicitSource === 'azure-devops' && area && criteriaField === undefined
      ? { ...common, provider: 'azure-devops' as const, area }
      : explicitSource === 'jira-cloud' && area === undefined
        ? { ...common, provider: 'jira-cloud' as const, criteriaField } : undefined;
    if (!request) throw new Error('Azure requires --area and takes no --criteria-field. Jira takes no --area.');
    // On stderr, so the capture that scripts read on stdout keeps its shape.
    if (request.provider === 'jira-cloud' && request.criteriaField === undefined && !values['account-id']) {
      console.error(t(language, 'lifecycle.connection.noCriteriaField'));
    }
    try {
      if (values['account-id']) {
        console.log(snapshotJson({ accountId: (await connectLifecycleUpdates(request, undefined, fetcher)).accountId }, 2));
        return;
      }
      const operation = paced(fetcher);
      credentials(request, process.env); // A missing credential stops before the site is asked anything.
      // The token with scopes is sent to the gateway of the site only, once the site has said which one it is.
      const live = scoped && request.provider === 'jira-cloud'
        ? { ...request, apiBase: await jiraApiBase(request.tenant, true, operation) } : request;
      printCapture(await readLifecycleProvider(live, undefined, operation, onLimit));
    } catch (error) { throw providerFailure(error); }
    return;
  }
  if (command === 'lifecycle-list') {
    const kind = positionals[2] as ListKind | undefined;
    const allowed = new Set(['tenant', 'project', 'area', 'scoped-token', 'language', 'json']);
    const providers = ['azure-devops', 'jira-cloud', 'github-projects'] as const;
    const provider = providers.find(name => name === explicitSource);
    if (!provider || !kind || !LIST_KINDS.includes(kind) || positionals.length !== 3 ||
        Object.keys(values).some(option => !allowed.has(option)) || (provider !== 'github-projects' && !values.tenant)) {
      throw new Error(t(language, 'lifecycle.list.usage'));
    }
    if (values['scoped-token'] && provider !== 'jira-cloud') throw new Error(t(language, 'lifecycle.connection.scopedJira'));
    const list = await listLifecycle({ provider, kind, tenant: values.tenant ?? '', project: values.project, area: values.area,
      scoped: values['scoped-token'] });
    const output = values.json ? snapshotJson(listRecord(list), 2) : listText(list, language);
    requireNoCredential(output, process.env);
    console.log(output);
    return;
  }
  if (command === 'lifecycle-setup') {
    const allowed = new Set(['language']);
    if (!explicitSource || positionals.length !== 2 || Object.keys(values).some(option => !allowed.has(option))) {
      throw new Error(t(language, 'lifecycle.setup.usage'));
    }
    const snapshot = await readSourceSnapshot(resolve(explicitSource));
    const profile = defaultProfile(snapshot);
    // Standard output is the profile alone, so that it can be redirected to a file.
    console.log(snapshotJson(profile, 2));
    console.error([t(language, 'lifecycle.setup.proposed'), ...notReadLines(snapshot, language),
      ...snapshot.unread?.some(entry => entry.reason === 'type-not-mapped') ? [t(language, 'lifecycle.setup.mapType')] : []].join('\n'));
    return;
  }
  if (command === 'lifecycle-assess') {
    const allowed = new Set(['profile', 'feature', 'plan-item', 'plan-file', 'language', 'json', 'output', 'min', 'require-complete', 'fail-on-open']);
    if (!explicitSource || positionals.length !== 2 ||
        Object.entries(values).some(([option, value]) => !allowed.has(option) || value === '')) {
      throw new Error(t(language, 'lifecycle.assess.usage'));
    }
    const planItem = values['plan-item'], planPath = values['plan-file'];
    if (planItem !== undefined && planPath !== undefined) throw new Error(t(language, 'lifecycle.assess.planBoth'));
    if ((planItem !== undefined || planPath !== undefined) && values.feature === undefined) throw new Error(t(language, 'lifecycle.assess.planNeedsFeature'));
    const thresholds: Thresholds = { requireComplete: values['require-complete'], failOnOpen: values['fail-on-open'] };
    if (values.min !== undefined) {
      thresholds.min = minimumScore(values.min);
      if (thresholds.min === undefined) throw new Error(t(language, 'lifecycle.assess.min'));
    }
    const snapshot = await readSourceSnapshot(resolve(explicitSource));
    const profile = values.profile === undefined ? undefined : await readLifecycleFile(resolve(values.profile)).then(parseSourceProfile, () => {
      throw new Error(t(language, 'lifecycle.assess.profileUnreadable'));
    });
    const planFile = planPath === undefined ? undefined : { path: planPath, content: await readLifecycleFile(resolve(planPath)).catch(() => {
      throw new Error(t(language, 'lifecycle.assess.planUnreadable'));
    }) };
    const choices = assessmentChoices(snapshot, { profile, feature: values.feature, planItem, planFile });
    const results = await assessLifecycle(snapshot, choices.profile, choices.features).catch(error => {
      if (!(error instanceof FeatureLimitError)) throw error;
      throw new Error(featureLimitMessage(snapshot, error, language));
    });
    const output = values.json ? snapshotJson(lifecycleRecord(snapshot, results, choices), 2)
      : values.output !== undefined && results.length ? lifecycleReports(snapshot, results, language, choices)
        : lifecycleSummary(snapshot, results, language, choices);
    const gate = () => {
      const failed = gateLines(snapshot, results, choices, thresholds, language);
      if (!failed.length) return;
      console.error(failed.join('\n'));
      process.exitCode = 2;
    };
    if (values.output === undefined) { console.log(output); gate(); return; }
    const path = snapshotJson(values.output);
    await writePrivateFile(resolve(values.output), output).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'EEXIST') throw new Error(t(language, 'lifecycle.assess.exists', { path }));
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR') throw new Error(t(language, 'lifecycle.assess.noFolder', { path }));
      throw error;
    });
    console.error(t(language, 'lifecycle.assess.written', { path }));
    gate();
    return;
  }
  if (command === 'lifecycle-rebind') {
    const allowed = new Set(['profile', 'language', 'json']);
    if (!explicitSource || positionals.length !== 2 || values.profile === undefined ||
        Object.keys(values).some(option => !allowed.has(option))) {
      throw new Error(t(language, 'lifecycle.rebind.usage'));
    }
    const [snapshot, profile] = await Promise.all([
      readSourceSnapshot(resolve(explicitSource)),
      readLifecycleFile(resolve(values.profile)).then(parseSourceProfile),
    ]);
    const result = rebindProfile(profile, snapshot);
    console.log(values.json ? snapshotJson(result, 2) : lifecycleRebindText(result, language));
    return;
  }
  if (command === 'lifecycle-snapshot') {
    const allowed = new Set(['item', 'profile', 'base-snapshot', 'review-fields', 'view', 'root', 'language', 'json']);
    if (!explicitSource || positionals.length !== 2 || values.item === '' || values.root === '' ||
        Object.keys(values).some(option => !allowed.has(option))) {
      throw new Error(t(language, 'lifecycle.snapshot-usage'));
    }
    if (values['review-fields'] && (!values.item || !values.profile)) throw new Error(t(language, 'lifecycle.review-usage'));
    if (values.root !== undefined && !values.profile) throw new Error(t(language, 'lifecycle.root-usage'));
    const kind = values.view;
    if (kind !== undefined && !isLifecycleView(kind)) throw new Error(t(language, 'lifecycle.view.usage'));
    const [snapshot, profile, base] = await Promise.all([
      readSourceSnapshot(resolve(explicitSource)),
      values.profile === undefined ? undefined : readLifecycleFile(resolve(values.profile)).then(parseSourceProfile),
      values['base-snapshot'] === undefined ? undefined : readSourceSnapshot(resolve(values['base-snapshot'])),
    ]);
    const files = profile && values.root !== undefined ? await profileFileStates(resolve(values.root), profile) : undefined;
    const view = inspectLifecycle(snapshot, values.item, profile, base, kind, files);
    const review = values['review-fields'] && profile && values.item
      ? await reviewLifecycleItem(snapshot, profile, values.item) : undefined;
    console.log(values.json ? snapshotJson(review ? { ...view, review } : view, 2)
      : lifecycleInspectionText(view, language, snapshot) + (review ? '\n' + lifecycleReviewText(review, language) : '') +
        '\n' + captureAgeText(snapshot.capturedAt, language));
    return;
  }
  if (command === 'serve') {
    const port = Number(values.port ?? 4317);
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid port.');
    const root = values.root ?? explicitSource ? resolve(values.root ?? source) : (await resolveImplicitRoot(process.cwd())).root;
    const server = await startServer(root, port, { feature: values.feature, changed: values.changed, base: values.base }, { providerConnections: !values.embedded });
    console.log(`SpecTorque workbench: ${server.url}\nWorkspace: ${root}\nOnly loopback connections are accepted.`); return;
  }
  if (command === 'mcp') { await import('./mcp.js'); return; }
  if (command === 'apply') {
    if (!values.apply || !values.proposal) throw new Error('Applying a reviewed proposal requires --proposal and --apply.');
    const proposal = proposalSchema.parse(JSON.parse(values.proposal));
    await applyWorkspaceProposal(resolve(values.root ?? '.'), proposal);
    console.log(JSON.stringify({ applied: true, id: proposal.id })); return;
  }
  if (command === 'create') {
    if (!values.answers) throw new Error('Provide --answers answers.json, or use the guided dashboard.');
    const answers = builderSchema.parse(JSON.parse(await readFile(resolve(values.answers), 'utf8')));
    const root = resolve(values.root ?? '.');
    const { artifacts, convention } = await draftSpecs({ ...answers, feature: values.feature ?? answers.feature }, () => indexWorkspace(root));
    if (values.apply) await writeNewArtifacts(root, artifacts);
    console.log(JSON.stringify({ written: Boolean(values.apply), convention, artifacts }, null, 2)); return;
  }
  if (command === 'refine') {
    if (!values.line || !values.replacement) throw new Error('Provide --line and --replacement.');
    const full = resolve(source); const content = await readFile(full, 'utf8');
    if (values['expect-hash'] && await contentHash(content) !== values['expect-hash']) throw new Error('Source changed since this assessment. Refresh the analysis.');
    const proposalRoot = resolve(values.root ?? dirname(full));
    const proposal = await createProposal(relative(proposalRoot, full).replaceAll('\\', '/'), content, Number(values.line), values.replacement, values.reason ?? 'User-authored refinement');
    if (values.apply) await applyWorkspaceProposal(proposalRoot, proposal);
    console.log(JSON.stringify({ applied: Boolean(values.apply), proposal }, null, 2)); return;
  }
  if (isPlanningView(command)) {
    // Exit code 2 when no report could be produced (scope, base or input error); 0 once it is printed.
    process.exitCode = 2;
    const target = await planningTarget(explicitSource, values.root, values);
    const report = await readPlanning(target.root, command, { issues: values.issues, changed: values.changed, base: values.base, ...target.scope });
    console.log(values.json ? JSON.stringify(report, null, 2) : planningText(report, language));
    process.exitCode = 0;
    return;
  }
  if (command === 'changes') {
    if (values.changed) throw new Error('A change report is scoped by --base; --changed does not apply.');
    if (!values.base) throw new Error('A change report needs --base <revision>.');
    if (explicitSource !== undefined && !(await stat(resolve(source)).then(info => info.isDirectory(), () => false))) throw new Error('A change report needs a folder in a git work tree.');
    // H176 (#176): a folder in a work tree is read from its toplevel, bounded by the folder, as `analyze <folder>` is.
    const local = explicitSource === undefined ? null : await workTreeTarget(resolve(source));
    const { root, focus } = explicitSource === undefined ? await resolveImplicitRoot(process.cwd()) : local ? { root: local.root, focus: null } : { root: resolve(source), focus: null };
    const bound = folderBound(local?.path || null, values.feature ?? null, values.path);
    const report = await readChanges(await indexWorkspace(root, focus), { base: values.base, feature: bound.feature, paths: bound.paths ?? (local?.path && values.feature === undefined ? [local.path] : undefined) });
    const output = values.json ? JSON.stringify(report, null, 2) : changeReportText(report).join('\n');
    if (values.output) await writeFile(resolve(values.output), output, { flag: 'wx' }); else console.log(output);
    return;
  }
  if (!['features', 'discover', 'analyze', 'report', 'badge', 'credit'].includes(command)) throw new Error(`Unknown command: ${command}`);
  const scopeFlags = [values.feature !== undefined, values.path !== undefined, Boolean(values.changed)].filter(Boolean).length;
  const isRemote = explicitSource !== undefined && (source.startsWith('https://') || /^[\w-]+\/[\w.-]+$/.test(source) && !(await stat(resolve(source)).then(() => true, () => false)));
  const full = resolve(source);
  // H176 (#176): a local folder or file inside a git work tree is read from the work tree's toplevel, so its paths and
  // classification are the repository's, as with --path.
  const explicit = explicitSource !== undefined && !isRemote;
  const local = explicit ? await workTreeTarget(full) : null;
  const info = explicit ? await stat(full).catch(() => null) : null;
  // A missing target is an error, except where a requested path explains it (a folder read inside a work tree).
  if (explicit && !info && (!local || command === 'features')) throw new Error(`${source} does not exist.`);
  const isFile = Boolean(info && !info.isDirectory());
  if ((isRemote || isFile) && (scopeFlags || command === 'features') && values.feature === undefined) throw new Error('Scope options and features need a local folder.');
  let feature = values.feature ?? null;
  let discovered;
  // The work tree whose confirmations apply (#216): a local read only, never a file, a GitHub import or a supplied set.
  let treeRoot: string | undefined;
  if (isRemote) discovered = await importGitHub(source);
  else if (isFile) discovered = await readFileTarget(full, local);
  else {
    const { root, focus } = explicitSource === undefined ? await resolveImplicitRoot(process.cwd()) : local ? { root: local.root, focus: local.path || null } : { root: full, focus: null };
    // `features <folder>` focuses the list on the folder, as running in it does; the other commands read it as a requested
    // path, so a folder with nothing to analyze gets the notice.
    const target = explicit && focus !== null;
    const index = await indexWorkspace(root, target && command !== 'features' ? null : focus);
    treeRoot = index.root;
    const changed = values.changed ? await changedFeatures(index, values.base) : undefined;
    if (command === 'features') {
      const features = changed ? index.features.filter(f => changed.includes(f.id)) : index.features;
      console.log(values.json ? JSON.stringify({ version: PRODUCT_VERSION, root: index.root, mode: index.mode, focus: index.focus, total: index.entries.length, limit: READ_LIMIT, features }, null, 2)
        : [`Workspace: ${index.root} (${index.mode}${index.focus ? `, focus ${index.focus}` : ''})`, ...features.map(f => `${f.id}  ${f.framework} · ${f.artifacts} artifacts`)].join('\n') || 'No features.');
      return;
    }
    // A folder target bounds every scope option: `--path` and `--feature` are relative to it, `--changed` stays in it.
    const bound = folderBound(target ? focus : null, feature, values.path);
    feature = bound.feature;
    const inFolder = changed?.filter(bound.holds);
    if (inFolder && target && !inFolder.length) throw new Error(`No feature changed in ${source} on this branch.`);
    // Discovery lists the scope's documents only, without the definitions outside it (H189).
    const outside = command !== 'discover';
    discovered = inFolder && target ? await readScope(index, { paths: inFolder, outside })
      : await readScope(index, { feature, paths: bound.paths ?? (target && !scopeFlags ? [focus] : undefined), changed: values.changed, base: values.base, outside });
  }
  // An explicit local target keeps naming the result, as when it was its own root.
  if (local) discovered = { ...discovered, name: basename(full) };
  // The same rule as every feature list: a feature exists when it has an active specification.
  if (feature !== null && !hasFeature(listFeatures(discovered.artifacts), feature)) throw new Error(`Unknown feature: ${feature}`);
  const set = selectFeature(discovered, feature);
  // A GitHub set narrowed to a feature gains its outside definitions (H189); discovery prints the documents only.
  if (command === 'discover') { console.log(values.json ? JSON.stringify({ name: set.name, artifacts: set.artifacts }, null, 2) : set.artifacts.map(a => `${a.role.padEnd(13)} ${a.framework.padEnd(12)} ${a.archived ? '[archive] ' : ''}${a.path}`).join('\n')); return; }
  const result = await analyze(set);
  // `analyze --json` stays the canonical record; confirmations appear in the report, the summary and `credit` (#216).
  if (command === 'credit' && !treeRoot) throw new Error('Confirmations belong to a local work tree.');
  const credit = treeRoot ? await loadCredit(treeRoot, result) : undefined;
  const output = command === 'report' ? markdownReport(result, language, credit) : command === 'badge' ? badgeSvg(result)
    : command === 'credit' ? values.json ? JSON.stringify(credit, null, 2) : [presentation().summaryLine(result, credit), ...presentation().confirmationLines(credit)].join('\n')
    : values.json ? JSON.stringify(result, null, 2) : terminalSummary(result, 'en', credit).join('\n');
  if (values.output) await writeFile(resolve(values.output), output, { flag: 'wx' }); else console.log(output);
  const min = values.min === undefined ? undefined : minimumScore(values.min);
  if (values.min !== undefined && min === undefined) throw new Error('--min must be an integer from 0 to 30.');
  if (failedGates(result.summary.score, result.decisions.length,
    { min, requireComplete: values['require-complete'], failOnOpen: values['fail-on-open'] }).length) process.exitCode = 2;
}
/**
 * H176 (#176): a folder target (repository-relative `folder`, null for none) bounds the scope options: `--path` values and
 * `--feature` IDs are relative to it, as when the folder was its own root. A repository-relative feature ID inside the folder,
 * as every feature list shows it, is accepted as well. The result names features repository-relative.
 */
function folderBound(folder: string | null, feature: string | null, paths: string[] | undefined) {
  if (folder === null) return { holds: (_: string) => true, feature, paths };
  const holds = (id: string) => id === folder || id.startsWith(folder + '/');
  const relativeTo = (path: string) => { const p = path.replaceAll('\\', '/'); return posix.isAbsolute(p) || p.split('/').includes('..') ? null : posix.join(folder, p); };
  if (paths?.some(path => relativeTo(path) === null)) throw new Error('Paths must be relative to the workspace.');
  return { holds, feature: feature === null || holds(feature) ? feature : relativeTo(feature) ?? feature, paths: paths?.map(path => relativeTo(path)!) };
}
/**
 * H176 (#176): the work tree a planning report reads. A folder inside a git work tree is read from the toplevel and
 * bounds `--feature` and `--path` as `analyze <folder>` does, so IDs, discovery settings and roadmap paths are the
 * repository's. `--changed` counts the whole work tree's changes, so it is refused with a subfolder rather than widened.
 */
async function planningTarget(explicitSource: string | undefined, rootOption: string | undefined, values: { feature?: string; path?: string[]; changed?: boolean }) {
  const requested = { feature: values.feature, paths: values.path };
  if (rootOption) return { root: resolve(rootOption), scope: requested };
  if (explicitSource === undefined) {
    const { root, focus } = await resolveImplicitRoot(process.cwd());
    // A subfolder of the work tree is a narrowed scope too, so --changed is refused there rather than widened.
    if (values.changed && focus) throw new Error('--changed reads the whole work tree: run it on the work tree root, without a folder.');
    return { root, scope: { ...requested, focus } };
  }
  const full = resolve(explicitSource);
  const info = await stat(full).catch(() => null);
  if (!info) throw new Error(`${explicitSource} does not exist.`);
  if (!info.isDirectory()) throw new Error('status, roadmap and impact read a folder.');
  const local = await workTreeTarget(full);
  if (!local?.path) return { root: local?.root ?? full, scope: requested };
  if (values.changed) throw new Error('--changed reads the whole work tree: run it on the work tree root, without a folder.');
  const bound = folderBound(local.path, values.feature ?? null, values.path);
  return { root: local.root, scope: { feature: bound.feature ?? undefined, paths: bound.paths, focus: local.path } };
}
/**
 * H176 (#176): a single file argument. In a git work tree an indexed document is read as `--path` reads it (with its
 * ancestor instruction files); any other file is still read alone, as explicit input, with the notice on standard error.
 * Outside git the path is relative to the current folder when the file lies below it.
 */
async function readFileTarget(full: string, local: { root: string; path: string } | null) {
  if (!local) {
    const root = within(process.cwd(), full) ? process.cwd() : dirname(full);
    return { name: basename(root), artifacts: [classifyArtifact(relative(root, full).split(sep).join('/'), await readFile(full, 'utf8'))] };
  }
  const index = await indexWorkspace(local.root);
  if (index.entries.some(entry => entry.path === local.path)) return readScope(index, { paths: [local.path] });
  // A symbolic link out of the work tree is refused, as discovery refuses it.
  if (!await resolvesInside(local.root, local.path)) throw new Error(`${local.path} resolves outside the work tree.`);
  console.error(`${isFrameworkTemplate(local.path) ? notAnalyzedReason(local.path) : await noDocumentReason(index, local.path)} It is read alone, as explicit input.`);
  return { name: index.name, artifacts: [classifyArtifact(local.path, await readFile(full, 'utf8'), index)], ...index.decisions ? { decisions: index.decisions } : {} };
}
main().catch(error => { console.error(error instanceof LifecycleChoiceError ? t(language, error.messageKey, error.params)
  : error instanceof LifecycleSnapshotError || error instanceof LifecycleProfileError ? t(language, error.messageKey) : error instanceof Error ? error.message : 'Operation failed.'); process.exitCode ||= 1; });
