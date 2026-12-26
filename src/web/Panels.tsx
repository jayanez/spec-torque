import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { t } from '../core/i18n.js';
import type { Language } from '../core/types.js';

export type Side = 'left' | 'right';
interface PanelState { width?: number; collapsed: boolean }
type Layout = Record<Side, PanelState>;
const KEY = 'spectorque.layout';
export const LIMITS: Record<Side, { min: number; max: number; initial: number }> = {
  left: { min: 180, max: 480, initial: 300 },
  right: { min: 260, max: 640, initial: 340 },
};
const COLLAPSED = 52;
const STEP = 16;
// The same share of the window that the CSS grid allows. Together the two panels take at most
// about half of a wide window (24vw + 28vw), leaving the analysis column its minimum width; below 1250 px the
// Document text panel moves under the analysis and the left panel may take 30vw.
const share = (side: Side) => side === 'right' ? .28 : innerWidth <= 1250 ? .30 : .24;
export const maxWidth = (side: Side) => Math.max(LIMITS[side].min, Math.min(LIMITS[side].max, Math.floor(innerWidth * share(side))));
const clamp = (side: Side, width: number) => Math.round(Math.min(maxWidth(side), Math.max(LIMITS[side].min, width)));
// A saved preference keeps its value on a smaller window; the drawn width is capped there.
const keep = (side: Side, width: number) => Math.round(Math.min(LIMITS[side].max, Math.max(LIMITS[side].min, width)));

function stored(): Layout {
  const fallback: Layout = { left: { collapsed: false }, right: { collapsed: false } };
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Layout> | null;
    const read = (side: Side): PanelState => {
      const panel = value?.[side];
      return { collapsed: panel?.collapsed === true, ...(typeof panel?.width === 'number' ? { width: keep(side, panel.width) } : {}) };
    };
    return value ? { left: read('left'), right: read('right') } : fallback;
  } catch { return fallback; }
}

/** Side-panel widths and collapsed state, remembered in localStorage. */
export function usePanelLayout() {
  const [layout, setLayout] = useState<Layout>(stored);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(layout)); } catch { /* storage may be unavailable */ } }, [layout]);
  const update = (side: Side, change: Partial<PanelState>) => setLayout(current => ({ ...current, [side]: { ...current[side], ...change } }));
  // CSS variables, so the responsive layouts keep their own defaults until a panel is resized or collapsed.
  const column = (side: Side) => layout[side].collapsed ? COLLAPSED : layout[side].width;
  const style: Record<string, string> = {};
  for (const side of ['left', 'right'] as const) { const width = column(side); if (width) style['--' + side] = width + 'px'; }
  return {
    style: style as CSSProperties, layout,
    toggle: (side: Side) => update(side, { collapsed: !layout[side].collapsed }),
    resize: (side: Side, width: number) => update(side, { width: clamp(side, width), collapsed: false }),
  };
}
export type PanelLayout = ReturnType<typeof usePanelLayout>;

const names = (side: Side, language: Language) => t(language, side === 'left' ? 'ui.common.artifacts' : 'ui.common.sourceText');

/** Collapses or expands one side panel. */
export function PanelToggle({ side, panels, language, controls }: { side: Side; panels: PanelLayout; language: Language; controls: string }) {
  const collapsed = panels.layout[side].collapsed;
  const label = t(language, collapsed ? 'ui.panels.expand' : 'ui.panels.collapse', { name: names(side, language) });
  // The arrow points the way the panel will move.
  const arrow = (side === 'left') === collapsed ? '›' : '‹';
  return <button type="button" className="panel-toggle" aria-expanded={!collapsed} aria-controls={controls} aria-label={label} title={label} onClick={() => panels.toggle(side)}>{arrow}</button>;
}

/** A keyboard- and pointer-operable separator on a panel's inner edge. */
export function PanelResizer({ side, panels, language, panel }: { side: Side; panels: PanelLayout; language: Language; panel: () => HTMLElement | null }) {
  const drag = useRef<{ x: number; width: number; frame?: number; next?: number } | undefined>(undefined);
  // The drawn width, measured after layout: during render the panel may still have its previous size.
  const [measured, setMeasured] = useState<number>();
  useLayoutEffect(() => {
    const width = panel()?.getBoundingClientRect().width;
    if (width && Math.round(width) !== measured) setMeasured(Math.round(width));
  });
  if (panels.layout[side].collapsed) return null;
  const current = () => panels.layout[side].width ?? measured ?? LIMITS[side].initial;
  // Widening moves away from the panel's own side: right for the left panel, left for the right one.
  const sign = side === 'left' ? 1 : -1;
  function key(event: KeyboardEvent<HTMLDivElement>) {
    const width = current();
    const next = event.key === 'ArrowRight' ? width + sign * STEP : event.key === 'ArrowLeft' ? width - sign * STEP
      : event.key === 'Home' ? LIMITS[side].min : event.key === 'End' ? maxWidth(side) : undefined;
    if (next === undefined) return;
    event.preventDefault();
    panels.resize(side, next);
  }
  function down(event: PointerEvent<HTMLDivElement>) {
    drag.current = { x: event.clientX, width: current() };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  // One layout update per animation frame, not one per pointer event.
  function move(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current) return;
    current.next = current.width + sign * (event.clientX - current.x);
    current.frame ??= requestAnimationFrame(() => { current.frame = undefined; if (current.next !== undefined) panels.resize(side, current.next); });
  }
  return <div role="separator" tabIndex={0} aria-orientation="vertical" className={'panel-resizer ' + side}
    aria-label={t(language, 'ui.panels.resize', { name: names(side, language) })}
    aria-valuemin={LIMITS[side].min} aria-valuemax={maxWidth(side)} aria-valuenow={Math.min(maxWidth(side), Math.round(current()))}
    onKeyDown={key} onPointerDown={down} onPointerMove={move} onPointerUp={() => { drag.current = undefined; }} onPointerCancel={() => { drag.current = undefined; }}/>;
}
