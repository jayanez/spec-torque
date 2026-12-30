/** Bounds shared by the readers, the local API and the texts that name them. */

/** Bytes of one Lifecycle snapshot. */
export const LIFECYCLE_SNAPSHOT_LIMIT = 1_000_000;
/** Items of one Lifecycle snapshot, and so of one provider read. */
export const LIFECYCLE_ITEM_LIMIT = 500;
/** Options of one list the Sources assistant shows, and the personal Projects GitHub is asked for. */
export const DISCOVERY_LIMIT = 200;
export const DISCOVERY_PROJECT_LIMIT = 50;
/** Provider connections one local server holds open, and how long each lasts. */
export const CONNECTION_LIMIT = 12;
export const CONNECTION_MINUTES = 30;
/** The longest single wait, and the longest total wait of one operation, when a provider sends Retry-After. */
export const RETRY_WAIT_SECONDS = 30;
export const RETRY_TOTAL_SECONDS = 60;
/** The longest wait that a Retry-After is read as: a longer one holds the next request no longer than this. */
export const RETRY_AFTER_LIMIT_SECONDS = 86_400;
/** Files listed in a folder without git, documents indexed in any work tree, and entries of an imported folder. */
export const FILE_LIST_LIMIT = 25_000;
/** Levels of nested folders. */
export const FOLDER_DEPTH_LIMIT = 12;
/** Documents read from a public GitHub repository. */
export const PUBLIC_REPOSITORY_LIMIT = 100;
/** Characters of one proposed replacement. */
export const REPLACEMENT_LIMIT = 20_000;
/** Analyses the Workbench keeps for the session. */
export const HISTORY_LIMIT = 20;
/** Bytes the local server accepts in one request. */
export const REQUEST_LIMIT = 6_000_000;

/** What a refusal ran into, as a code the Workbench can name in the viewer's language. The message stays English. */
export const LIMIT_CODES = ['workspace-files', 'document-size', 'analysis', 'replacement', 'request-size',
  'github-files', 'github-size', 'github-tree', 'github-rate'] as const;
export type LimitCode = typeof LIMIT_CODES[number];
export class LimitError extends Error {
  constructor(readonly code: LimitCode, message: string) {
    super(message);
    this.name = 'LimitError';
  }
}
