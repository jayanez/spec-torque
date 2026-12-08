import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';

const run = promisify(execFile);

// The spike itself runs against real Codex CLIs (npm run spike:codex-binding); these checks keep it from rotting.
test('the Codex binding spike scripts parse, list their scenarios and reject what they cannot run', async () => {
  for (const script of ['scripts/spike-codex-binding.mjs', 'scripts/codex-binding-spike/probe-server.mjs']) await run(process.execPath, ['--check', script]);
  assert.match((await run(process.execPath, ['scripts/spike-codex-binding.mjs', '--list'])).stdout, /reg-legacy-nocwd/);
  const out = await mkdtemp(join(tmpdir(), 'spectorque-spike-'));
  try {
    await assert.rejects(run(process.execPath, ['scripts/spike-codex-binding.mjs', '--only', 'no-such-scenario', '--out', out]), /Unknown scenario/);
    await assert.rejects(run(process.execPath, ['scripts/spike-codex-binding.mjs', '--repeat']), /needs a value/);
    // The probe refuses to run without a trace file, so a run cannot read as "the host sent nothing".
    await assert.rejects(run(process.execPath, ['scripts/codex-binding-spike/probe-server.mjs'], { env: { PATH: process.env.PATH } }), /SPECTORQUE_SPIKE_TRACE is not set/);
  } finally { await rm(out, { recursive: true, force: true }); }
});
