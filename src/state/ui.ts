import { createStore } from 'zustand/vanilla';
import { useStore } from 'zustand';
import { loadJSON, saveJSON } from './persist';

export type Mode = 'clock' | 'stopwatch' | 'timer' | 'pomodoro';
export const MODES: Mode[] = ['clock', 'stopwatch', 'timer', 'pomodoro'];
export const MODE_LABELS: Record<Mode, string> = {
  clock: 'Clock',
  stopwatch: 'Stopwatch',
  timer: 'Timer',
  pomodoro: 'Pomodoro',
};

export type Panel = null | 'settings' | 'stats' | 'shortcuts';

export interface UiStore {
  mode: Mode;
  panel: Panel;
  focusMode: boolean;
  ambient: boolean;
  mini: boolean;
  fullscreen: boolean;
  /** Transient message shown at the bottom of the screen. */
  toast: { id: number; text: string } | null;
  /** Message shown when a session completes. */
  completion: { id: number; title: string; body: string } | null;
}

const savedMode = loadJSON<Mode>('mode', 'clock');

export const uiStore = createStore<UiStore>(() => ({
  mode: MODES.includes(savedMode) ? savedMode : 'clock',
  panel: null,
  focusMode: false,
  ambient: false,
  mini: false,
  fullscreen: false,
  toast: null,
  completion: null,
}));

uiStore.subscribe((s, prev) => {
  if (s.mode !== prev.mode) saveJSON('mode', s.mode);
});

export const useUi = <T,>(sel: (s: UiStore) => T) => useStore(uiStore, sel);

let toastSeq = 0;
let toastTimer: ReturnType<typeof setTimeout> | null = null;
export function showToast(text: string, ms = 2200) {
  const id = ++toastSeq;
  uiStore.setState({ toast: { id, text } });
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    if (uiStore.getState().toast?.id === id) uiStore.setState({ toast: null });
  }, ms);
}

let completionTimer: ReturnType<typeof setTimeout> | null = null;
export function showCompletion(title: string, body: string) {
  const id = ++toastSeq;
  uiStore.setState({ completion: { id, title, body } });
  if (completionTimer) clearTimeout(completionTimer);
  completionTimer = setTimeout(() => {
    if (uiStore.getState().completion?.id === id) uiStore.setState({ completion: null });
  }, 9000);
}

export const dismissCompletion = () => uiStore.setState({ completion: null });

export function setMode(mode: Mode) {
  uiStore.setState({ mode });
}

export function cycleMode(dir = 1) {
  const i = MODES.indexOf(uiStore.getState().mode);
  setMode(MODES[(i + dir + MODES.length) % MODES.length]);
}

export function setPanel(panel: Panel) {
  uiStore.setState({ panel });
}

export function togglePanel(panel: Exclude<Panel, null>) {
  uiStore.setState({ panel: uiStore.getState().panel === panel ? null : panel });
}
