import { createStore } from 'zustand/vanilla';
import { useStore } from 'zustand';
import { timeline } from '../core/timeline';
import {
  clearLaps,
  initialStopwatch,
  lapStopwatch,
  pauseStopwatch,
  resetStopwatch,
  startStopwatch,
  stopwatchElapsed,
  type StopwatchState,
} from '../core/stopwatch';
import {
  adjustCountdown,
  countdownRemaining,
  createCountdown,
  pauseCountdown,
  resetCountdown,
  restartCountdown,
  startCountdown,
  type CountdownState,
} from '../core/countdown';
import {
  applyConfig,
  createPomodoro,
  pausePomodoro,
  resetCycle,
  restartPhase,
  selectPhase,
  skipPhase,
  startPomodoro,
  type PhaseEvent,
  type PomodoroPhase,
  type PomodoroState,
} from '../core/pomodoro';
import { MINUTE } from '../core/duration';
import { loadJSON, mergeDefaults, saveJSON } from './persist';
import { getSettings, pomodoroConfigFrom, settingsStore } from './settings';

/* ------------------------------------------------------------------ */
/* Stopwatch                                                           */
/* ------------------------------------------------------------------ */

export interface StopwatchStore {
  sw: StopwatchState;
  /** Wall-clock start of the current session, for history. */
  sessionStart: number | null;
}

export const stopwatchStore = createStore<StopwatchStore>(() =>
  mergeDefaults<StopwatchStore>({ sw: initialStopwatch, sessionStart: null }, loadJSON('stopwatch.v1', undefined)),
);
stopwatchStore.subscribe((s) => saveJSON('stopwatch.v1', s));

type StopwatchEndHandler = (elapsedMs: number, sessionStart: number | null) => void;
let onStopwatchEnd: StopwatchEndHandler = () => {};
export const setStopwatchEndHandler = (h: StopwatchEndHandler) => (onStopwatchEnd = h);

export const stopwatch = {
  toggle() {
    const { sw, sessionStart } = stopwatchStore.getState();
    const now = timeline.now();
    if (sw.status === 'running') stopwatchStore.setState({ sw: pauseStopwatch(sw, now) });
    else stopwatchStore.setState({ sw: startStopwatch(sw, now), sessionStart: sessionStart ?? Date.now() });
  },
  lap() {
    const { sw } = stopwatchStore.getState();
    stopwatchStore.setState({ sw: lapStopwatch(sw, timeline.now()) });
  },
  reset() {
    const { sw, sessionStart } = stopwatchStore.getState();
    onStopwatchEnd(stopwatchElapsed(sw, timeline.now()), sessionStart);
    stopwatchStore.setState({ sw: resetStopwatch(), sessionStart: null });
  },
  clearLaps() {
    stopwatchStore.setState({ sw: clearLaps(stopwatchStore.getState().sw) });
  },
};

/* ------------------------------------------------------------------ */
/* Countdown timer + custom presets                                    */
/* ------------------------------------------------------------------ */

export interface TimerPreset {
  id: string;
  name: string;
  durationMs: number;
  countsAsFocus: boolean;
}

export interface TimerStore {
  cd: CountdownState;
  title: string;
  repeat: boolean;
  countsAsFocus: boolean;
  presets: TimerPreset[];
  /** endsAt for which the "almost done" warning already played. */
  warnedFor: number | null;
}

const defaultTimer: TimerStore = {
  cd: createCountdown(25 * MINUTE),
  title: '',
  repeat: false,
  countsAsFocus: true,
  presets: [
    { id: 'study-50', name: 'Deep study', durationMs: 50 * MINUTE, countsAsFocus: true },
    { id: 'break-10', name: 'Break', durationMs: 10 * MINUTE, countsAsFocus: false },
    { id: 'code-120', name: 'Coding session', durationMs: 120 * MINUTE, countsAsFocus: true },
    { id: 'read-45', name: 'Reading', durationMs: 45 * MINUTE, countsAsFocus: true },
  ],
  warnedFor: null,
};

export const timerStore = createStore<TimerStore>(() => mergeDefaults(defaultTimer, loadJSON('timer.v1', undefined)));
timerStore.subscribe((s) => saveJSON('timer.v1', s));

export interface TimerEndInfo {
  plannedMs: number;
  actualMs: number;
  startedAt: number | null;
  completed: boolean;
}
let onTimerAbandon: (info: TimerEndInfo) => void = () => {};
export const setTimerAbandonHandler = (h: typeof onTimerAbandon) => (onTimerAbandon = h);

function reportAbandon(cd: CountdownState) {
  if (cd.status !== 'running' && cd.status !== 'paused') return;
  const now = timeline.now();
  onTimerAbandon({
    plannedMs: cd.durationMs,
    actualMs: cd.durationMs - countdownRemaining(cd, now),
    startedAt: cd.runStartedAt,
    completed: false,
  });
}

const setCd = (cd: CountdownState) => timerStore.setState({ cd });

