import { createStore } from 'zustand/vanilla';
import { useStore } from 'zustand';
import { MINUTE } from '../core/duration';
import type { DailyGoal } from '../core/stats';
import { loadJSON, mergeDefaults, saveJSON } from './persist';

export type ThemeId = 'midnight' | 'obsidian' | 'warm' | 'amber' | 'paper' | 'ocean' | 'forest' | 'custom';
export type FontId = 'inter' | 'oswald' | 'mono' | 'serif';
export type CardLayout = 'split' | 'paired';
export type MotionPref = 'system' | 'reduce' | 'full';
export type Intensity = 'subtle' | 'natural' | 'dramatic';
export type BackgroundKind = 'theme' | 'solid' | 'gradient' | 'scene' | 'image';
export type SoundId = 'chime' | 'bowl' | 'marimba' | 'bells';

export type ActionId =
  | 'toggleRun'
  | 'reset'
  | 'lap'
  | 'fullscreen'
  | 'mini'
  | 'nextMode'
  | 'toggleSeconds'
  | 'focusMode'
  | 'ambient'
  | 'pin'
  | 'settings'
  | 'stats'
  | 'help'
  | 'modeClock'
  | 'modeStopwatch'
  | 'modeTimer'
  | 'modePomodoro';

export interface Settings {
  clock: {
    hour12: boolean;
    showSeconds: boolean;
    showPeriod: boolean;
    showDate: boolean;
    showWeekday: boolean;
    showTimeZone: boolean;
    /** 'system' or an IANA zone name. */
    timeZone: string;
    leadingZero: boolean;
    /** 0.5 – 1, fraction of the available space the digits may use. */
    digitScale: number;
  };
  animation: {
    enabled: boolean;
    /** Speed multiplier, 0.6 – 1.6. */
    speed: number;
    motion: MotionPref;
    intensity: Intensity;
    flipSound: boolean;
  };
  appearance: {
    theme: ThemeId;
    custom: { bg: string; card: string; digit: string; accent: string };
    /** Empty string = use the theme's accent. */
    accent: string;
    font: FontId;
    layout: CardLayout;
    autoHideControls: boolean;
    background: {
      kind: BackgroundKind;
      solid: string;
      gradient: string;
      scene: string;
      blur: number;
      dim: number;
    };
    ambientShowDate: boolean;
  };
  focus: {
    focusMin: number;
    shortMin: number;
    longMin: number;
    longEvery: number;
    autoStartBreaks: boolean;
    autoStartFocus: boolean;
    names: { focus: string; short: string; long: string };
    goal: DailyGoal;
    enterFocusModeOnStart: boolean;
    stopwatchCentis: boolean;
  };
  notifications: {
    desktop: boolean;
    sound: boolean;
    soundId: SoundId;
    volume: number;
    warning: boolean;
    warningSeconds: number;
  };
  desktop: {
    alwaysOnTop: boolean;
    miniAlwaysOnTop: boolean;
    miniShowSeconds: boolean;
    launchAtLogin: boolean;
    closeToTray: boolean;
  };
  shortcuts: Record<ActionId, string>;
}

export const defaultShortcuts: Record<ActionId, string> = {
  toggleRun: 'Space',
  reset: 'r',
  lap: 'l',
  fullscreen: 'f',
  mini: 'm',
  nextMode: 't',
  toggleSeconds: 's',
  focusMode: 'z',
  ambient: 'a',
  pin: 'p',
  settings: ',',
  stats: 'h',
  help: '?',
  modeClock: '1',
  modeStopwatch: '2',
  modeTimer: '3',
  modePomodoro: '4',
};

