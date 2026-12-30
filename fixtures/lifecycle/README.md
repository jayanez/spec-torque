# Booking Lifecycle fixtures

All data in this directory is synthetic and authored for SpecTorque. Each `<provider>-<language>.json` records the same booking and billing scope at the second revision. Azure Boards fields preserve HTML criteria and the separate Wiki design excerpt. Jira preserves ADF criteria and uses stable issue IDs alongside display keys. GitHub keeps Project item identity separate from the issue number in its display key.

The `-1.1` files are the same captures and Jira profile in contract version 1.1, with types, parents, links, state categories, a milestone and an entry that was not read. Their forbidden card and other new values are invented for the contract: they are no record of what a provider returns.

The reference file defines the expected 30-minute baseline, 60-minute edit, negation, unnumbered billing requirement, technical design, Jira rename and adverse provider responses. The snapshots include duplicate titles, an unknown dependency and a closed booking with a pending task. Use the same records in external-only mode and pair them with the Git side below for a hybrid replay. The reference file holds the expected values. The recorded provider fragments support evidence tests. The failure cases serve as inputs and expectations for later connector and receipt tests.

`git/en` and `git/es` hold the Git side of a hybrid replay as Markdown: a specification with the 30-minute rule, its negation, billing and an unreadable dependency, plus the design plan and the open task. The replay commits them to a temporary repository and reads them from that commit.

Use the [offline replay](../../docs/lifecycle-demo.md) ([español](../../docs/lifecycle-demo.es.md)) to compare all six fixtures with an installed CLI.

From the repository root, run `node --import tsx --test tests/lifecycle-snapshot.test.ts`. Check fixture hashes with `(cd fixtures/lifecycle && shasum -a 256 -c SHA256SUMS)`. Fixture results are synthetic and provide no live provider or human qualification.

The Jira profile maps fields by stable provider ID and retains the former display key. Use `jira-cloud-base.json` with `--base-snapshot` to replay the 30-to-60-minute edit and its impact on the pending task without changing the Git worktree.
