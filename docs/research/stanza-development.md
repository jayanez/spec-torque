# Stanza development probe

This runner exercises five constructed passages with a frozen engine build.
Build 3fb4914cbe508e4c1b603d24f919d55a348e6935 in a separate checkout on
Node 22.20 or newer in the Node 22 series, then run:

```sh
node --import tsx scripts/research/lab.ts --engine "$FROZEN/dist/core.js" \
  --protocol fixtures/research/development.json --split development \
  --arms A,B,C0,C1 --out "$OUTPUT"
```

C0 and C1 require --python and --models with verified offline assets. The
worker requires macOS sandbox-exec with network denial and starts afresh for
each passage. Missing resources and worker failures are abstentions, with the
deterministic result retained separately. Keep this probe on public fixtures.
The current prototype checks lexical signals on isolated passages. A natural
holdout, full-document admission analysis, warm profiling and adjudicated
reference labels are pending.