export const defaultSettings: Settings = {
  clock: {
    hour12: false,
    showSeconds: true,
    showPeriod: true,
    showDate: true,
    showWeekday: true,
    showTimeZone: false,
    timeZone: 'system',
    leadingZero: true,
    digitScale: 0.86,
  },
  animation: { enabled: true, speed: 1, motion: 'system', intensity: 'natural', flipSound: false },
  appearance: {
    theme: 'midnight',
    custom: { bg: '#101114', card: '#202227', digit: '#f1efe9', accent: '#d9a066' },
    accent: '',
    font: 'inter',
    layout: 'split',
    autoHideControls: true,
    background: { kind: 'theme', solid: '#0c0d10', gradient: 'nocturne', scene: 'glow', blur: 12, dim: 0.45 },
    ambientShowDate: true,
  },
  focus: {
    focusMin: 25,
    shortMin: 5,
    longMin: 15,
    longEvery: 4,
    autoStartBreaks: false,
    autoStartFocus: false,
    names: { focus: 'Focus', short: 'Short break', long: 'Long break' },
    goal: { type: 'minutes', value: 120 },
    enterFocusModeOnStart: false,
    stopwatchCentis: true,
  },
  notifications: { desktop: true, sound: true, soundId: 'chime', volume: 0.6, warning: false, warningSeconds: 60 },
  desktop: { alwaysOnTop: false, miniAlwaysOnTop: true, miniShowSeconds: false, launchAtLogin: false, closeToTray: false },
  shortcuts: defaultShortcuts,
};

const KEY = 'settings.v1';

function clampSettings(s: Settings): Settings {
  const c = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));
  s.clock.digitScale = c(s.clock.digitScale, 0.5, 1);
  s.animation.speed = c(s.animation.speed, 0.6, 1.6);
  s.focus.focusMin = c(Math.round(s.focus.focusMin), 1, 240);
  s.focus.shortMin = c(Math.round(s.focus.shortMin), 1, 120);
  s.focus.longMin = c(Math.round(s.focus.longMin), 1, 180);
  s.focus.longEvery = c(Math.round(s.focus.longEvery), 1, 12);
  s.focus.goal.value = c(Math.round(s.focus.goal.value), 0, 1440);
  s.notifications.volume = c(s.notifications.volume, 0, 1);
  s.appearance.background.blur = c(s.appearance.background.blur, 0, 40);
  s.appearance.background.dim = c(s.appearance.background.dim, 0, 0.9);
  return s;
}

export function loadSettings(): Settings {
  return clampSettings(mergeDefaults(defaultSettings, loadJSON<unknown>(KEY, undefined)));
}

type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };

function deepAssign<T>(base: T, patch: DeepPartial<T>): T {
  const out = { ...base } as Record<string, unknown>;
  for (const [k, v] of Object.entries(patch as Record<string, unknown>)) {
    const cur = out[k];
    out[k] =
      v && typeof v === 'object' && !Array.isArray(v) && cur && typeof cur === 'object'
        ? deepAssign(cur, v as DeepPartial<typeof cur>)
        : v;
  }
  return out as T;
}

export interface SettingsStore {
  settings: Settings;
  update: (patch: DeepPartial<Settings>) => void;
  reset: () => void;
}

export const settingsStore = createStore<SettingsStore>((set, get) => ({
  settings: loadSettings(),
  update: (patch) => set({ settings: clampSettings(deepAssign(get().settings, patch)) }),
  reset: () => set({ settings: structuredClone(defaultSettings) }),
}));

settingsStore.subscribe((s, prev) => {
  if (s.settings !== prev.settings) saveJSON(KEY, s.settings);
});

export function useSettings<T>(selector: (s: Settings) => T): T {
  return useStore(settingsStore, (st) => selector(st.settings));
}

export const getSettings = () => settingsStore.getState().settings;
export const updateSettings = (patch: DeepPartial<Settings>) => settingsStore.getState().update(patch);

export function pomodoroConfigFrom(s: Settings) {
  return {
    focusMs: s.focus.focusMin * MINUTE,
    shortMs: s.focus.shortMin * MINUTE,
    longMs: s.focus.longMin * MINUTE,
    longEvery: s.focus.longEvery,
    autoStartBreaks: s.focus.autoStartBreaks,
    autoStartFocus: s.focus.autoStartFocus,
  };
}

export function resolvedTimeZone(s: Settings): string | undefined {
  return s.clock.timeZone === 'system' ? undefined : s.clock.timeZone;
}
