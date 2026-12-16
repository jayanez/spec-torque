// Removes HTML comments the way a Markdown renderer hides them: from each `<!--` to the next `-->`, or to the end of the text when the comment
// is never closed (CommonMark ends such a block at the end of the document). Removing a comment can join the text around it into a new `<!--`,
// so the scan repeats until nothing changes; the result never contains `<!--`.
export function stripHtmlComments(text) {
  let current = text;
  for (;;) {
    let out = '';
    let from = 0;
    for (;;) {
      const open = current.indexOf('<!--', from);
      if (open < 0) { out += current.slice(from); break; }
      out += current.slice(from, open);
      const close = current.indexOf('-->', open + 2);
      if (close < 0) break;
      from = close + 3;
    }
    if (out === current) return out;
    current = out;
  }
}
