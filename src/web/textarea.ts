// The rendered height of a textarea's text before `offset`, measured in a hidden copy with the same box and wrapping.
export function textHeight(node: HTMLTextAreaElement, offset: number): number {
  const style = getComputedStyle(node); const mirror = document.createElement('div');
  Object.assign(mirror.style, {
    position: 'absolute', visibility: 'hidden', boxSizing: 'border-box', width: node.clientWidth + 'px', border: '0',
    padding: style.padding, font: style.font, lineHeight: style.lineHeight, letterSpacing: style.letterSpacing,
    tabSize: style.tabSize, whiteSpace: 'pre-wrap', overflowWrap: 'break-word',
  });
  mirror.textContent = node.value.slice(0, offset);
  document.body.append(mirror);
  try { return mirror.offsetHeight - parseFloat(style.paddingBottom); } finally { mirror.remove(); }
}
