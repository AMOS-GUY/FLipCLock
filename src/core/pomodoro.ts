import { MINUTE } from './duration';

export type PomodoroPhase = 'focus' | 'short' | 'long';
export type PomodoroStatus = 'idle' | 'running' | 'paused';

export interface PomodoroConfig {
  focusMs: number;
  shortMs: number;
  longMs: number;
  /** Focus sessions before a long break. */
  longEvery: number;
  autoStartBreaks: boolean;
  autoStartFocus: boolean;
}

export const defaultPomodoroConfig: PomodoroConfig = {
  focusMs: 25 * MINUTE,
  shortMs: 5 * MINUTE,
  longMs: 15 * MINUTE,
  longEvery: 4,
  autoStartBreaks: false,
  autoStartFocus: false,
};

export interface PomodoroState {
  phase: PomodoroPhase;
  status: PomodoroStatus;
  /** Focus sessions finished (or skipped past) in the current cycle. */
  focusInCycle: number;
  phaseDurationMs: number;
  endsAt: number | null;
  remainingMs: number;
  /** Timeline timestamp when the current phase first started running. */
  phaseStartedAt: number | null;
  /** Time actually spent running in this phase (banked at pauses). */
  activeMs: number;
  /** Timeline timestamp of the latest start/resume, for activeMs. */
  resumedAt: number | null;
}

export interface PhaseEvent {
  phase: PomodoroPhase;
  completed: boolean;
  plannedMs: number;
  activeMs: number;
  startedAt: number | null;
  endedAt: number;
  /** Phase that follows. */
  next: PomodoroPhase;
  /** True when this focus completion closes a full cycle (next is a long break). */
  cycleComplete: boolean;
}

export function phaseDuration(phase: PomodoroPhase, c: PomodoroConfig): number {
  return phase === 'focus' ? c.focusMs : phase === 'short' ? c.shortMs : c.longMs;
}

export function createPomodoro(c: PomodoroConfig, phase: PomodoroPhase = 'focus', focusInCycle = 0): PomodoroState {
  const d = phaseDuration(phase, c);
  return {
    phase,
    status: 'idle',
    focusInCycle,
    phaseDurationMs: d,
    endsAt: null,
    remainingMs: d,
    phaseStartedAt: null,
    activeMs: 0,
    resumedAt: null,
  };
}

export function pomodoroRemaining(s: PomodoroState, now: number): number {
  if (s.status === 'running' && s.endsAt !== null) return Math.max(0, s.endsAt - now);
  return s.remainingMs;
}

export function pomodoroProgress(s: PomodoroState, now: number): number {
  if (s.phaseDurationMs <= 0) return 0;
  return Math.min(1, Math.max(0, 1 - pomodoroRemaining(s, now) / s.phaseDurationMs));
}

function activeTime(s: PomodoroState, now: number): number {
  if (s.status === 'running' && s.resumedAt !== null) return s.activeMs + Math.max(0, Math.min(now, s.endsAt ?? now) - s.resumedAt);
  return s.activeMs;
}

export function startPomodoro(s: PomodoroState, now: number): PomodoroState {
  if (s.status === 'running' || s.phaseDurationMs <= 0) return s;
  return {
    ...s,
    status: 'running',
    endsAt: now + s.remainingMs,
    phaseStartedAt: s.phaseStartedAt ?? now,
    resumedAt: now,
  };
}

export function pausePomodoro(s: PomodoroState, now: number): PomodoroState {
  if (s.status !== 'running') return s;
  return {
    ...s,
    status: 'paused',
    endsAt: null,
    remainingMs: pomodoroRemaining(s, now),
    activeMs: activeTime(s, now),
    resumedAt: null,
  };
}

/** Restart the current phase from its full duration, keeping the running state. */
export function restartPhase(s: PomodoroState, c: PomodoroConfig, now: number): PomodoroState {
  const fresh = createPomodoro(c, s.phase, s.focusInCycle);
  return s.status === 'running' ? startPomodoro(fresh, now) : fresh;
}

/** Jump to a specific phase (idle). */
export function selectPhase(s: PomodoroState, c: PomodoroConfig, phase: PomodoroPhase): PomodoroState {
  return createPomodoro(c, phase, s.focusInCycle);
}

export function resetCycle(c: PomodoroConfig): PomodoroState {
  return createPomodoro(c, 'focus', 0);
}

/** Apply new durations; only affects the current phase if it has not started. */
export function applyConfig(s: PomodoroState, c: PomodoroConfig): PomodoroState {
  const focusInCycle = Math.min(s.focusInCycle, Math.max(1, c.longEvery));
  if (s.status === 'idle' && s.phaseStartedAt === null) return createPomodoro(c, s.phase, focusInCycle);
  return { ...s, focusInCycle };
}

interface Transition {
  next: PomodoroPhase;
  focusInCycle: number;
  cycleComplete: boolean;
}

function transition(s: PomodoroState, c: PomodoroConfig): Transition {
  if (s.phase === 'focus') {
    const count = s.focusInCycle + 1;
    const long = count >= Math.max(1, c.longEvery);
    return { next: long ? 'long' : 'short', focusInCycle: count, cycleComplete: long };
  }
  if (s.phase === 'long') return { next: 'focus', focusInCycle: 0, cycleComplete: false };
  return { next: 'focus', focusInCycle: s.focusInCycle, cycleComplete: false };
}

function shouldAutoStart(next: PomodoroPhase, c: PomodoroConfig): boolean {
  return next === 'focus' ? c.autoStartFocus : c.autoStartBreaks;
}

/** Move to the next phase, starting it at `startAt` when auto-start applies. */
function advance(c: PomodoroConfig, t: Transition, startAt: number, forceRun: boolean): PomodoroState {
  const fresh = createPomodoro(c, t.next, t.focusInCycle);
  if (forceRun || shouldAutoStart(t.next, c)) return startPomodoro(fresh, startAt);
  return fresh;
}

export interface PomodoroTick {
  state: PomodoroState;
  events: PhaseEvent[];
}

/**
 * Process completions up to `now`. With auto-start enabled several phases can
 * complete in one tick (e.g. after the machine wakes from sleep); each next
 * phase is chained from the previous scheduled end so cycles never drift.
 */
export function tickPomodoro(s: PomodoroState, c: PomodoroConfig, now: number): PomodoroTick {
  const events: PhaseEvent[] = [];
  let cur = s;
  let guard = 0;
  while (cur.status === 'running' && cur.endsAt !== null && now >= cur.endsAt && guard++ < 1000) {
    const endedAt = cur.endsAt;
    const t = transition(cur, c);
    events.push({
      phase: cur.phase,
      completed: true,
      plannedMs: cur.phaseDurationMs,
      activeMs: activeTime(cur, endedAt),
      startedAt: cur.phaseStartedAt,
      endedAt,
      next: t.next,
      cycleComplete: t.cycleComplete,
    });
    cur = advance(c, t, endedAt, false);
  }
  return { state: cur, events };
}

/** Skip the current phase. The skipped phase is reported as not completed. */
export function skipPhase(s: PomodoroState, c: PomodoroConfig, now: number): PomodoroTick {
  const t = transition(s, c);
  const event: PhaseEvent = {
    phase: s.phase,
    completed: false,
    plannedMs: s.phaseDurationMs,
    activeMs: activeTime(s, now),
    startedAt: s.phaseStartedAt,
    endedAt: now,
    next: t.next,
    cycleComplete: t.cycleComplete,
  };
  // Skipping a running phase keeps the momentum going.
  const state = advance(c, t, now, s.status === "running");
  return { state, events: [event] };
}
