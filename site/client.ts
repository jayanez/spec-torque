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
