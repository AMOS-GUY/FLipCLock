import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useStore } from 'zustand';
import { tickStore, type TickState } from '../state/ticker';
import type { TextSource } from '../state/sources';

/** Subscribe to a value derived from the ticker; re-renders only when the result changes. */
export function useTick<T>(selector: (t: TickState) => T): T {
  return useStore(tickStore, selector);
}

export function useSource(source: TextSource): string {
  return useSyncExternalStore(source.subscribe, source.get, source.get);
}

/**
 * Write a 0–1 progress value straight into an element's transform on every
 * tick without re-rendering React.
 */
export function useProgressRef<E extends HTMLElement>(compute: (t: TickState) => number) {
  const ref = useRef<E>(null);
  const fn = useRef(compute);
  fn.current = compute;
  useEffect(() => {
    const apply = (t: TickState) => {
      if (ref.current) ref.current.style.transform = `scaleX(${Math.min(1, Math.max(0, fn.current(t)))})`;
    };
    apply(tickStore.getState());
    return tickStore.subscribe(apply);
  }, []);
  return ref;
}

/** True after `ms` without pointer/keyboard activity. */
export function useIdle(ms: number, enabled = true): boolean {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    if (!enabled) {
      setIdle(false);
      return;
    }
    let t: ReturnType<typeof setTimeout>;
    const wake = () => {
      setIdle(false);
      clearTimeout(t);
      t = setTimeout(() => setIdle(true), ms);
    };
    wake();
    const events = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
    events.forEach((e) => window.addEventListener(e, wake, { passive: true }));
    return () => {
      clearTimeout(t);
      events.forEach((e) => window.removeEventListener(e, wake));
    };
  }, [ms, enabled]);
  return idle;
}
