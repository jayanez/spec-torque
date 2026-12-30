import { READ_LIMIT, SIZE_LIMIT } from '../core/artifacts.js';
import { MAX_CITED_LINES, MAX_REVIEWER } from '../core/confirmation.js';
import { t, type MessageKey, type Params } from '../core/i18n.js';
import {
  CONNECTION_LIMIT, CONNECTION_MINUTES, DISCOVERY_LIMIT, DISCOVERY_PROJECT_LIMIT, FILE_LIST_LIMIT, FOLDER_DEPTH_LIMIT, HISTORY_LIMIT,
  LIFECYCLE_ITEM_LIMIT, LIFECYCLE_SNAPSHOT_LIMIT, PUBLIC_REPOSITORY_LIMIT, REPLACEMENT_LIMIT, REQUEST_LIMIT,
  RETRY_TOTAL_SECONDS, RETRY_WAIT_SECONDS,
} from '../core/limits.js';
import { PLANNING_SCOPE_LIMIT } from '../core/planning.js';
import type { Language } from '../core/types.js';
import { ARCHIVE_LIMIT } from './archive.js';

const MB = 1_000_000;
const size = SIZE_LIMIT / MB;
const total = PLANNING_SCOPE_LIMIT / MB;
const files = READ_LIMIT;
const entries = FILE_LIST_LIMIT;
const items = LIFECYCLE_ITEM_LIMIT;

interface LimitHint {
  title: MessageKey;
  why: MessageKey;
  /** The bounds that the message, its title and its explanation name. They come from the code that enforces them. */
  figures?: Record<string, number>;
}

