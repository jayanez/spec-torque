import { useEffect, useState, type ReactNode } from 'react';

/** Minutes and seconds left until `expiresAt`. It ticks on its own, so the surface around it does not re-render each second. */
export function Countdown({ expiresAt, children }: { expiresAt: string; children: (time: string) => ReactNode }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, [expiresAt]);
  const left = Math.max(0, Math.ceil((Date.parse(expiresAt) - now) / 1000));
  return <>{children(Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0'))}</>;
}
