for (const workspace of document.querySelectorAll<HTMLElement>('[data-demo]')) {
  const tabList = workspace.querySelector<HTMLElement>('[role="tablist"]');
  if (!tabList) continue;

  const tabs = Array.from(tabList.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  const panels = tabs.map(tab => document.getElementById(tab.getAttribute('aria-controls') ?? ''));
  if (tabs.length === 0 || !panels.every((panel): panel is HTMLElement => panel !== null)) continue;

  const select = (index: number) => {
    tabs.forEach((tab, position) => {
      const active = position === index;
      tab.tabIndex = active ? 0 : -1;
      tab.setAttribute('aria-selected', String(active));
      panels[position].hidden = !active;
    });
  };

  panels.forEach((panel, index) => {
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', tabs[index].id);
    panel.tabIndex = 0;
  });
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => {
      select(index);
      tab.focus();
    });
    tab.addEventListener('keydown', (event) => {
      let next: number;
      // A vertical tab list also moves with the up and down arrows.
      const vertical = tabList.getAttribute('aria-orientation') === 'vertical';
      switch (event.key) {
        case 'ArrowLeft': next = (index - 1 + tabs.length) % tabs.length; break;
        case 'ArrowRight': next = (index + 1) % tabs.length; break;
        case 'ArrowUp': if (!vertical) return; next = (index - 1 + tabs.length) % tabs.length; break;
        case 'ArrowDown': if (!vertical) return; next = (index + 1) % tabs.length; break;
        case 'Home': next = 0; break;
        case 'End': next = tabs.length - 1; break;
        default: return;
      }
      event.preventDefault();
      select(next);
      tabs[next].focus();
    });
  });
  select(0);
  tabList.hidden = false;
}

for (const terminal of document.querySelectorAll<HTMLElement>('[data-copy-command]')) {
  const button = terminal.querySelector<HTMLButtonElement>('button');
  const code = terminal.querySelector<HTMLElement>('code');
  const status = terminal.querySelector<HTMLElement>('[role="status"]');
  if (!button || !code || !status) continue;

  button.hidden = false;
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(code.textContent ?? '');
      status.textContent = button.dataset.copy ?? '';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(code);
      const selection = document.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      status.textContent = button.dataset.copyError ?? '';
    }
  });
}

// "Back to where you were": when the visitor came from another page of this site, return to it (and its scroll
// position) instead of opening the link's own address. Nothing is stored. `data-back` is the site's base path;
// `data-back-exclude` lists paths that do not count as a place to return to (this page in either language and its
// earlier address, which only redirects here).
type NavigationEntries = { currentEntry?: { index: number } | null };
for (const link of document.querySelectorAll<HTMLAnchorElement>('a[data-back]')) {
  let previous: URL | undefined;
  try { previous = document.referrer ? new URL(document.referrer) : undefined; } catch { previous = undefined; }
  let excluded: string[] = [];
  try { excluded = JSON.parse(link.dataset.backExclude ?? '[]') as string[]; } catch { excluded = []; }
  if (!previous || previous.origin !== location.origin || !previous.pathname.startsWith(link.dataset.back ?? '/') ||
    excluded.includes(previous.pathname) || history.length < 2) continue;

  // Jumps inside this page (the section index) add history entries; step back over all of them. With the Navigation
  // API the count is exact; without it, any jump makes the count uncertain and the link keeps its own address.
  const navigation = (window as Window & { navigation?: NavigationEntries }).navigation;
  const start = navigation?.currentEntry?.index;
  let jumped = false;
  window.addEventListener('hashchange', () => { jumped = true; });
  link.addEventListener('click', (event) => {
    const now = navigation?.currentEntry?.index;
    let steps: number | undefined;
    if (typeof start === 'number' && typeof now === 'number' && now >= start) steps = now - start + 1;
    else if (!jumped) steps = 1;
    if (steps === undefined) return;
    event.preventDefault();
    history.go(-steps);
  });
}
