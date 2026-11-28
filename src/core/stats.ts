import { HOUR } from './duration';

export type SessionKind = 'focus' | 'short' | 'long' | 'timer' | 'stopwatch';

export interface SessionRecord {
  id: string;
  kind: SessionKind;
  title: string;
  /** Wall-clock epoch ms. */
  startedAt: number;
  endedAt: number;
  plannedMs: number;
  actualMs: number;
  completed: boolean;
  /** Whether this session contributes to focus time and the daily goal. */
  countsAsFocus: boolean;
  notes?: string;
}

export type GoalType = 'minutes' | 'sessions';

export interface DailyGoal {
  type: GoalType;
  /** Minutes of focus, or number of completed focus sessions. */
  value: number;
}

export interface DaySummary {
  day: string;
  focusMs: number;
  focusSessions: number;
  pomodoroFocus: number;
  breaks: number;
}

/** Local calendar day key, YYYY-MM-DD. */
export function dayKey(epochMs: number): string {
  const d = new Date(epochMs);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export function shiftDay(key: string, delta: number): string {
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(y, m - 1, d + delta, 12);
  return dayKey(date.getTime());
}

export function summarizeDay(records: SessionRecord[], day: string): DaySummary {
  const s: DaySummary = { day, focusMs: 0, focusSessions: 0, pomodoroFocus: 0, breaks: 0 };
  for (const r of records) {
    if (dayKey(r.endedAt) !== day) continue;
    if (r.countsAsFocus) {
      // Partial sessions still count toward focus time; only completed ones count as sessions.
      s.focusMs += r.actualMs;
      if (r.completed) s.focusSessions++;
      if (r.completed && r.kind === 'focus') s.pomodoroFocus++;
    } else if ((r.kind === 'short' || r.kind === 'long') && r.completed) {
      s.breaks++;
    }
  }
  return s;
}

export function pomodoroCycles(summary: DaySummary, longEvery: number): number {
  return Math.floor(summary.pomodoroFocus / Math.max(1, longEvery));
}

export function goalProgress(summary: DaySummary, goal: DailyGoal): number {
  if (goal.value <= 0) return 0;
  const done = goal.type === 'minutes' ? summary.focusMs / 60_000 : summary.focusSessions;
  return Math.min(1, done / goal.value);
}

export function goalMet(summary: DaySummary, goal: DailyGoal): boolean {
  return goal.value > 0 && goalProgress(summary, goal) >= 1;
}

/**
 * Consecutive days on which the daily goal was met, ending today. If today's
 * goal is not met yet, the streak still counts up to yesterday (it is not
 * broken until the day is over).
 */
export function goalStreak(records: SessionRecord[], goal: DailyGoal, today: string): number {
  if (goal.value <= 0) return 0;
  const byDay = new Map<string, SessionRecord[]>();
  for (const r of records) {
    const k = dayKey(r.endedAt);
    const list = byDay.get(k);
    if (list) list.push(r);
    else byDay.set(k, [r]);
  }
  const met = (k: string) => goalMet(summarizeDay(byDay.get(k) ?? [], k), goal);
  let streak = 0;
  let cursor = met(today) ? today : shiftDay(today, -1);
  while (met(cursor) && streak < 3650) {
    streak++;
    cursor = shiftDay(cursor, -1);
  }
  return streak;
}

export function lastDays(records: SessionRecord[], today: string, n: number): DaySummary[] {
  const out: DaySummary[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(summarizeDay(records, shiftDay(today, -i)));
  return out;
}

export function formatGoal(goal: DailyGoal): string {
  if (goal.type === 'sessions') return `${goal.value} session${goal.value === 1 ? '' : 's'}`;
  const h = Math.floor((goal.value * 60_000) / HOUR);
  const m = goal.value % 60;
  if (h && m) return `${h}h ${m}m`;
  if (h) return `${h}h`;
  return `${m}m`;
}

/** Minimum active time for an unfinished session to be worth recording. */
export const MIN_RECORD_MS = 60_000;
