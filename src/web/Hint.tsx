import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { t } from '../core/i18n.js';
import type { Language } from '../core/types.js';
import { StrokeIcon } from './SourcesPage.js';

const GAP = 10;
const EDGE = 8;

/**
 * Why something is so, beside the text that says it. The fact and its action stay in that text: this only explains.
 * A mouse opens it by resting on it; a click, a tap or the keyboard toggle it. Focus alone does not open it.
 * With a `label`, that text is the trigger instead of an icon, and `name` is what a screen reader says of it.
 * It is a control: place it next to a button, an option or an alert, never inside one.
 */
export function Hint({ language, title, children, label, name }: {
  language: Language; title: string; children: ReactNode; label?: ReactNode; name?: string;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLSpanElement>(null);
  const timer = useRef(0);
  // Opened by resting the mouse on it, so leaving closes it. A click keeps it open.
  const passing = useRef(false);
  const [open, setOpen] = useState(false);
  // The card has a size to measure only once the browser shows it, after `open` has put the text in it.
  const [shown, setShown] = useState(false);
  const [place, setPlace] = useState<{ style: CSSProperties; side: 'above' | 'below' }>();

  useEffect(() => () => window.clearTimeout(timer.current), []);
  useLayoutEffect(() => {
    if (!shown || !trigger.current || !card.current) return;
    const at = trigger.current.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = card.current;
    const { clientWidth, clientHeight } = document.documentElement;
    const middle = at.left + at.width / 2;
    const left = Math.max(EDGE, Math.min(middle - width / 2, clientWidth - width - EDGE));
    const below = at.bottom + GAP + height <= clientHeight - EDGE || at.top < clientHeight - at.bottom;
    const top = below ? at.bottom + GAP : at.top - GAP - height;
    setPlace({ side: below ? 'below' : 'above', style: { left, top: Math.max(EDGE, Math.min(top, clientHeight - height - EDGE)),
      '--arrow': Math.max(14, Math.min(middle - left, width - 14)) + 'px' } as CSSProperties });
    // The card is placed once. Whatever moves its trigger closes it.
    const moved = (event: Event) => {
      if (event.target instanceof Node && card.current?.contains(event.target)) return;
      card.current?.hidePopover();
    };
    window.addEventListener('scroll', moved, true);
    window.addEventListener('resize', moved);
    return () => { window.removeEventListener('scroll', moved, true); window.removeEventListener('resize', moved); };
  }, [shown]);

  function later(task: () => void, wait: number) {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(task, wait);
  }
  const enter = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    later(() => {
      if (card.current?.matches(':popover-open')) return;
      passing.current = true;
      card.current?.showPopover();
    }, 150);
  };
  const leave = (event: PointerEvent) => {
    if (event.pointerType === 'mouse') later(() => { if (passing.current) card.current?.hidePopover(); }, 200);
  };
  return <span className={label === undefined ? 'hint' : 'hint hint-labelled'}>
    <button type="button" ref={trigger} className={label === undefined ? 'hint-trigger' : 'hint-trigger hint-text'}
      aria-label={label === undefined ? t(language, 'ui.hint.about', { title }) : name} aria-expanded={open}
      popoverTarget={id} onPointerEnter={enter} onPointerLeave={leave}
      onClick={event => {
        window.clearTimeout(timer.current);
        // Safari does not focus a button that is clicked, and closing with Escape should leave a person here.
        trigger.current?.focus({ preventScroll: true });
        if (passing.current && open) event.preventDefault();
        passing.current = false;
      }}>{label ?? <StrokeIcon path="M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18m0 8v5m0-8v.5" size={15}/>}</button>
    {/* Its text exists only while it is open, so it is never read as part of the sentence beside it. */}
    <span id={id} ref={card} popover="auto" className="hint-card" data-side={place?.side} style={place?.style}
      onPointerEnter={() => window.clearTimeout(timer.current)} onPointerLeave={leave}
      onBeforeToggle={event => { if (event.newState === 'open') setOpen(true); }}
      onToggle={event => { setShown(event.newState === 'open'); if (event.newState === 'closed') { setOpen(false); setPlace(undefined); passing.current = false; } }}>
      {open && <><strong>{title}</strong><span>{children}</span></>}
    </span>
  </span>;
}
