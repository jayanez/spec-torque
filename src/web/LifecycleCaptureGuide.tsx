import { useId, useState } from 'react';
import type { Language } from '../core/types.js';
import { LIFECYCLE_ITEM_LIMIT } from '../core/limits.js';
import { limitText } from './limit-hints.js';
import { LimitHint } from './LimitHint.js';

const providers = {
  'azure-devops': {
    name: 'Azure Boards',
    credentials: 'SPECTORQUE_AZURE_ACCESS_TOKEN / AZURE_DEVOPS_PAT',
    keys: ['tenant', 'project', 'area', 'ids'],
    en: ['Organization', 'Project', 'Area Path', 'Work item IDs (comma-separated)'],
    es: ['Organización', 'Proyecto', 'Ruta de área', 'IDs de elementos (separados por comas)'],
  },
  'jira-cloud': {
    name: 'Jira Cloud',
    credentials: 'SPECTORQUE_JIRA_EMAIL + SPECTORQUE_JIRA_API_TOKEN',
    keys: ['tenant', 'project', 'criteria-field', 'ids'],
    en: ['Site subdomain', 'Project', 'Criteria field ID', 'Issue keys (comma-separated)'],
    es: ['Subdominio del sitio', 'Proyecto', 'ID del campo de criterios', 'Claves de incidencias (separadas por comas)'],
  },
  'github-projects': {
    name: 'GitHub Projects',
    credentials: 'SPECTORQUE_GITHUB_TOKEN',
    keys: ['tenant', 'project'],
    en: ['GitHub user', 'Personal Project number'],
    es: ['Usuario de GitHub', 'Número de Project personal'],
  },
} as const;

type Provider = keyof typeof providers;
const copy = {
  en: {
    heading: 'Prepare a provider capture', provider: 'Provider', command: 'Terminal command',
    intro: 'Set the credential variables in your terminal. Run the command in Bash or Zsh, then open the resulting JSON below. Pick a fresh output filename if one already exists.',
    prepare: 'Prepare command', invalid: 'Check the provider scope and IDs. Enter identifiers as shown in the provider.',
  },
  es: {
    heading: 'Preparar una captura del proveedor', provider: 'Proveedor', command: 'Comando de terminal',
    intro: 'Configura las variables de credenciales en tu terminal. Ejecuta el comando en Bash o Zsh y abre abajo el JSON resultante. Si el archivo ya existe, elige otro nombre.',
    prepare: 'Preparar comando', invalid: 'Comprueba el ámbito y los IDs. Introduce los identificadores tal como aparecen en el proveedor.',
  },
};

function shellArgument(value: string) {
  return "'" + value.replaceAll("'", "'\\''") + "'";
}

function validScope(provider: Provider, values: Record<string, string>) {
  const { tenant, project, ids, area, 'criteria-field': criteria } = values;
  if (!tenant || !project || Object.values(values).some(value => !value || /[\p{Cc}\p{Cf}]/u.test(value))) return false;
  if (provider === 'github-projects') {
    return /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i.test(tenant) &&
      /^[1-9][0-9]{0,9}$/.test(project) && Number(project) <= 2147483647;
  }
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(tenant) ||
    project.length > 100 || project === '.' || project === '..' || /[\\/%]/.test(project) || !ids) return false;
  const selection = ids.split(',');
  if (new Set(selection).size !== selection.length) return false;
  if (provider === 'azure-devops') return Boolean(area) && selection.every(id =>
    /^[1-9][0-9]{0,9}$/.test(id) && Number(id) <= 2147483647);
  return /^customfield_[1-9][0-9]{0,14}$/.test(criteria ?? '') &&
    selection.every(id => /^(?:[A-Z][A-Z0-9_]{0,63}-)?[1-9][0-9]{0,14}$/.test(id));
}

export function LifecycleCaptureGuide({ language }: { language: Language }) {
  const providerId = useId();
  const [provider, setProvider] = useState<Provider>('azure-devops');
  const [command, setCommand] = useState('');
  const [invalid, setInvalid] = useState<'scope' | 'ids'>();
  const channel = providers[provider];
  const labels = copy[language];
  function reset() { setCommand(''); setInvalid(undefined); }

  return <details className="lifecycle-capture-guide">
    <summary>{labels.heading}</summary>
    <label htmlFor={providerId}>{labels.provider}</label>{' '}<select id={providerId} value={provider} onChange={event => {
      setProvider(event.target.value as Provider);
      reset();
    }}>{Object.entries(providers).map(([id, entry]) => <option key={id} value={id}>{entry.name}</option>)}</select>
    <p>{labels.intro} <code>{channel.credentials}</code></p>
    <form key={provider} onChange={reset} onSubmit={event => {
      event.preventDefault();
      const values = Object.fromEntries([...new FormData(event.currentTarget)].map(([key, value]) => [
        key, String(value).trim(),
      ]));
      if (values.ids) values.ids = values.ids.split(',').map(id => id.trim()).join(',');
      if (values.ids && values.ids.split(',').length > LIFECYCLE_ITEM_LIMIT) { setInvalid('ids'); setCommand(''); return; }
      if (!validScope(provider, values)) { setInvalid('scope'); setCommand(''); return; }
      const args = channel.keys.map(key => '--' + key + '=' + shellArgument(values[key]));
      setCommand(['(set -C; spectorque lifecycle-read', provider, ...args, '--language', language,
        '> ' + provider + '-capture.json)'].join(' '));
      setInvalid(undefined);
    }}>
      <div className="lifecycle-snapshot-actions">
        {channel.keys.map((key, index) => <label key={key}>{channel[language][index]} <input name={key}
          required maxLength={key === 'ids' ? 40000 : key === 'area' ? 500 : 100} autoComplete="off" /></label>)}
        <button type="submit">{labels.prepare}</button>
      </div>
    </form>
    {invalid && <div className="with-hint"><p role="alert">{invalid === 'ids' ? limitText(language, 'lifecycle.connection.tooManyIds') : labels.invalid}</p>
      {invalid === 'ids' && <LimitHint language={language} message="lifecycle.connection.tooManyIds"/>}</div>}
    {command && <label>{labels.command} <textarea rows={3} readOnly value={command}
      onFocus={event => event.currentTarget.select()} /></label>}
  </details>;
}
