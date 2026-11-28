export type StopwatchStatus = 'idle' | 'running' | 'paused';

export interface StopwatchState {
  status: StopwatchStatus;
  /** Timeline timestamp of the latest start/resume. */
  startedAt: number | null;
  /** Elapsed time banked before the latest start/resume. */
  accumulatedMs: number;
  /** Total elapsed time at each lap mark, oldest first. */
  laps: number[];
}

export interface LapRow {
  index: number;
  lapMs: number;
  totalMs: number;
  fastest: boolean;
  slowest: boolean;
}

export const initialStopwatch: StopwatchState = { status: 'idle', startedAt: null, accumulatedMs: 0, laps: [] };

export function stopwatchElapsed(s: StopwatchState, now: number): number {
  if (s.status === 'running' && s.startedAt !== null) return s.accumulatedMs + Math.max(0, now - s.startedAt);
  return s.accumulatedMs;
}

export function startStopwatch(s: StopwatchState, now: number): StopwatchState {
  if (s.status === 'running') return s;
  return { ...s, status: 'running', startedAt: now };
}

export function pauseStopwatch(s: StopwatchState, now: number): StopwatchState {
  if (s.status !== 'running') return s;
  return { ...s, status: 'paused', startedAt: null, accumulatedMs: stopwatchElapsed(s, now) };
}

export function resetStopwatch(): StopwatchState {
  return initialStopwatch;
}

export function lapStopwatch(s: StopwatchState, now: number): StopwatchState {
  if (s.status !== 'running') return s;
  return { ...s, laps: [...s.laps, stopwatchElapsed(s, now)] };
}

export function clearLaps(s: StopwatchState): StopwatchState {
  return { ...s, laps: [] };
}

/** Lap rows newest-first. Fastest/slowest are flagged once there are 3+ laps. */
export function lapRows(laps: number[]): LapRow[] {
  const rows: LapRow[] = laps.map((total, i) => ({
    index: i + 1,
    totalMs: total,
    lapMs: total - (i === 0 ? 0 : laps[i - 1]),
    fastest: false,
    slowest: false,
  }));
  if (rows.length >= 3) {
    let min = rows[0];
    let max = rows[0];
    for (const r of rows) {
      if (r.lapMs < min.lapMs) min = r;
      if (r.lapMs > max.lapMs) max = r;
    }
    if (min !== max) {
      min.fastest = true;
      max.slowest = true;
    }
  }
  return rows.reverse();
}
