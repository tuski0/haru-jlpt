import { useEffect, useRef } from 'react';

// Correct answers need no acknowledgement. Stop the timer while hidden, or
// when the learner opens an explanation; incorrect/skipped answers never time out.
export function useCorrectAdvance(token: unknown, enabled: boolean, next: () => void) {
  const latest = useRef(next);
  useEffect(() => { latest.current = next; }, [next]);
  useEffect(() => {
    if (!token || !enabled) return;
    let timer: number | undefined;
    function cancel() { clearTimeout(timer); }
    function schedule() {
      cancel();
      if (!document.hidden) timer = window.setTimeout(() => latest.current(), 1500);
    }
    function inspect(event: Event) {
      if (event.target instanceof Element && event.target.closest('.kanji-detail-toggle,.kanji-detail-panel,.word-issue-link')) cancel();
    }
    schedule();
    document.addEventListener('visibilitychange', schedule);
    document.addEventListener('focusin', inspect);
    document.addEventListener('click', inspect);
    document.addEventListener('pointerdown', inspect);
    return () => {
      cancel();
      document.removeEventListener('visibilitychange', schedule);
      document.removeEventListener('focusin', inspect);
      document.removeEventListener('click', inspect);
      document.removeEventListener('pointerdown', inspect);
    };
  }, [token, enabled]);
}
