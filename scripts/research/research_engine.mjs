import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';

const [source, output] = process.argv.slice(2);
const baseline = '3fb4914cbe508e4c1b603d24f919d55a348e6935';
const revision = execFileSync('git', ['-C', source, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const differences = execFileSync('git', ['-C', source, 'diff', 'HEAD', '--', 'src'], { encoding: 'utf8' });
if (revision !== baseline || differences) throw new Error('Expected unchanged frozen engine source');

await build({
  entryPoints: [join(source, 'src/core.ts')], outfile: resolve(output), bundle: true,
  platform: 'neutral', format: 'esm', logLevel: 'warning',
  plugins: [{
    name: 'research-instrumentation',
    setup(builder) {
      builder.onLoad({ filter: /\/core\/analyze\.ts$/ }, async ({ path }) => {
        let contents = await readFile(path, 'utf8');
        const insert = (needle, replacement) => {
          if (contents.split(needle).length !== 2) throw new Error('Frozen source shape changed');
          contents = contents.replace(needle, replacement);
        };
        insert('const requirement = !fenced', 'const baseline = !fenced');
        insert('return { path: artifact.path, line: index + 1, text, artifact, requirement };',
          'return { path: artifact.path, line: index + 1, text, artifact, requirement: policy?.admit(artifact.path, index + 1, baseline) ?? baseline };');
        insert('function linesOf(artifact: Artifact)', 'function linesOf(artifact: Artifact, policy)');
        insert('requirements: Line[]):', 'requirements: Line[], policy):');
        insert('hasObservableCue(line.text)', 'policy?.cue("E1.2", line.path, line.line, hasObservableCue(line.text)) ?? hasObservableCue(line.text)');
        insert('hasNormativeModal(line.text)', 'policy?.cue("E1.4", line.path, line.line, hasNormativeModal(line.text)) ?? hasNormativeModal(line.text)');
        insert('options: AnalyzeOptions = {}', 'options: AnalyzeOptions = {}, policy?');
        insert('active.flatMap(linesOf)', 'active.flatMap(artifact => linesOf(artifact, policy))');
        insert('evaluateSpecial(def.id, relevant, requirements)', 'evaluateSpecial(def.id, relevant, requirements, policy)');
        insert('const status = special?.status', 'if (special) policy?.observe(def.id, special.hits);\n    const status = special?.status');
        return { contents, loader: 'ts' };
      });
    },
  }],
});
