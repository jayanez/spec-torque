# Local feedback spike

The development CLI operates on explicit events. Use original or licensed
fixtures. Validate a manual event without persistence:

```sh
node --import tsx scripts/research/feedback.ts validate --input "$EVENT"
```

An event has schemaVersion 1, opaque UUIDs revision and unit, engineSha,
engineVersion, rule, language, format, source, disposition and createdAt
(ISO UTC). A missed finding uses source unflagged_review. All other dispositions
use source finding. Use record with --input and --store to opt in to persistence.
Use list or export with --store to inspect local events or preview the sanitized
export on standard output. Use delete with --store and --id to remove an event.

This is an intake prototype. Replay, expiry, clarification evaluation and
comparisons of workflow effort require subsequent implementation.

The synthetic replay probe exercises findings, proposal guards and deterministic
clarification questions without writing to source:

```sh
node --import tsx scripts/research/replay.ts --packet fixtures/research/replay-development.json --out "$OUTPUT"
```

The probe does not measure review effort or estimate detector accuracy.
