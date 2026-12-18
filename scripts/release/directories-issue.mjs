// The per-release issue `directories: v<version>`: the owner's steps in the Anthropic and OpenAI portals, as
// checkboxes, written from the JSON that `release:directory-artifacts --json` prints. post-release.yml opens it
// (label `directories`); `release:status` counts its unticked `- [ ]` lines as the open directory steps, so only
// a step the owner must still do is a checkbox and everything else is plain text.
// Usage: node scripts/release/directories-issue.mjs <directory-artifacts.json>   (prints {"title","body"})
import { readFile } from 'node:fs/promises';
import { isMain, parseArgs, REPOSITORY } from './cli.mjs';

const docs = `https://github.com/${REPOSITORY}/blob/develop/docs/directory-candidates.md`;
export const LABEL = 'directories';
export const directoriesTitle = version => `directories: v${version}`;

/** A fenced block that no content can close early. */
const fence = text => {
  const longest = Math.max(2, ...[...String(text).matchAll(/`+/gu)].map(match => match[0].length));
  const ticks = '`'.repeat(longest + 1);
  return `${ticks}\n${String(text).trim()}\n${ticks}`;
};

function anthropic(version, claude) {
  if (!claude) return ['## Anthropic plugin directory', '', 'Not prepared in this run (`--only openai`). No branch, tag or scan to wait for.'];
  const commit = `[\`${claude.commit.slice(0, 12)}\`](https://github.com/${REPOSITORY}/commit/${claude.commit})`;
  const tag = `[\`${claude.tag}\`](https://github.com/${REPOSITORY}/tree/${claude.tag})`;
  const lines = ['## Anthropic plugin directory', ''];
  lines.push(`- Ref: branch \`claude-plugin\` at ${commit}, tag ${tag}${claude.published ? '' : ' (not on the remote yet)'}.`);
  lines.push(`- ZIP: \`${claude.asset}\` ([asset](https://github.com/${REPOSITORY}/releases/download/v${version}/${claude.asset})), sha256 \`${claude.sha256}\`.`);
  lines.push(`- ${claude.files} files; the committed tree matches the ZIP byte for byte${claude.clientValidated ? ' and passed `claude plugin validate`' : ' (`claude plugin validate` was skipped)'}.`);
  if (claude.holds.length) {
    lines.push('', 'The directory holds a version with these for a reviewer, so the publish step waits for that review ([holds](' + docs + '#claude-plugin-bundle)):');
    for (const hold of claude.holds) lines.push(`- ${hold}`);
  }
  lines.push('');
  if (!claude.published) {
    lines.push('The remote does not have this ref, so there is nothing to scan; re-run post-release.yml for this version.');
    return lines;
  }
  // The builder's first commit on the branch has no parent: the one-time setup is only for that release.
  if (claude.branchParent === null) lines.push(`- [ ] First submission only: do the one-time setup (rulesets, webhook, Submit new, Plugin bundle with repository \`${REPOSITORY}\`, plugin path \`claude-plugin\`, branch \`claude-plugin\`, data handling and compliance answers) from [First submission to Anthropic](${docs}#first-submission-to-anthropic-owner)`);
  lines.push(`- [ ] The portal's scan of \`claude-plugin\` at ${commit} finished and shows no error`);
  lines.push('- [ ] Publish update in the Anthropic portal (after the reviewer hold, if any)');
  return lines;
}

function openai(version, codex) {
  const lines = ['## OpenAI plugin directory', ''];
  lines.push(`- ZIP: [\`${codex.asset}\`](https://github.com/${REPOSITORY}/releases/download/v${version}/${codex.asset}), sha256 \`${codex.sha256}\`.`);
  if (!codex.ok) {
    lines.push('', 'This repository\'s check of the ZIP failed, so do not upload it:', '', fence(codex.problem ?? 'no detail'));
    return lines;
  }
  lines.push('- It passed `verify-codex-skills-package.mjs` against `SHA256SUMS`.', '');
  lines.push('- [ ] Upload the ZIP at the OpenAI plugins portal as a new version (each upload needs a new version)');
  lines.push('- [ ] The portal scans finished without errors');
  lines.push('- [ ] Submit the version');
  lines.push('- [ ] Publish after approval');
  return lines;
}

/** `{ title, body }` of the issue for a result of `release:directory-artifacts --json` (pure). */
export function directoriesIssue(result) {
  const { version } = result;
  const body = [
    `Directory steps for SpecTorque ${version}, part of the directory distribution of #343. \`post-release.yml\` wrote this issue from the artifacts it prepared; every portal action, declaration and approval is the owner's, and nothing was submitted. Tick a box only after seeing the step. \`npm run release:status -- ${version}\` counts the unticked boxes. These steps do not block the release.`,
    '',
    ...anthropic(version, result.claude),
    '',
    ...openai(version, result.codexSkills),
    '',
    '## Observations',
    '',
    `- [ ] Record Submitted, Validation / review and Published for each directory in the [Directory observations](${docs}#directory-observations) table by pull request, with the date and the digest. post-release.yml wrote the artifact, ref, Prepared and Verified cells (in its forward-port pull request, or in the \`post-release-directories\` artifact of the run when only the directories ran)`,
    '',
  ].join('\n');
  return { title: directoriesTitle(version), body };
}

if (isMain(import.meta.url)) {
  const { positional } = parseArgs(process.argv.slice(2));
  if (positional.length !== 1) {
    console.error('Usage: node scripts/release/directories-issue.mjs <directory-artifacts.json>');
    process.exit(2);
  }
  try {
    console.log(JSON.stringify(directoriesIssue(JSON.parse(await readFile(positional[0], 'utf8')))));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
