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
  const named = rows.filter((row): row is TypeRow & { type: ItemType } => row.type !== undefined);
  if (!named.length) return null;
  return <>
    <div className="types-head"><Title className="types-title">{t(language, onChange ? 'lifecycle.connection.otherTypes' : 'lifecycle.connection.typesNotRead')}</Title>
      {onChange && <span>{t(language, 'lifecycle.connection.readAs')}</span>}</div>
    <ul className="type-list">{named.map((row, index) => {
      const name = typeName(language, row.type);
      return <li key={row.type.id ?? row.type.name}>
        <span id={id + index}>{name + (row.count === undefined ? '' : ' · ' + row.count)}</span>
        {onChange && <select aria-label={t(language, 'lifecycle.connection.readTypeAs', { type: name })} value={row.kind ?? ''} disabled={disabled}
          onChange={event => onChange(withKind(mappings, row.type, event.target.value as ItemKind || undefined))}>
          <option value="">{t(language, 'lifecycle.connection.notReadOption')}</option>
          {kinds.map(kind => <option key={kind} value={kind}>{t(language, `lifecycle.connection.kind.${kind}`)}</option>)}
        </select>}
      </li>;
    })}</ul>
  </>;
}
