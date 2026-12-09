import { writeFileSync } from 'node:fs';
import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import {
  analyze, loadCredit, terminalSummary, titleLine, PRODUCT_VERSION, readWorkspaceArtifact, createProposal, applyWorkspaceProposal, contentHash, hostIndex, parseScopeArgs,
  defaultScope, readScope, scopeRequest, scopeLabel, scopeChoices, choiceScope, fitsReadLimit, presentation, systemLanguage, READ_LIMIT,
  type Credit, type HostScope, type Language, type WorkspaceIndex,
} from './runtime/integration.js';

type CommandContext = Parameters<Parameters<ExtensionAPI['registerCommand']>[1]['handler']>[1];
// Past this many features the scope picker offers a text filter, as the Claude pane does.
const FILTER_AFTER = 12;

/**
 * The scope picker: All documents when the work tree fits one read (otherwise the title says why),
 * the branch's changes, a text filter for long lists, then the matching features.
 */
async function pickScope(ctx: CommandContext, index: WorkspaceIndex, language: Language): Promise<HostScope | undefined> {
  const { LABELS, allUnavailable, featureMatches } = presentation(language);
  let filter = '';
  for (;;) {
    const choices = scopeChoices(index, undefined, filter, language);
    const features = choices.filter(choice => choice.value.startsWith('f:')).map(choice => choice.title);
    const titles = [...choices.filter(choice => !choice.value.startsWith('f:')).map(choice => choice.title),
      ...(index.features.length > FILTER_AFTER ? [LABELS.filterFeatures] : []), ...features];
    const title = ['SpecTorque · ' + LABELS.selectScope,
      ...(fitsReadLimit(index) ? [] : [allUnavailable(index.entries.length, READ_LIMIT)]),
      ...(filter ? [featureMatches(features.length, index.features.length, filter)] : [])].join(' · ');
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
      // Pi has no locale API of its own: the system locale decides, and SPECTORQUE_LANGUAGE overrides it (#166).
      const language = systemLanguage();
      const { LABELS, DISCLAIMER, summaryLine, dimensionLines, legendFor, scoreText, confirmationLines, findingCard, findingChoice, findingText, findingSuggestion, replacementLabel, lastFinding, applyTo } = presentation(language);
      try {
        // The shared index lists the work tree's features without reading content.
        const index = await hostIndex(ctx.cwd);
        const requested = parseScopeArgs(args, index);
        if (!ctx.hasUI) {
          const headless = requested ?? defaultScope(index);
          if (!headless) throw new Error(`This work tree has ${index.entries.length} documents, more than ${READ_LIMIT} analyzed at once. Run /spectorque <feature | folder | --changed>.`);
          const assessed = await analyze(await readScope(index, scopeRequest(headless)));
          const summary = terminalSummary(assessed, language, await loadCredit(index.root, assessed)).join('\n');
          // Pi print mode only renders assistant messages and redirects console output
          // to stderr. Write the report to stdout explicitly; JSON keeps host events.
          if (ctx.mode === 'print') writeFileSync(1, summary + '\n');
          else await pi.sendMessage({ customType: 'spectorque', content: summary, display: true }, { triggerTurn: false });
          return;
        }
        const selection = requested ?? (index.features.length > 1 && !index.focus ? await pickScope(ctx, index, language) : defaultScope(index));
        if (!selection) return;
        // A later assessment indexes the work tree again: a stale source may come with added or removed files.
        // The work tree's confirmations (#216) are read with each assessment, so the credit shown is the one of its documents.
        let credit: Credit | undefined;
        const assess = async (from?: WorkspaceIndex) => {
          const source = from ?? await hostIndex(ctx.cwd);
          const next = await analyze(await readScope(source, scopeRequest(selection)));
          credit = await loadCredit(source.root, next);
          return next;
        };
        let report = await assess(index);
        // Title, scope, summary and dimensions, then the selected finding's card and the closing note.
        const showAssessment = (assessment: typeof report, card: string[] = []) => {
          // Pi shows at most 10 lines of a widget, so the ten segmented bars (#172) are a widget of their own and the legend takes
          // the summary widget's old dimensions line.
          ctx.ui.setWidget('spectorque-dimensions', [...dimensionLines(assessment, credit)]);
          ctx.ui.setWidget('spectorque', [titleLine(PRODUCT_VERSION, assessment.name), 'Scope: ' + scopeLabel(selection, language), summaryLine(assessment, credit),
            legendFor(credit), ...confirmationLines(credit), ...(card.length ? ['', ...card] : []), DISCLAIMER]);
          ctx.ui.setStatus('spectorque', 'Specs: ' + scoreText(assessment, credit));
        };
        // The last finding acted on, so Back to findings returns to the same scope and says where the reviewer was.
        let last: string | undefined;
        for (;;) {
          showAssessment(report);
          const choices = report.findings.map((f, i) => findingChoice(report, i) + ' · ' + findingText(f));
          const selected = await ctx.ui.select('SpecTorque · ' + LABELS.selectFinding + (last ? ' · ' + lastFinding(last) : ''), choices.length ? choices : ['No rule findings in this scope.']);
          const at = choices.indexOf(selected ?? ''); if (at < 0) return;
          const f = report.findings[at]; const evidence = f.evidence[0]; const location = evidence.path + ':' + evidence.line;
          last = findingChoice(report, at);
          showAssessment(report, findingCard(report, at));
          const content = await readWorkspaceArtifact(index.root, evidence.path);
          // Propose only against the assessed source.
          const source = report.artifacts.find(artifact => artifact.path === evidence.path);
          if (!source || await contentHash(content) !== source.hash) {
            // Reassess the same scope and return to its findings, instead of ending the review.
            ctx.ui.notify('Source changed since this assessment. The findings were analyzed again.', 'warning');
            report = await assess();
            continue;
          }
          const replacement = await ctx.ui.editor(replacementLabel(evidence.line) + ' — ' + findingSuggestion(f), content.split(/\r?\n/)[evidence.line - 1]);
          // A refused proposal (more than one line, a changed obligation) is reported and leaves the way back to the findings.
          const proposal = replacement !== undefined ? await createProposal(evidence.path, content, evidence.line, replacement, f.suggestion)
            .catch(e => { ctx.ui.notify('Proposal failed: ' + String((e as Error).message), 'error'); return undefined; }) : undefined;
          // An unchanged or cancelled edit has nothing to decide; a real one names the repository-relative path and line.
          if (proposal && proposal.original !== replacement) {
            const decision = await ctx.ui.select(applyTo(location) + '\n\nBefore:\n' + proposal.original + '\n\nAfter:\n' + proposal.replacement,
              [LABELS.applyToFile, LABELS.keepUnchanged]);
            if (decision === LABELS.applyToFile) {
              // A refused write leaves the file unchanged; a failed reanalysis must not hide a write that happened.
              const applied = await applyWorkspaceProposal(index.root, proposal).then(() => true,
                e => { ctx.ui.notify('Apply failed; the file is unchanged: ' + String((e as Error).message), 'error'); return false; });
              try {
                report = await assess();
                if (applied) ctx.ui.notify('SpecTorque: change applied and assessment refreshed.', 'info');
              } catch (e) {
                ctx.ui.notify((applied ? `Change applied to ${location}, but the analysis failed: ` : 'Analysis failed: ') + String((e as Error).message), 'error');
                return;
              }
            }
          }
          showAssessment(report);
          if (await ctx.ui.select('SpecTorque · ' + last, [LABELS.backToFindings, LABELS.done]) !== LABELS.backToFindings) return;
        }
      } catch (e) { if (ctx.hasUI) ctx.ui.notify(String((e as Error).message), 'error'); else throw e; }
    },
  });
}
