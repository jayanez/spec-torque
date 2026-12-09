import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import {
  analyze, defaultScope, DISCLAIMER, findingCard, hostIndex, parseScopeArgs, PRODUCT_VERSION,
  readScope, scopeLabel, scopeRequest, summaryLine, titleLine, loadCredit, presentation,
} from './runtime/integration.js';

const COMMAND = 'spectorque-review';
const FINDING_LIMIT = 12;

function registerReview(pi: ExtensionAPI) {
  pi.registerCommand(COMMAND, {
    description: 'Review local specifications with file and line evidence. Optional: a feature, a folder or --changed [base].',
    async handler(args, ctx) {
      let content: string;
      try {
        const index = await hostIndex(ctx.cwd);
        const scope = parseScopeArgs(args, index) ?? defaultScope(index);
        if (!scope) throw new Error('Choose a feature or folder to review in this workspace.');
        const assessment = await analyze(await readScope(index, scopeRequest(scope)));
        const credit = await loadCredit(index.root, assessment);
        const confirmations = presentation().confirmationLines(credit);
        const findings = assessment.findings.slice(0, FINDING_LIMIT)
          .map((_, position) => findingCard(assessment, position).join('\n'));
        if (findings.length < assessment.findings.length) {
          findings.push(`Showing ${findings.length} of ${assessment.findings.length} findings. Select a narrower scope for more detail.`);
        }
        content = [
          titleLine(PRODUCT_VERSION, assessment.name), 'Scope: ' + scopeLabel(scope), summaryLine(assessment, credit),
          ...(confirmations.length ? [confirmations.join('\n')] : []),
          ...findings, DISCLAIMER,
        ].join('\n\n');
      } catch (error) {
        content = `SpecTorque review failed: ${error instanceof Error ? error.message : String(error)}`;
      }
      if (ctx.hasUI) {
        ctx.ui.setWidget(COMMAND, content.split('\n'));
      } else {
        await pi.sendMessage({ customType: COMMAND, content, display: true }, { triggerTurn: false });
      }
    },
  });
}

export default {
  name: 'pi-spectorque',
  extensions: [registerReview],
};
