# Local Lifecycle writes

Local field updates require Linux with procfs. The helper uses directory
descriptors and refuses symlinks, hardlinks and paths outside the workspace.
Other hosts report the capability as unknown. Provider updates do not require
this helper.

The helper syncs the replacement before renaming and syncs its directory
afterward. Verification also syncs the observed file and directory. The lock
coordinates SpecTorque writers. Other editors do not honor
that lock: a change between the final comparison and rename can still be lost.
Close other writers before applying a local update. A failed sync after rename
leaves the outcome uncertain; inspect the file before retrying.
