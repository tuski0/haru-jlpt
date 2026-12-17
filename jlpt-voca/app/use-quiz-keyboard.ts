import { useLayoutEffect, useState, type RefObject } from 'react';

const smallViewport = '(max-width: 680px)';
type KeyboardViewport = { height: number; gap: number };

/** Apply visual-viewport compensation only while the native answer field is focused. */
export function useQuizKeyboard(enabled: boolean, field: RefObject<HTMLInputElement | null>) {
  const [viewport, setViewport] = useState<KeyboardViewport>();
  useLayoutEffect(() => {
    const input = field.current;
    if (!enabled || !input) {
      setViewport(undefined);
      return;
    }

    let listeningTo: VisualViewport | null | undefined;
    let fullHeight = window.innerHeight;
    let frame = 0;
    function update() {
      if (document.activeElement !== input) {
        fullHeight = window.innerHeight;
        setViewport(undefined);
        return;
      }
      const visual = window.visualViewport;
      if (!visual || !window.matchMedia(smallViewport).matches || visual.scale > 1.08) {
        setViewport(undefined);
        return;
      }
      if (visual !== listeningTo) watchVisual(visual);
      const coverage = Math.max(fullHeight, window.innerHeight) - visual.height;
      if (coverage < 95) {
        setViewport(undefined);
        return;
      }
      // The visual viewport can scroll inside the layout viewport while editing.
      const next = { height: Math.round(visual.height), gap: Math.max(0, Math.round(window.innerHeight - visual.height - visual.offsetTop)) };
      setViewport(previous => previous?.height === next.height && previous.gap === next.gap ? previous : next);
    }
    function watchVisual(next?: VisualViewport | null) {
      listeningTo?.removeEventListener('resize', update);
      listeningTo?.removeEventListener('scroll', update);
      listeningTo = next;
      next?.addEventListener('resize', update);
      next?.addEventListener('scroll', update);
    }
    function focus() {
      fullHeight = Math.max(fullHeight, window.innerHeight);
      update();
      frame = window.requestAnimationFrame(update);
    }
    function blur() {
      if (frame) window.cancelAnimationFrame(frame);
      setViewport(undefined);
    }

    input.addEventListener('focus', focus);
    input.addEventListener('blur', blur);
    window.addEventListener('resize', update);
    watchVisual(window.visualViewport);
    if (document.activeElement === input) focus();
    return () => {
      input.removeEventListener('focus', focus);
      input.removeEventListener('blur', blur);
      window.removeEventListener('resize', update);
      if (frame) window.cancelAnimationFrame(frame);
      watchVisual();
    };
  }, [enabled, field]);

  return enabled ? viewport : undefined;
}
