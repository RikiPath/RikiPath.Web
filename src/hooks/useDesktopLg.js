import { useEffect, useState } from 'react';

/** Matches Tailwind `lg` — desktop-only feature gate (1024px+). */
export const DESKTOP_LG_QUERY = '(min-width: 1024px)';

export function useDesktopLg() {
  const [isDesktop, setIsDesktop] = useState(() => (
    typeof window !== 'undefined' && Boolean(window.matchMedia?.(DESKTOP_LG_QUERY).matches)
  ));

  useEffect(() => {
    const mq = window.matchMedia?.(DESKTOP_LG_QUERY);
    if (!mq) return undefined;
    const onChange = () => setIsDesktop(Boolean(mq.matches));
    onChange();
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  return isDesktop;
}
