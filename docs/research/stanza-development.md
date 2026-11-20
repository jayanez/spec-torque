# Offline Stanza development evaluation

**Decision: iterate.** Carry C0 forward as the sole primary candidate for the
natural-document pilot. Keep C1 as a descriptive ablation. Keep linguistic
feedback arm F2 in [#39](https://github.com/jayanez/spec-torque/issues/39)
gated. The current evidence is limited to constructed examples. The design
and operating limits follow [issue #38](https://github.com/jayanez/spec-torque/issues/38).

## Constructed results

The [packet](../../fixtures/research/development.json) and [observed evidence](../../fixtures/research/development-evidence.json) contain 23 targets in 17 documents, with 22 known references and
one intentionally unresolved Spanish use of “pueden”. All three cold
repetitions produced identical target rows and document assessments. A is
the frozen engine at `3fb4914cbe508e4c1b603d24f919d55a348e6935` (0.1.3).
A ran on the original documents. Its instrumented report matched the
unmodified report after removing its timestamp in every document. The
instrument records admission and uncapped evidence. The B/C variants use
an experimental Markdown/admission and cue policy on the same bytes.

| Rule / language | Arm | Known | TP | FP | TN | FN | Abstain + | Abstain − | Coverage |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| E1.2 EN | A | 8 | 2 | 0 | 1 | 1 | 1 | 3 | 50% |
| E1.2 EN | B, C0, C1 each | 8 | 4 | 0 | 4 | 0 | 0 | 0 | 100% |
| E1.4 EN | A | 7 | 4 | 3 | 0 | 0 | 0 | 0 | 100% |
| E1.4 EN | B | 7 | 4 | 2 | 1 | 0 | 0 | 0 | 100% |
| E1.4 EN | C0, C1 each | 7 | 4 | 0 | 3 | 0 | 0 | 0 | 100% |
| E1.2 ES | A | 4 | 3 | 0 | 0 | 1 | 0 | 0 | 100% |
| E1.2 ES | B, C0, C1 each | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 100% |
| E1.4 ES | A, B, C0, C1 each | 3 | 3 | 0 | 0 | 0 | 0 | 0 | 100% |

Every arm predicted positive on the one unknown reference. Unsupported
reference count was zero in every cell. Only E1.4 EN uses Stanza features
for a policy decision in this iteration. E1.4 EN has four constructed
lineages, including one lineage with both name cases. Its observed loss
reduction of 2/7 has no meaningful clustered interval. C0 and C1 labeled
the two names PROPN and preserved permissive “may” as AUX. They agreed on
all 23 decisions. B already removed the calendar false positive and covered
the seeded measurement misses.

A admitted 19 lines across the packet, B 19, and C0/C1 17 each. A admitted
the calendar line and emitted I1.2. B removed that line and finding, leaving
zero requirements in that document and unknown E1.2, E1.4, E2.1, I1.2 and
I2.2. B admitted the active EARS line and emitted I1.2 while excluding its
quoted, fenced and example-section copies. A supported E1.2 on the separate
ID-prefixed EARS control. C0/C1 removed two I1.2 findings on the names. The
document with an explicit permission on another line moved I1.2/I2.2 from
partial to supported. The name-only document lost admission and moved the
dependent practices to unknown. The full report retains statuses and
findings for every practice and original evidence lines.

Stanza returned aligned features for 20 targets per arm. The other three
were structural exclusions. Python offsets were checked against original
code points, UTF-16 and UTF-8 offsets. The paired Spanish probe exercised
BOM/CRLF, NFC/NFD, an astral character and MWT expansions `al → a + el`
and `del → de + el`. The runner checks original token spans and reports
alignment failures as abstentions. Evidence for MWT constituent words uses
the enclosing token span. The Markdown policy covers the selected
heading, quote and fence cases. Nested containers, extended Markdown,
words normalized by the tokenizer and longer or mixed-language passages
need broader development coverage.

## Reproduction and resource provenance

[Resource lock](../../fixtures/research/resources-lock.json) records Stanza
1.15.1, CPU PyTorch 2.10.0, the Python 3.13 ARM64 wheel closure and the
resource-manifest commit. Wheel SHA-256 values match PyPI or the PyTorch CPU
index. The 12 model files matched both the pinned Hugging Face LFS SHA-256
and the Stanza manifest MD5. Tokenize, POS, lemma and depparse explicitly
use EWT/AnCora `nocharlm` packages. MWT uses the treebank-specific package.
POS and depparse use the local `conll17` pretrain. C0 loads 265,461,181
model bytes. C1 adds dependency parsing for 474,375,016 total model bytes.

Stanza and the pinned model cards declare Apache-2.0. The English model
card identifies additional [SPECIALIST Lexicon terms](https://stanfordnlp.github.io/stanza/combined_models.html#specialist-lexicon).
The lock preserves wheel license metadata and embedded notice paths,
including GPL metadata for udapi and udtools. Upstream treebank notices
identify [EWT (CC BY-SA 4.0)](https://universaldependencies.org/treebanks/en_ewt/)
and [AnCora (CC BY 4.0)](https://universaldependencies.org/treebanks/es_ancora/).
Upstream embedding provenance and redistribution obligations for a product
distribution remain open. The lab uses local copies.

Provision the pinned Hugging Face URLs and resources manifest into an
isolated staging directory. Use the lock to verify their SHA-256 digests
and obtain the exact listed wheel artifacts. Generate pip requirement
lines as `name==version --hash=sha256:digest`. Install with
`pip install --no-index --find-links /wheels --require-hashes --no-compile
--target /runtime -r /requirements.txt` in a separate network-disabled
container using the locked wheel and requirement mounts. The replay image
is `python@sha256:2d44738ebf4ce5f63b9d9ea871e9c7cfdc0426f7b0c97cac915fd88ded1d86bb`.

Build the frozen engine from the pinned checkout with Node 22.20+ in
the Node 22 series. Then use the public development packet:

```sh
node scripts/research/research_engine.mjs "$FROZEN" "$INSTRUMENTED.mjs"
node --import tsx scripts/research/lab.ts --engine "$FROZEN/dist/core.js" \
  --instrumented "$INSTRUMENTED.mjs" --protocol fixtures/research/development.json \
  --split development --models "$MODELS" --runtime "$RUNTIME" \
  --lock fixtures/research/resources-lock.json --out "$OUTPUT"
python3 scripts/research/summarize.py "$OUTPUT"
```

Docker Desktop on macOS ARM64 used a read-only root and input mounts, an
unprivileged worker, no capabilities, a 64 MiB ephemeral tmpfs and no
network. Both IPv4 and IPv6 probes returned `ENETUNREACH`. The cgroup had
a 2 GiB memory cap with swap disabled. Every worker rechecks the network
probes and memory cap before importing Stanza. `DownloadMethod.NONE` is
explicit. Missing manifest and wrong-digest manifest controls each returned
40 C arm abstentions across both variants, including no inference for
the affected passages. The first real attempt exposed a missing writable
temporary directory for PyTorch and correctly emitted worker failures. The
final launcher supplies only the bounded tmpfs.

| Arm | Startup, s | Cold first batch, ms | Warm batch, ms | Peak process RSS, MiB | Host wall, s |
| --- | ---: | ---: | ---: | ---: | ---: |
| C0 | 6.14–6.42 | 413–441 | 345–380 | 708–709 | 8.29–8.69 |
| C1 | 6.46–7.24 | 1055–1117 | 982–1115 | 1052–1059 | 11.18–12.24 |

Three fresh worker processes per arm, each with one cold batch followed
by three warm repetitions. Peak RSS is Linux worker-process RSS. The
cold start includes import and model loading. For the same reference
fixture and machine, freeze a startup-plus-first-batch host budget of
20 seconds, warm batches at three seconds, the 2 GiB cgroup cap, and
equality of repeated features. For natural packets apply the issue's
60-second worker startup and 10-second per-batch caps, plus 4 KiB per
passage, 64 passages and 64 KiB per batch. That operating envelope still
needs validation at natural-packet scale.

## Implication for #39

The two English name cases justify testing the cheaper C0 hypothesis
against the deterministic workflow on natural evidence. They cannot enable
F2. C1 added no decisions in development, while loading 209 MB more model
data and taking about three times as long per warm batch. E1.2 has no
incremental linguistic gain in this candidate. For Spanish permission
versus possibility, collect negative and unresolved contexts before
proposing a distinct policy. Follow the [natural evaluation protocol](stanza-natural-protocol.md)
before opening the reserve.
