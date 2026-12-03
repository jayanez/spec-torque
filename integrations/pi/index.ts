import { writeFileSync } from 'node:fs';
import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import {
  analyze, terminalSummary, dimensionsLine, summaryLine, titleLine, PRODUCT_VERSION, readWorkspaceArtifact, createProposal, applyWorkspaceProposal, contentHash, hostIndex, parseScopeArgs,
  defaultScope, readScope, scopeRequest, scopeLabel, scopeChoices, choiceScope, matchFeatures, findingCard, findingChoice, replacementLabel, fitsReadLimit,
  allUnavailable, featureMatches, lastFinding, applyTo, scoreText, DISCLAIMER, LABELS, READ_LIMIT, type HostScope, type WorkspaceIndex,
} from './runtime/integration.js';

type CommandContext = Parameters<Parameters<ExtensionAPI['registerCommand']>[1]['handler']>[1];
// Past this many features the scope picker offers a text filter, as the Claude pane does.
const FILTER_AFTER = 12;

/**
 * The scope picker: All documents when the work tree fits one read (otherwise the title says why),
 * the branch's changes, a text filter for long lists, then the matching features.
 */
async function pickScope(ctx: CommandContext, index: WorkspaceIndex): Promise<HostScope | undefined> {
  let filter = '';
  for (;;) {
    const choices = scopeChoices(index, undefined, filter);
    const features = choices.filter(choice => choice.value.startsWith('f:'));
    const titles = [...choices.filter(choice => !features.includes(choice)), ...(index.features.length > FILTER_AFTER ? [{ title: LABELS.filterFeatures }] : []), ...features].map(choice => choice.title);
    const title = ['SpecTorque · ' + LABELS.selectScope,
      ...(fitsReadLimit(index) ? [] : [allUnavailable(index.entries.length, READ_LIMIT)]),
      ...(filter ? [featureMatches(matchFeatures(index.features, filter).length, index.features.length, filter)] : [])].join(' · ');
    const answer = await ctx.ui.select(title, titles);
    if (answer === undefined) return undefined;
    if (answer === LABELS.filterFeatures) {
      const text = await ctx.ui.input(LABELS.filterFeatures, filter);
      if (text !== undefined) filter = text.trim();
      continue;
    }
    const picked = choices.find(choice => choice.title === answer);
    return picked && choiceScope(picked.value);
  }
}

export default function (pi: ExtensionAPI) {
  pi.registerCommand('spectorque', {
    description: 'Review specification quality, evidence and proposed refinements. Optional: a feature, a folder or --changed [base].',
    handler: async (args, ctx) => {
      try {
        // The shared index lists the work tree's features without reading content.
        const index = await hostIndex(ctx.cwd);
        const requested = parseScopeArgs(args, index);
        if (!ctx.hasUI) {
          const headless = requested ?? defaultScope(index);
          if (!headless) throw new Error(`This work tree has ${index.entries.length} documents, more than ${READ_LIMIT} analyzed at once. Run /spectorque <feature | folder | --changed>.`);
          const summary = terminalSummary(await analyze(await readScope(index, scopeRequest(headless)))).join('\n');
          // Pi print mode only renders assistant messages and redirects console output
          // to stderr. Write the report to stdout explicitly; JSON keeps host events.
          if (ctx.mode === 'print') writeFileSync(1, summary + '\n');
          else await pi.sendMessage({ customType: 'spectorque', content: summary, display: true }, { triggerTurn: false });
          return;
        }
        const selection = requested ?? (index.features.length > 1 && !index.focus ? await pickScope(ctx, index) : defaultScope(index));
        if (!selection) return;
        const assess = async () => analyze(await readScope(await hostIndex(ctx.cwd), scopeRequest(selection)));
        let report = await analyze(await readScope(index, scopeRequest(selection)));
        // Title, scope, summary and dimensions, then the selected finding's card and the closing note.
        const showAssessment = (assessment: typeof report, card: string[] = []) => {
          // Compact enough for Pi's widget height: one line of dimensions, as in the Claude pane and Codex.
          ctx.ui.setWidget('spectorque', [titleLine(PRODUCT_VERSION, assessment.name), 'Scope: ' + scopeLabel(selection), summaryLine(assessment),
            dimensionsLine(assessment), ...(card.length ? ['', ...card] : []), DISCLAIMER]);
          ctx.ui.setStatus('spectorque', 'Specs: ' + scoreText(assessment));
        };
        // The last finding acted on, so Back to findings returns to the same scope and says where the reviewer was.
        let last: string | undefined;
        for (;;) {
          showAssessment(report);
          const choices = report.findings.map((f, i) => findingChoice(report, i) + ' · ' + f.message);
          const selected = await ctx.ui.select('SpecTorque · ' + LABELS.selectFinding + (last ? ' · ' + lastFinding(last) : ''), choices.length ? choices : ['No rule findings in this scope.']);
          const at = choices.indexOf(selected ?? ''); if (at < 0) return;
          const f = report.findings[at]; const evidence = f.evidence[0];
          last = findingChoice(report, at);
          showAssessment(report, findingCard(report, at));
          const content = await readWorkspaceArtifact(index.root, evidence.path);
          // Propose only against the assessed source.
          const source = report.artifacts.find(artifact => artifact.path === evidence.path);
          if (!source || await contentHash(content) !== source.hash) throw new Error('Source changed since this assessment. Run /spectorque to analyze again.');
          const replacement = await ctx.ui.editor(replacementLabel(evidence.line) + ' — ' + f.suggestion, content.split(/\r?\n/)[evidence.line - 1]);
          // A refused proposal (more than one line, a changed obligation) is reported and leaves the way back to the findings.
          const proposal = replacement ? await createProposal(evidence.path, content, evidence.line, replacement, f.suggestion)
            .catch(e => { ctx.ui.notify('Proposal failed: ' + String((e as Error).message), 'error'); return undefined; }) : undefined;
          // An unchanged or cancelled edit has nothing to decide; a real one names the repository-relative path and line.
          if (proposal && proposal.original !== replacement) {
            const decision = await ctx.ui.select(applyTo(evidence.path + ':' + evidence.line) + '\n\nBefore:\n' + proposal.original + '\n\nAfter:\n' + proposal.replacement,
              [LABELS.applyToFile, LABELS.keepUnchanged]);
            if (decision === LABELS.applyToFile) {
              await applyWorkspaceProposal(index.root, proposal);
              report = await assess();
              ctx.ui.notify('SpecTorque: change applied and assessment refreshed.', 'info');
            }
          }
          showAssessment(report);
          if (await ctx.ui.select('SpecTorque · ' + last, [LABELS.backToFindings, LABELS.done]) !== LABELS.backToFindings) return;
        }
      } catch (e) { if (ctx.hasUI) ctx.ui.notify(String((e as Error).message), 'error'); else throw e; }
    },
  });
}
