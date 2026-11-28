import { formatClockText, getClockParts } from '../core/clockFormat';
import { countdownRemaining } from '../core/countdown';
import { formatClockDuration, HOUR } from '../core/duration';
import { pomodoroRemaining } from '../core/pomodoro';
import { stopwatchElapsed } from '../core/stopwatch';
import { pomodoroStore, stopwatchStore, timerStore } from './engines';
import { resolvedTimeZone, settingsStore } from './settings';
import { tickStore } from './ticker';

/**
 * A text source is a tiny external store producing the string a flip display
 * shows (e.g. "09:41:07"). Each flip card subscribes to its own slice of the
 * string, so only cards whose character actually changes re-render.
 */
export interface TextSource {
  subscribe(cb: () => void): () => void;
  get(): string;
}

interface Subscribable {
  subscribe(listener: () => void): () => void;
  getState(): unknown;
}

export function derivedSource(stores: Subscribable[], compute: () => string): TextSource {
  let lastStates: unknown[] | null = null;
  let cached = '';
  return {
    subscribe(cb) {
      const offs = stores.map((s) => s.subscribe(() => cb()));
      return () => offs.forEach((off) => off());
    },
    get() {
      const states = stores.map((s) => s.getState());
      if (lastStates && states.every((st, i) => st === lastStates![i])) return cached;
      lastStates = states;
      cached = compute();
      return cached;
    },
  };
}

export function staticSource(text: string): TextSource {
  return { subscribe: () => () => {}, get: () => text };
}

const clockOpts = (showSeconds?: boolean) => {
  const s = settingsStore.getState().settings;
  return {
    hour12: s.clock.hour12,
    showSeconds: showSeconds ?? s.clock.showSeconds,
    leadingZero: s.clock.leadingZero,
    timeZone: resolvedTimeZone(s),
  };
};

/** Live clock. `showSeconds` overrides the setting (used by mini mode). */
export function clockSource(showSeconds?: () => boolean): TextSource {
  return derivedSource([tickStore, settingsStore], () =>
    formatClockText(new Date(tickStore.getState().wall), clockOpts(showSeconds?.())),
  );
}

export const periodSource: TextSource = derivedSource([tickStore, settingsStore], () => {
  const s = settingsStore.getState().settings;
  if (!s.clock.hour12 || !s.clock.showPeriod) return '';
  return getClockParts(new Date(tickStore.getState().wall), clockOpts()).period ?? '';
});

export const countdownSource: TextSource = derivedSource([tickStore, timerStore], () => {
  const { cd } = timerStore.getState();
  return formatClockDuration(countdownRemaining(cd, tickStore.getState().now), cd.durationMs >= HOUR, 'ceil');
});

export const stopwatchSource: TextSource = derivedSource([tickStore, stopwatchStore], () =>
  formatClockDuration(stopwatchElapsed(stopwatchStore.getState().sw, tickStore.getState().now), false, 'floor'),
);

export const stopwatchCentisSource: TextSource = derivedSource([tickStore, stopwatchStore], () => {
  const ms = stopwatchElapsed(stopwatchStore.getState().sw, tickStore.getState().now);
  return String(Math.floor((ms % 1000) / 10)).padStart(2, '0');
});

export const pomodoroSource: TextSource = derivedSource([tickStore, pomodoroStore], () => {
  const { pomo } = pomodoroStore.getState();
  return formatClockDuration(pomodoroRemaining(pomo, tickStore.getState().now), pomo.phaseDurationMs >= HOUR, 'ceil');
});