/** Every message that says a limit was reached or applies, and why that limit exists. */
export const LIMIT_HINTS = {
  'lifecycle.connection.allCards': { title: 'ui.limit.title.read', why: 'ui.limit.why.allCards',
    figures: { cards: items, size: LIFECYCLE_SNAPSHOT_LIMIT / MB } },
  'lifecycle.connection.openCards': { title: 'ui.limit.title.read', why: 'ui.limit.why.openCards',
    figures: { cards: items, size: LIFECYCLE_SNAPSHOT_LIMIT / MB } },
  'lifecycle.connection.scopeLimited': { title: 'ui.limit.title.list', why: 'ui.limit.why.scopeList', figures: { options: DISCOVERY_LIMIT } },
  'lifecycle.connection.listLimited': { title: 'ui.limit.title.list', why: 'ui.limit.why.itemList', figures: { options: DISCOVERY_LIMIT, items } },
  'lifecycle.connection.cut': { title: 'ui.limit.title.selection', why: 'ui.limit.why.selection', figures: { items } },
  'lifecycle.connection.tooManyIds': { title: 'ui.limit.title.selection', why: 'ui.limit.why.selection', figures: { items } },
  'lifecycle.connection.rate': { title: 'ui.limit.title.requests', why: 'ui.limit.why.providerRequests',
    figures: { seconds: RETRY_WAIT_SECONDS, total: RETRY_TOTAL_SECONDS } },
  'lifecycle.connection.wait': { title: 'ui.limit.title.requests', why: 'ui.limit.why.providerRequests',
    figures: { seconds: RETRY_WAIT_SECONDS, total: RETRY_TOTAL_SECONDS } },
  'lifecycle.connection.limit': { title: 'ui.limit.title.connections', why: 'ui.limit.why.connections',
    figures: { connections: CONNECTION_LIMIT, minutes: CONNECTION_MINUTES } },
  'lifecycle.snapshot-too-large': { title: 'ui.limit.title.snapshot', why: 'ui.limit.why.snapshot', figures: { size: LIFECYCLE_SNAPSHOT_LIMIT / MB } },
  'ui.app.chooseFeature': { title: 'ui.limit.title.documents', why: 'ui.limit.why.documents', figures: { files } },
  'ui.app.historyIntro': { title: 'ui.limit.title.history', why: 'ui.limit.why.history', figures: { reports: HISTORY_LIMIT } },
  'ui.source.tooManyDocuments': { title: 'ui.limit.title.documents', why: 'ui.limit.why.documents', figures: { files, limit: files } },
  'ui.source.tooManyFiles': { title: 'ui.limit.title.documents', why: 'ui.limit.why.documents', figures: { files } },
  'ui.source.folderTooManyDocuments': { title: 'ui.limit.title.documents', why: 'ui.limit.why.documents', figures: { files } },
  'ui.source.notMarkdown': { title: 'ui.limit.title.fileSize', why: 'ui.limit.why.fileSize', figures: { size } },
  'ui.source.folderFileTooLarge': { title: 'ui.limit.title.fileSize', why: 'ui.limit.why.fileSize', figures: { size } },
  'ui.source.folderTooManyEntries': { title: 'ui.limit.title.entries', why: 'ui.limit.why.entries', figures: { entries } },
  'ui.source.folderTooLarge': { title: 'ui.limit.title.folderSize', why: 'ui.limit.why.folderSize', figures: { total } },
  'ui.scope.limit': { title: 'ui.limit.title.scope', why: 'ui.limit.why.scope', figures: { files, total } },
  'ui.scope.size': { title: 'ui.limit.title.fileSize', why: 'ui.limit.why.fileSize', figures: { size } },
  'ui.scope.depth': { title: 'ui.limit.title.depth', why: 'ui.limit.why.depth', figures: { depth: FOLDER_DEPTH_LIMIT } },
  'ui.archive.tooLarge': { title: 'ui.limit.title.archive', why: 'ui.limit.why.archive', figures: { size: ARCHIVE_LIMIT / MB } },
  'ui.confirm.error.tooMuchEvidence': { title: 'ui.limit.title.lines', why: 'ui.limit.why.lines', figures: { lines: MAX_CITED_LINES } },
  'ui.confirm.error.noReviewer': { title: 'ui.limit.title.name', why: 'ui.limit.why.name', figures: { characters: MAX_REVIEWER } },
  'ui.limit.refused.workspaceFiles': { title: 'ui.limit.title.entries', why: 'ui.limit.why.workspaceFiles', figures: { entries } },
  'ui.limit.refused.documentSize': { title: 'ui.limit.title.fileSize', why: 'ui.limit.why.fileSize', figures: { size } },
  'ui.limit.refused.analysis': { title: 'ui.limit.title.documents', why: 'ui.limit.why.documents', figures: { files, size } },
  'ui.limit.refused.replacement': { title: 'ui.limit.title.name', why: 'ui.limit.why.replacement', figures: { characters: REPLACEMENT_LIMIT } },
  'ui.limit.refused.requestSize': { title: 'ui.limit.title.request', why: 'ui.limit.why.request', figures: { size: REQUEST_LIMIT / MB } },
  'ui.limit.refused.githubFiles': { title: 'ui.limit.title.documents', why: 'ui.limit.why.repositoryFiles', figures: { files: PUBLIC_REPOSITORY_LIMIT } },
  'ui.limit.refused.githubSize': { title: 'ui.limit.title.fileSize', why: 'ui.limit.why.fileSize', figures: { size } },
  'ui.limit.refused.githubTree': { title: 'ui.limit.title.repository', why: 'ui.limit.why.repositoryTree' },
  'ui.limit.refused.githubRate': { title: 'ui.limit.title.requests', why: 'ui.limit.why.repositoryRequests' },
} as const satisfies Partial<Record<MessageKey, LimitHint>>;

export const limitHint = (key: MessageKey): LimitHint | undefined =>
  Object.hasOwn(LIMIT_HINTS, key) ? LIMIT_HINTS[key as keyof typeof LIMIT_HINTS] : undefined;

/** GitHub lists the Projects of one account, and fewer of them than the other providers list. */
export const PROJECTS_HINT: LimitHint = { title: 'ui.limit.title.list', why: 'ui.limit.why.projects', figures: { projects: DISCOVERY_PROJECT_LIMIT } };

/** The message for `key`, with the bounds it names. Large bounds are grouped as the language writes them. */
export function limitText(language: Language, key: MessageKey, params?: Params): string {
  return t(language, key, { ...bounds(language, limitHint(key)), ...params });
}

export function explain(language: Language, hint: LimitHint): { title: string; why: string } {
  const figures = bounds(language, hint);
  return { title: t(language, hint.title, figures), why: t(language, hint.why, figures) };
}

function bounds(language: Language, hint?: LimitHint): Params {
  return Object.fromEntries(Object.entries(hint?.figures ?? {}).map(([name, value]) => [name, value.toLocaleString(language)]));
}
