export type CountdownStatus = 'idle' | 'running' | 'paused' | 'finished';

export interface CountdownState {
  status: CountdownStatus;
  durationMs: number;
  /** Timeline timestamp at which a running countdown reaches zero. */
  endsAt: number | null;
  /** Remaining time while idle/paused/finished. */
  remainingMs: number;
  /** Timeline timestamp of the start of the current run (for history). */
  runStartedAt: number | null;
}

export function createCountdown(durationMs: number): CountdownState {
  const d = Math.max(0, durationMs);
  return { status: 'idle', durationMs: d, endsAt: null, remainingMs: d, runStartedAt: null };
}

export function countdownRemaining(s: CountdownState, now: number): number {
  if (s.status === 'running' && s.endsAt !== null) return Math.max(0, s.endsAt - now);
  return s.remainingMs;
}

export function countdownProgress(s: CountdownState, now: number): number {
  if (s.durationMs <= 0) return 0;
  return Math.min(1, Math.max(0, 1 - countdownRemaining(s, now) / s.durationMs));
}

export function startCountdown(s: CountdownState, now: number): CountdownState {
  if (s.status === 'running' || s.durationMs <= 0) return s;
  if (s.status === 'paused') {
    return { ...s, status: 'running', endsAt: now + s.remainingMs };
  }
  // idle or finished: a fresh run
  return { ...s, status: 'running', endsAt: now + s.durationMs, remainingMs: s.durationMs, runStartedAt: now };
}

export function pauseCountdown(s: CountdownState, now: number): CountdownState {
  if (s.status !== 'running') return s;
  return { ...s, status: 'paused', endsAt: null, remainingMs: countdownRemaining(s, now) };
}

export function resetCountdown(s: CountdownState): CountdownState {
  return createCountdown(s.durationMs);
}

export function restartCountdown(s: CountdownState, now: number): CountdownState {
  return startCountdown(createCountdown(s.durationMs), now);
}

/** Add (or remove) time. Works while running, paused, idle or finished. */
export function adjustCountdown(s: CountdownState, deltaMs: number, now: number): CountdownState {
  if (s.status === 'running' && s.endsAt !== null) {
    const endsAt = Math.max(now, s.endsAt + deltaMs);
    return { ...s, endsAt, durationMs: Math.max(1000, s.durationMs + deltaMs) };
  }
  if (s.status === 'finished') {
    if (deltaMs <= 0) return s;
    return { ...s, status: 'running', endsAt: now + deltaMs, remainingMs: deltaMs, durationMs: deltaMs, runStartedAt: now };
  }
  const remainingMs = Math.max(0, s.remainingMs + deltaMs);
  if (s.status === 'idle') return { ...s, remainingMs, durationMs: remainingMs };
  return { ...s, remainingMs, durationMs: Math.max(remainingMs, s.durationMs + deltaMs) };
}

export interface CountdownTick {
  state: CountdownState;
  /** Completions that occurred (can be >1 with repeat after a long suspension). */
  completions: number;
  /** Timeline timestamp of the last completion. */
  completedAt: number | null;
}

export function tickCountdown(s: CountdownState, now: number, repeat = false): CountdownTick {
  if (s.status !== 'running' || s.endsAt === null || now < s.endsAt) {
    return { state: s, completions: 0, completedAt: null };
  }
  if (!repeat) {
    return {
      state: { ...s, status: 'finished', endsAt: null, remainingMs: 0 },
      completions: 1,
      completedAt: s.endsAt,
    };
  }
  // Chain repeats from the scheduled end (not from "now") so repeats never drift.
  let endsAt = s.endsAt;
  let completions = 0;
  let completedAt = endsAt;
  while (endsAt <= now && completions < 10_000) {
    completedAt = endsAt;
    endsAt += s.durationMs;
    completions++;
  }
  return { state: { ...s, endsAt, runStartedAt: completedAt }, completions, completedAt };
}
