export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;

export interface DurationParts {
  hours: number;
  minutes: number;
  seconds: number;
  centis: number;
}

/**
 * Split a millisecond duration.
 * `ceil` is used for countdowns: 24:59.4 remaining displays as 25:00 until a
 * full second has elapsed, and the display reaches 00:00 exactly at zero.
 */
export function splitDuration(ms: number, round: 'floor' | 'ceil' = 'floor'): DurationParts {
  const safe = Math.max(0, ms);
  const totalSeconds = round === 'ceil' ? Math.ceil(safe / SECOND - 1e-9) : Math.floor(safe / SECOND);
  return {
    hours: Math.floor(totalSeconds / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
    centis: round === 'ceil' ? 0 : Math.floor((safe % SECOND) / 10),
  };
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Format as flip-display text: "MM:SS" or "HH:MM:SS".
 * `withHours` should be decided from the configured duration (not the
 * remaining time) so the layout does not jump mid-countdown.
 */
export function formatClockDuration(ms: number, withHours: boolean, round: 'floor' | 'ceil' = 'floor'): string {
  const p = splitDuration(ms, round);
  if (withHours || p.hours > 0) return `${pad(p.hours)}:${pad(p.minutes)}:${pad(p.seconds)}`;
  return `${pad(p.minutes)}:${pad(p.seconds)}`;
}

/** Human readable, e.g. "1h 25m", "25m", "45s". */
export function formatHuman(ms: number): string {
  const p = splitDuration(ms);
  if (p.hours > 0) return p.minutes > 0 ? `${p.hours}h ${p.minutes}m` : `${p.hours}h`;
  if (p.minutes > 0) return `${p.minutes}m`;
  return `${p.seconds}s`;
}

/** Stopwatch lap text, e.g. "01:02.34" or "1:01:02.34". */
export function formatPrecise(ms: number): string {
  const p = splitDuration(ms);
  const base = p.hours > 0 ? `${p.hours}:${pad(p.minutes)}:${pad(p.seconds)}` : `${pad(p.minutes)}:${pad(p.seconds)}`;
  return `${base}.${pad(p.centis)}`;
}

export function composeDuration(hours: number, minutes: number, seconds: number): number {
  const clamp = (v: number, max: number) => Math.min(max, Math.max(0, Math.floor(Number.isFinite(v) ? v : 0)));
  return clamp(hours, 99) * HOUR + clamp(minutes, 59) * MINUTE + clamp(seconds, 59) * SECOND;
}
