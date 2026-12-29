const SUBMIT = '⏎ Review change';

/**
 * The text in the focused replacement field of the SpecTorque pane, without its wrapping: '' when the field is empty,
 * undefined when it is not focused. The label ends with the line number and a colon; wrapped text is indented past it.
 */
export function fieldText(pane) {
  const lines = pane.split('\n');
  const first = lines.findIndex(line => line.includes(SUBMIT));
  const label = first < 0 ? undefined : /^.*?\d+:/u.exec(lines[first])?.[0];
  if (!label) return undefined;
  const content = [lines[first].slice(label.length).replace(SUBMIT, '')];
  for (const line of lines.slice(first + 1)) {
    if (!line.trim() || line.slice(0, label.length).trim()) break;
    content.push(line.slice(label.length));
  }
  return content.map(line => line.trim()).join(' ').trim();
}
