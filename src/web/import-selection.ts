import { FILE_LIST_LIMIT } from '../core/limits.js';
import { byCodePoint, excludedPath, isFrameworkTemplate, isReadablePath, isSpecCandidate, READ_LIMIT, SIZE_LIMIT } from '../core/artifacts.js';
import { PLANNING_SCOPE_LIMIT } from '../core/planning.js';
import { isPlanningExtraPath } from '../core/planning-native.js';
import { InterfaceError } from './errors.js';

interface SelectedFile { file: File; path: string; document: boolean }
interface Selection { name: string; selected: SelectedFile[] }

export function selectMarkdownFiles(files: ArrayLike<File>): Selection {
  if (files.length > READ_LIMIT) throw new InterfaceError('ui.source.tooManyFiles');
  const selected: SelectedFile[] = [];
  const paths = new Set<string>();
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    if (file.size > SIZE_LIMIT || !file.name.endsWith('.md')) throw new InterfaceError('ui.source.notMarkdown');
    // A directly chosen file is explicit input, even when named like a framework command (#153).
    const path = file.webkitRelativePath || file.name;
    if (file.webkitRelativePath && isFrameworkTemplate(path)) continue;
    if (paths.has(path)) throw new InterfaceError('ui.source.duplicateNames');
    paths.add(path);
    selected.push({ file, path, document: true });
  }
  if (!selected.length) throw new InterfaceError('ui.source.onlyTemplates');
  return { name: files[0].name, selected };
}

export function selectProjectFolder(files: ArrayLike<File>): Selection {
  // The picker already enumerated the folder. Bound the work done on its FileList, including ignored entries.
  if (files.length > FILE_LIST_LIMIT) throw new InterfaceError('ui.source.folderTooManyEntries');
  const name = files[0]?.webkitRelativePath.split('/')[0] ?? '';
  if (!name) throw new InterfaceError('ui.source.noFolderDocuments');
  const prefix = name + '/';
  const selected: SelectedFile[] = [];
  const paths = new Set<string>();
  let bytes = 0;
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    if (!file.webkitRelativePath.startsWith(prefix)) continue;
    const path = file.webkitRelativePath.slice(prefix.length);
    if (path.includes('\\') || path.split('/').some(part => !part || part === '.' || part === '..') || excludedPath(path)) continue;
    const document = isSpecCandidate(path, true);
    // The same rule as the disk index: a planning file outside framework scaffolding.
    if (!document && !(isReadablePath(path) && isPlanningExtraPath(path))) continue;
    if (selected.length >= READ_LIMIT) throw new InterfaceError('ui.source.folderTooManyDocuments');
    if (paths.has(path)) throw new InterfaceError('ui.source.duplicateNames');
    if (file.size > SIZE_LIMIT) throw new InterfaceError('ui.source.folderFileTooLarge');
    bytes += file.size;
    if (bytes > PLANNING_SCOPE_LIMIT) throw new InterfaceError('ui.source.folderTooLarge');
    paths.add(path);
    selected.push({ file, path, document });
  }
  if (!selected.length) throw new InterfaceError('ui.source.noFolderDocuments');
  return { name, selected: selected.sort((a, b) => byCodePoint(a.path, b.path)) };
}
