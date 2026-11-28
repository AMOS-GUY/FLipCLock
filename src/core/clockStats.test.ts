import { describe, expect, it } from 'vitest';
import { formatClockText, formatDateLine, getClockParts, isValidTimeZone, listTimeZones, timeZoneLabel } from './clockFormat';
import { dayKey, formatGoal, goalMet, goalProgress, goalStreak, lastDays, pomodoroCycles, shiftDay, summarizeDay, type SessionRecord } from './stats';

const at = (h: number, m: number, s = 0) => new Date(2026, 10, 28, h, m, s);
const base = { hour12: false, showSeconds: true, leadingZero: true };

describe('clock formatting', () => {
  it('formats 24-hour time', () => {
    expect(formatClockText(at(9, 41, 7), base)).toBe('09:41:07');
    expect(formatClockText(at(0, 0, 0), base)).toBe('00:00:00');
    expect(formatClockText(at(23, 59, 59), { ...base, showSeconds: false })).toBe('23:59');
  });

  it('formats 12-hour time with AM/PM, including midnight and noon', () => {
    const o = { ...base, hour12: true };
    expect(getClockParts(at(0, 5), o)).toMatchObject({ hours: '12', period: 'AM' });
    expect(getClockParts(at(12, 0), o)).toMatchObject({ hours: '12', period: 'PM' });
    expect(getClockParts(at(13, 30), o)).toMatchObject({ hours: '01', period: 'PM' });
    expect(getClockParts(at(11, 59), o)).toMatchObject({ hours: '11', period: 'AM' });
    expect(getClockParts(at(15, 0), base).period).toBeNull();
  });

  it('renders a blank leading card without leading zero', () => {
    expect(formatClockText(at(9, 5), { ...base, leadingZero: false, showSeconds: false })).toBe(' 9:05');
  });

  it('formats time in another time zone', () => {
    const d = new Date(Date.UTC(2026, 0, 15, 12, 30, 0));
    expect(formatClockText(d, { ...base, timeZone: 'UTC' })).toBe('12:30:00');
    expect(formatClockText(d, { ...base, timeZone: 'Asia/Tokyo' })).toBe('21:30:00');
    expect(formatClockText(d, { ...base, timeZone: 'America/New_York' })).toBe('07:30:00');
  });

  it('formats the date line and zone label', () => {
    const d = at(10, 0);
    expect(formatDateLine(d, { showDate: true, showWeekday: true, locale: 'en-US' })).toBe('Saturday, November 28');
    expect(formatDateLine(d, { showDate: false, showWeekday: true, locale: 'en-US' })).toBe('Saturday');
    expect(formatDateLine(d, { showDate: false, showWeekday: false })).toBe('');
    expect(timeZoneLabel(new Date(Date.UTC(2026, 0, 1)), 'Asia/Tokyo')).toMatch(/^Tokyo · /);
  });

  it('validates and lists zones', () => {
    expect(isValidTimeZone('Europe/Berlin')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
    expect(listTimeZones().length).toBeGreaterThan(10);
  });
});

const T = (day: number, h: number) => new Date(2026, 10, day, h).getTime();
function rec(p: Partial<SessionRecord>): SessionRecord {
  return {
    id: Math.random().toString(36),
    kind: 'focus',
    title: '',
    startedAt: 0,
    endedAt: T(28, 10),
    plannedMs: 25 * 60_000,
    actualMs: 25 * 60_000,
    completed: true,
    countsAsFocus: true,
    ...p,
  };
}

describe('statistics', () => {
  it('builds and shifts local day keys', () => {
    expect(dayKey(T(28, 10))).toBe('2026-11-28');
    expect(shiftDay('2026-11-28', 3)).toBe('2026-12-01');
    expect(shiftDay('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('summarises a day', () => {
    const records = [
      rec({}),
      rec({ actualMs: 10 * 60_000, completed: false }),
      rec({ kind: 'short', countsAsFocus: false, actualMs: 5 * 60_000 }),
      rec({ kind: 'timer', actualMs: 50 * 60_000 }),
      rec({ endedAt: T(27, 10) }),
    ];
    const s = summarizeDay(records, '2026-11-28');
    expect(s.focusMs).toBe(85 * 60_000);
    expect(s.focusSessions).toBe(2);
    expect(s.pomodoroFocus).toBe(1);
    expect(s.breaks).toBe(1);
  });

  it('computes goal progress for minutes and sessions', () => {
    const s = summarizeDay([rec({}), rec({})], '2026-11-28');
    expect(goalProgress(s, { type: 'minutes', value: 100 })).toBeCloseTo(0.5);
    expect(goalProgress(s, { type: 'sessions', value: 4 })).toBe(0.5);
    expect(goalProgress(s, { type: 'sessions', value: 1 })).toBe(1);
    expect(goalMet(s, { type: 'sessions', value: 2 })).toBe(true);
    expect(goalProgress(s, { type: 'minutes', value: 0 })).toBe(0);
  });

  it('counts pomodoro cycles', () => {
    const s = summarizeDay(Array.from({ length: 9 }, () => rec({})), '2026-11-28');
    expect(pomodoroCycles(s, 4)).toBe(2);
  });

  it('computes the goal streak, not broken by an unfinished today', () => {
    const goal = { type: 'sessions' as const, value: 1 };
    const records = [rec({ endedAt: T(25, 9) }), rec({ endedAt: T(26, 9) }), rec({ endedAt: T(27, 9) })];
    expect(goalStreak(records, goal, '2026-11-28')).toBe(3);
    expect(goalStreak([...records, rec({ endedAt: T(28, 9) })], goal, '2026-11-28')).toBe(4);
    expect(goalStreak(records.slice(1), goal, '2026-11-29')).toBe(0);
  });

  it('lists the last N days oldest first', () => {
    const days = lastDays([rec({})], '2026-11-28', 7);
    expect(days).toHaveLength(7);
    expect(days[0].day).toBe('2026-11-22');
    expect(days[6].focusMs).toBe(25 * 60_000);
  });

  it('formats goals', () => {
    expect(formatGoal({ type: 'minutes', value: 120 })).toBe('2h');
    expect(formatGoal({ type: 'minutes', value: 90 })).toBe('1h 30m');
    expect(formatGoal({ type: 'sessions', value: 6 })).toBe('6 sessions');
  });
});
