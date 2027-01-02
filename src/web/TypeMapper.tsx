import { useId } from 'react';
import { t } from '../core/i18n.js';
import type { Language } from '../core/types.js';
import { withKind, type ItemKind, type ItemType, type TypeRow } from './selector-model.js';
import type { TypeMapping } from '../core/lifecycle-kinds.js';

const kinds = ['specification', 'requirement', 'decision', 'task'] as const satisfies readonly ItemKind[];
/** What the GitHub reader records of a type that GitHub did not send. It is not a name. */
const NOT_SENT = 'REDACTED';

export const typeName = (language: Language, type: ItemType) =>
  type.name === NOT_SENT ? t(language, 'lifecycle.connection.typeNotSent') : type.name;

/** One row per type, with its count. With `onChange`, each one has a control that gives it a kind, and "Read as" is
 *  said once over them. Without it, they are the types that were not read. `title` is the level of the heading. */
export function TypeMapper({ language, rows, mappings = [], disabled, title: Title, onChange }: {
  language: Language; rows: TypeRow[]; mappings?: TypeMapping[]; disabled?: boolean; title: 'h3' | 'h4'; onChange?: (mappings: TypeMapping[]) => void;
}) {
  const id = useId();
  if (!rows.length) return null;
  // Without a type there is nothing to map: the row only says that the provider sent none.
  const unsent = t(language, 'lifecycle.notRead.typeNotSent');
  const names = rows.map(row => row.type ? typeName(language, row.type) : unsent.charAt(0).toUpperCase() + unsent.slice(1));
  // Two types of one name are told apart by a number, as two fields of one name are.
  const apart = names.map((name, index) => names.filter(other => other === name).length > 1
    ? name + ' ' + names.slice(0, index + 1).filter(other => other === name).length : name);
  return <>
    <div className="types-head"><Title className="types-title">{t(language, onChange ? 'lifecycle.connection.otherTypes' : 'lifecycle.connection.typesNotRead')}</Title>
      {onChange && rows.some(row => row.type) && <span>{t(language, 'lifecycle.connection.readAs')}</span>}</div>
    <ul className="type-list">{rows.map(({ type, count, kind: chosen }, index) => {
      return <li key={type?.id ?? type?.name ?? ''}>
        <span id={id + index}>{apart[index] + (count === undefined ? '' : ' · ' + count)}</span>
        {onChange && type && <select aria-label={t(language, 'lifecycle.connection.readTypeAs', { type: apart[index] })} value={chosen ?? ''} disabled={disabled}
          onChange={event => onChange(withKind(mappings, type, event.target.value as ItemKind || undefined))}>
          <option value="">{t(language, 'lifecycle.connection.notReadOption')}</option>
          {kinds.map(kind => <option key={kind} value={kind}>{t(language, `lifecycle.connection.kind.${kind}`)}</option>)}
        </select>}
      </li>;
    })}</ul>
  </>;
}