export const timer = {
  toggle() {
    const { cd } = timerStore.getState();
    const now = timeline.now();
    if (cd.status === 'running') setCd(pauseCountdown(cd, now));
    else setCd(startCountdown(cd, now));
  },
  start() {
    const { cd } = timerStore.getState();
    if (cd.status !== 'running') setCd(startCountdown(cd, timeline.now()));
  },
  reset() {
    const { cd } = timerStore.getState();
    reportAbandon(cd);
    setCd(resetCountdown(cd));
  },
  restart() {
    const { cd } = timerStore.getState();
    reportAbandon(cd);
    setCd(restartCountdown(cd, timeline.now()));
  },
  setDuration(ms: number) {
    const { cd } = timerStore.getState();
    reportAbandon(cd);
    setCd(createCountdown(ms));
  },
  adjust(deltaMs: number) {
    const { cd } = timerStore.getState();
    setCd(adjustCountdown(cd, deltaMs, timeline.now()));
  },
  usePreset(p: TimerPreset) {
    const { cd } = timerStore.getState();
    reportAbandon(cd);
    timerStore.setState({ cd: createCountdown(p.durationMs), title: p.name, countsAsFocus: p.countsAsFocus });
  },
  setTitle: (title: string) => timerStore.setState({ title }),
  setRepeat: (repeat: boolean) => timerStore.setState({ repeat }),
  setCountsAsFocus: (countsAsFocus: boolean) => timerStore.setState({ countsAsFocus }),
  savePreset(name: string) {
    const { cd, presets, countsAsFocus } = timerStore.getState();
    const preset: TimerPreset = {
      id: `p-${Date.now().toString(36)}`,
      name: name.trim() || 'Custom timer',
      durationMs: cd.durationMs,
      countsAsFocus,
    };
    timerStore.setState({ presets: [...presets, preset] });
    return preset;
  },
  deletePreset(id: string) {
    timerStore.setState({ presets: timerStore.getState().presets.filter((p) => p.id !== id) });
  },
};

/* ------------------------------------------------------------------ */
/* Pomodoro                                                            */
/* ------------------------------------------------------------------ */

export interface PomodoroStore {
  pomo: PomodoroState;
  task: string;
  notes: string;
}

const pomoConfig = () => pomodoroConfigFrom(getSettings());

export const pomodoroStore = createStore<PomodoroStore>(() =>
  mergeDefaults<PomodoroStore>(
    { pomo: createPomodoro(pomoConfig()), task: '', notes: '' },
    loadJSON('pomodoro.v1', undefined),
  ),
);
pomodoroStore.subscribe((s) => saveJSON('pomodoro.v1', s));

// Keep the idle phase in sync with edited durations.
settingsStore.subscribe((s, prev) => {
  if (s.settings.focus !== prev.settings.focus) {
    const { pomo } = pomodoroStore.getState();
    pomodoroStore.setState({ pomo: applyConfig(pomo, pomoConfig()) });
  }
});

let onPhaseEvents: (events: PhaseEvent[]) => void = () => {};
export const setPhaseEventHandler = (h: typeof onPhaseEvents) => (onPhaseEvents = h);

const setPomo = (pomo: PomodoroState) => pomodoroStore.setState({ pomo });

export const pomodoro = {
  toggle() {
    const { pomo } = pomodoroStore.getState();
    const now = timeline.now();
    setPomo(pomo.status === 'running' ? pausePomodoro(pomo, now) : startPomodoro(pomo, now));
  },
  start() {
    const { pomo } = pomodoroStore.getState();
    if (pomo.status !== 'running') setPomo(startPomodoro(pomo, timeline.now()));
  },
  skip() {
    const { pomo } = pomodoroStore.getState();
    const { state, events } = skipPhase(pomo, pomoConfig(), timeline.now());
    setPomo(state);
    onPhaseEvents(events);
  },
  restart() {
    const { pomo } = pomodoroStore.getState();
    setPomo(restartPhase(pomo, pomoConfig(), timeline.now()));
  },
  select(phase: PomodoroPhase) {
    const { pomo } = pomodoroStore.getState();
    if (pomo.phaseStartedAt !== null && pomo.phase !== phase) {
      const { events } = skipPhase(pomo, pomoConfig(), timeline.now());
      onPhaseEvents(events.map((e) => ({ ...e, next: phase })));
    }
    setPomo(selectPhase(pomo, pomoConfig(), phase));
  },
  resetCycle() {
    const { pomo } = pomodoroStore.getState();
    if (pomo.phaseStartedAt !== null) onPhaseEvents(skipPhase(pomo, pomoConfig(), timeline.now()).events);
    setPomo(resetCycle(pomoConfig()));
  },
  setTask: (task: string) => pomodoroStore.setState({ task }),
  setNotes: (notes: string) => pomodoroStore.setState({ notes }),
};

export const useStopwatch = <T,>(sel: (s: StopwatchStore) => T) => useStore(stopwatchStore, sel);
export const useTimer = <T,>(sel: (s: TimerStore) => T) => useStore(timerStore, sel);
export const usePomodoro = <T,>(sel: (s: PomodoroStore) => T) => useStore(pomodoroStore, sel);
