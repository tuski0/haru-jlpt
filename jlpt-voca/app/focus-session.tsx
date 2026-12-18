import { useEffect, type ReactNode } from 'react';

export default function FocusSession({ onFocus, children, onPause, busy }: {
  onFocus: (open: boolean) => void; children: ReactNode; onPause: () => void; busy: boolean;
}) {
  useEffect(() => {
    onFocus(true); window.scrollTo(0, 0);
    return () => onFocus(false);
  }, [onFocus]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (!busy && e.key === 'Escape' && !e.isComposing) onPause(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [busy, onPause]);
  return children;
}
