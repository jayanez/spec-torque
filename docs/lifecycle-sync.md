# Installed Lifecycle CLI journey

[Guía en español](lifecycle-sync.es.md)

This journey exercises selected acceptance-criteria fields in a disposable Azure
DevOps or Jira Cloud project. The commands are in SpecTorque 0.6.0 and later. Record
the archive checksum, product version and operator alias before starting.

## Install an exact version

Download `spectorque-<version>.tgz` and `SHA256SUMS` from the
[GitHub release](https://github.com/jayanez/spec-torque/releases) and check the
digest before installing. Use Node.js 22.20 or newer and a private directory outside
any source checkout. Offline installation also requires every transitive dependency
to be present in npm's local cache. Prepare that cache beforehand, or explicitly
allow public-registry access by omitting `--offline` from the install command. The
archive alone is insufficient on an empty cache.
```sh
umask 077
archive=/absolute/path/to/spectorque-<version>.tgz
shasum -a 256 "$archive"
npm install --prefix ./spectorque-lab --offline --ignore-scripts "$archive"
export PATH="$PWD/spectorque-lab/node_modules/.bin:$PATH"
spectorque --help
```

Keep this directory for the entire round trip: workspace identity is part of the
approval. Do not mix captures or receipts from different versions.

## Select the connection

Use Bash or Zsh in a new private working directory. Substitute your approved lab
names and IDs. Keep credential values in your local credential environment.
Azure accepts `SPECTORQUE_AZURE_ACCESS_TOKEN` or `AZURE_DEVOPS_PAT`. Jira uses
`SPECTORQUE_JIRA_EMAIL` and `SPECTORQUE_JIRA_API_TOKEN`. Browser login and CLI
authentication are separately verified.

The Azure identity needs project visibility and permission to edit work items in
the selected area; a PAT needs Work Items read/write scope for the chosen
organization. Jira needs Browse projects, access to the selected issues and Edit
issues, with the criteria field available for those stories. This connector uses
a site API token without scopes; scoped tokens routed through
`api.atlassian.com` are not supported. An HTTP authentication failure leaves the
live read unverified. See the [Azure PAT documentation](https://learn.microsoft.com/en-us/azure/devops/organizations/accounts/use-personal-access-tokens-to-authenticate)
and [Jira edit metadata](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/#api-rest-api-3-issue-issueidorkey-editmeta-get).

Choose Azure and its exact Area Path.
```sh
umask 077
provider=azure-devops
provider_args=(--tenant sandbox --project Lab --area 'Lab\Booking' --ids 4,5,6,7,8,9)
story_keys=4,5
```

For Jira, replace that connection with the following values. The test helper
expects the lab criteria field `customfield_10042`. A Jira read works without
`--criteria-field`, but a write or `--recover` is refused without it.
```sh
provider=jira-cloud
provider_args=(--tenant sandbox --project LAB --criteria-field customfield_10042 --ids LAB-1,LAB-2,LAB-3,LAB-4,LAB-5,LAB-6)
story_keys=LAB-1,LAB-2
```

## Read and prepare the change

The first command returns the authenticated actor ID. Keep that value for the
reviewed plan. Inspect both story fields and their original 30-minute wording
and billing negation before preparing the desired capture.
```sh
spectorque lifecycle-read "$provider" "${provider_args[@]}" --account-id
spectorque lifecycle-read "$provider" "${provider_args[@]}" > baseline.json
spectorque lifecycle-snapshot baseline.json --json
```

The summary lists stable IDs and display keys but omits field contents. Match the
two story keys to their stable IDs. Azure IDs usually match their numeric keys;
Jira stable numeric IDs differ from keys such as `LAB-1`. Replace both placeholders
below with the IDs from this capture, then inspect each complete criteria field.
```sh
story_ids=(REPLACE_WITH_FIRST_STABLE_ID REPLACE_WITH_SECOND_STABLE_ID)
for story_id in "${story_ids[@]}"; do
  spectorque lifecycle-snapshot baseline.json --item "$story_id" --json
done
spectorque lifecycle-round-trip raise baseline.json "$story_keys" raise
```

Preparation requires the English or Spanish booking example, including the billing prohibition. The duration must appear as one contiguous text fragment. Exported Jira captures require complete history with at most 98 entries to leave two of the 100 slots for the change and restoration. Azure must return the exact proposed HTML during patch validation before a direct write is offered.

The helper preserves the baseline and writes a hybrid desired snapshot and field
profile under a new directory. It changes exactly one 30-minute value per selected
story to 60 minutes. Offline inspection and preparation make local file reads.
The explicit provider commands make authenticated requests.

## Review and apply

Replace the actor placeholder with the ID observed above. Review the terminal's
account, workspace, source, field IDs, original values and execution modes. Type
the displayed batch digest only after verifying the selected changes.
```sh
actor_id=REPLACE_WITH_OBSERVED_ACCOUNT_ID
spectorque lifecycle-reconcile raise/desired.json baseline.json \
  --profile raise/profile.json --base-snapshot baseline.json --plan-for "$actor_id" \
  "${provider_args[@]}" --apply
spectorque lifecycle-read "$provider" "${provider_args[@]}" > observed.json
for story_id in "${story_ids[@]}"; do
  spectorque lifecycle-snapshot observed.json --item "$story_id" --json
done
```

A capture holds at most 1 MB, and this route needs all the selected items: `--account-id`,
`--apply` and `--recover` stop when they do not fit. To apply, capture again with fewer
`--ids`, keep the predecessors of each story among them, and prepare the change again. A
plan belongs to its capture, so fewer IDs with the earlier files are refused.

A predecessor whose description could not be read blocks the stories that depend on it, as
`unobserved-predecessor`. It happens when Jira leaves the description out, when Azure does
not confirm that an empty one is empty, or when it is longer than 100,000 characters as
captured. Inspect that item, correct its access or shorten its text, and capture again.

A predecessor that is not in the capture blocks the items that depend on it, as
`unobserved-predecessor`, with every provider and also when the predecessor is closed.
A GitHub Projects capture records the blockers of an Issue as dependencies, so an Issue
blocked by one without a card in the Project, closed or not, has no planned update.

A field that a capture records as `forbidden` (no permission) stays apart from an unknown
one: it has its own state, blocks that item's operations with the reason `forbidden`, and
the terminal says so. Only GitHub Projects captures can record it. Jira and Azure DevOps
reads record missing access as unknown, or fail.

A retirement cannot be confirmed without access or without a read. `--retire-item` with
`--retire-field` needs a provider capture that records the field as empty, or a complete,
unfiltered GitHub Project capture that does not contain the item. A Jira or Azure DevOps
item that is gone cannot be confirmed as retired, because the provider does not distinguish
deletion from lost access.

### Accept each change of meaning

Since 0.6.1 the preservation guard also reads each selected update. For every
sentence that loses or changes an obligation, a quantity, a prohibition or an
identifier, and for every sentence that is removed, the terminal shows the
current and the new text and asks you to type `accept 1`, `accept 2` and so on
(`aceptar 1` for a Spanish capture). It asks for the batch digest last. Any other
answer, including Ctrl+D or a closed input, cancels the whole batch: the command
says so, reports `declined` and exits 2. Ctrl+C stops the command. Nothing is
written in either case. At the manual Jira step the batch has already started:
when input ends there, or on Ctrl+C, the issue is read back. The change stays
`uncertain` and the batch stops, unless the saved edit is verified; then the batch
goes on to its next operation. The booking change asks once per story, both to
raise it to 60 minutes and to restore it. The `--plan-for` preview without
`--apply` prints the same list on the error stream and leaves the plan on
standard output unchanged. A pasted digest alone no longer approves such a batch.

Moved or added sentences and new markup do not ask. A list item is read with the
obligation of its lead-in, so an item moved from `The system MUST NOT:` to
`The system MUST:` does ask, and is shown as `[MUST NOT] charge cards`. The
lead-in has to end with a colon, and only list items take its obligation. A table
row is read as one sentence, and a sentence that continues on another line as
separate sentences, so wrapping it differently can ask. The check
compares words, so some changes that keep the meaning can ask, such as
`60 minutes` to `1 hour`, a reworded prohibition, or a sentence split in two. A
quantity or obligation added to an existing sentence asks as well.

The check does not understand the text. In general, any other word changed in a
sentence that keeps its listed terms is **not** reported. For example:

- Another subject, verb or value: `Admins MUST approve` to `Users MUST approve`, also between table rows.
- A scope label with other words beside it: `Out of scope: refunds` to `In scope: refunds`, or items moved between those lists.
- Negations outside its word list: `cannot` to `can`, or a removed `jamás`.
- Obligations without a listed modal: `is required` to `is optional`.
- An added qualifier: `if possible`.
- A new sentence that weakens an existing one: `This does not apply to premium orders.`
- Numbers written as words, comparisons, signs and superscripts: `sixty` to `ninety`, `<` to `>`, `-5` to `5`, `10²`.
- Units outside its list (`%`, `ms`, seconds, minutes, hours, days, `MB`, `GB`): `5 weeks` to `5 years`.
- Items moved under another heading, or under a lead-in without a colon, and paragraphs or table rows moved under any lead-in.
- Look-alike letters, zero-width characters, and text hidden in ways other than `hidden`, `display: none` or `visibility: hidden`, such as a zero font size.
- Link targets, images, mentions and other content that is not text.

The terminal prints the complete original and new value of each selected field
above the questions. Read those before typing the digest: the list of changes is
an aid, not a replacement.
The receipt records the batch and its outcome, not these acknowledgements.
`--recover` only observes, so it does not ask for them.

### Verify the update

A direct Azure update also requires a successful PATCH response. If the response or its receipt is lost, recovery still reads the field but leaves the result uncertain, even for an identical edit by the same account.

Azure verification and recovery require the exact HTML at the immediately following revision and the authenticated account as its editor. Missing editor evidence leaves the result unverified.

If Azure accepts the update but asks, with `Retry-After`, for a longer wait than the verification can take, the result stays uncertain: wait that long, then run the same command with `--recover`.

Acceptance criteria written in Markdown are not updated directly: preparing,
approving and writing them is refused with that reason. The same applies to
criteria whose format Azure did not prove, because the read fell back to 7.1 or
the mark is not one that SpecTorque knows: a plan lists them as blocked with
`unproven-format`, in either direction. Edit them in Azure Boards.

The repro steps of a bug are only read. When the profile maps them, a plan names
them as `read-only`, which holds back no other field, and they cannot be
retired. Edit them in Azure Boards.

Azure validates its criteria patch and guards the write with the current work
item revision. Jira checks field editability and pauses for the operator's manual
edit. After that edit, press Enter to request independent readback. A verified
receipt requires the reread field to match the approved resulting criteria. Keep blocked, uncertain and
unverified results pending.

Before saving an assisted edit, compare the current complete field and revision
with the approved original. If they differ, cancel and capture a fresh plan.
Assisted verification checks the final ADF and a complete bounded changelog: one
edit after the history IDs recorded in the approved capture, by the authenticated actor, affecting only the
selected criteria field, followed by another unchanged read. Missing history,
multiple intervening edits, missing baseline history IDs or more than 100 history entries
leave the operation unverified. This detects interference; the provider UI does
not offer the adapter an atomic revision guard.

Inspect the new capture and confirm the complete criteria, including the billing
negation, before restoring. A 60-minute number alone is insufficient evidence.

## Restore and verify

The restoration is a separate reviewed batch bound to the newly observed
revision. It accepts a field still at baseline or exactly at the proposed value.
An unexpected intermediate value requires reconciliation. If independent inspection
shows every selected field already at baseline, skip the empty apply batch and
record that verified baseline. Otherwise apply the remaining restoration changes.
```sh
spectorque lifecycle-round-trip restore baseline.json "$story_keys" restore observed.json
spectorque lifecycle-reconcile restore/desired.json observed.json \
  --profile restore/profile.json --base-snapshot observed.json --plan-for "$actor_id" \
  "${provider_args[@]}" --apply
spectorque lifecycle-read "$provider" "${provider_args[@]}" > restored.json
for story_id in "${story_ids[@]}"; do
  spectorque lifecycle-snapshot restored.json --item "$story_id" --json
done
```

Compare each entire restored criteria field with its baseline. Record the eight
real observations separately, four at 60 minutes and four restored to 30,
with the evidence type, direct or assisted mode, actor alias, elapsed time,
package checksum and receipt. Preserve missing observations.

## Recover after interruption

Keep the original captures, mapping, actor ID and selection for the interrupted
batch. For the forward change, use the following command.
```sh
spectorque lifecycle-reconcile raise/desired.json baseline.json \
  --profile raise/profile.json --base-snapshot baseline.json --plan-for "$actor_id" \
  "${provider_args[@]}" --recover
```

If the selected items no longer fit in 1 MB, keep the original files and pass in `--ids`
only the items that the batch changes. Recovery takes the plan from those files and reads
only its operations. An operation whose ID is left out stays uncertain.

For an interrupted restoration, use its original restoration inputs instead.
Recovery checks the existing receipt and independently reads started operations.
It reports `complete: false` and exit code 2 while a selected operation remains
unverified. Unstarted successors need a fresh reviewed plan. Execution and
recovery share a per-batch marker. A marker from a terminated process requires
operator inspection and confirmation that the executor has stopped before removal.

Hybrid local writes require explicit local paths, field excerpts and whole-file
hashes. One local field per file can be selected in a batch. Recovery proves the
approved replacement against the complete original-file hash as well as the
recorded result hash. Legacy receipts without the result hash remain uncertain.
Local writes require Linux with procfs; other hosts report the capability as
unknown. Other editors do not honor the lock, so close them before writing.
See [local write limits](lifecycle-local-writes.md).

See [provider coverage and limits](lifecycle-provider-feasibility.md) and
[planning and reconciliation](planning.md#reconcile-mapped-lifecycle-fields).
