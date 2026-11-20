# Controlled OpenSpec inventory

Run from a clean, pinned SpecTorque checkout with Node 22.20+ from the Node 22
series and locked dependencies already provisioned. Use an offline environment
and read-only local Git snapshots containing the approved OpenSpec trees.
Record the exact SpecTorque Git SHA alongside the private run. This command
reads Git objects at the selected commit and does not need a checkout or remote.
The engine uses conventional path classification, including on nested roots.
Review document eligibility against the team's convention before sampling.

In a separate output directory with mode 0700, generate a stable per-study
32-byte key with mode 0600, and prepare a local scope file. Keep both private.
The following values are illustrative:

```json
{
  "version": 1,
  "snapshots": [{
    "repo": "/absolute/path/to/local-git-copy",
    "id": "70992e88-c642-4cbb-b001-d16afe29eb38",
    "revision": "0000000000000000000000000000000000000000",
    "roots": ["openspec", "service/openspec"],
    "eligibleFamilies": ["current_spec", "change_delta"]
  }]
}
```

Replace the revision with the exact commit, select the approved roots and set
eligible families explicitly. Optionally add a `languages` object keyed by
repository-relative file path. Values are `en`, `es`, `mixed`, `other` or
`unknown`. Missing labels remain unknown. Record adoption observations and
confirmed structural exceptions in the private study record.

```sh
node --import tsx scripts/research/openspec-inventory.ts \
  --scope "$SCOPE" --key "$KEY" --out "$PRIVATE_OUTPUT/inventory.json"
```

The initial batch accepts at most three snapshots. It inventories tracked
entries inside the approved roots, ignores symlinks and submodule contents,
and analyzes regular Markdown candidates under the engine's size limits.
Output distinguishes declared eligibility, discovery, classification, archive
exclusion and admitted line counts. A bounded assessment summarizes the
combined approved scope. Project completeness and cross-artifact checks can
depend on the selected scope. A shallow tree, missing objects, unsupported
encoding or a size limit can prevent completion. Check the selected commit
and roots locally, then narrow the input where needed.

Keep the inventory and key in the approved environment. Inventory JSON
contains private paths, revisions and links between opaque IDs and real
files. It has no automatic export. Apply the agreed retention and deletion
policy there. After inventory review, group document revisions, translations
and derivatives before any split. Sample alerted and unalerted eligible units
and hold out complete source lineages. This command reports engine admission
and assessment signals. Precision and recall require independently labelled
units from the sampled population.
