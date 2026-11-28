import { describe, expect, it } from 'vitest';
import { createTimeline } from './timeline';
import { composeDuration, formatClockDuration, formatHuman, formatPrecise, HOUR, MINUTE, SECOND, splitDuration } from './duration';
import {
  clearLaps,
  initialStopwatch,
  lapRows,
  lapStopwatch,
  pauseStopwatch,
  resetStopwatch,
  startStopwatch,
  stopwatchElapsed,
} from './stopwatch';
import {
  adjustCountdown,
  countdownProgress,
  countdownRemaining,
  createCountdown,
  pauseCountdown,
  resetCountdown,
  restartCountdown,
  startCountdown,
  tickCountdown,
} from './countdown';

describe('timeline', () => {
  it('advances with the monotonic clock, not the wall clock', () => {
    let wall = 1_000_000;
    let mono = 0;
    const tl = createTimeline({ wall: () => wall, mono: () => mono });
    expect(tl.now()).toBe(1_000_000);
    mono += 500;
    wall += 500;
    expect(tl.now()).toBe(1_000_500);
    // NTP slew of a few hundred ms is ignored
    wall += 300;
    mono += 100;
    expect(tl.now()).toBe(1_000_600);
  });

  it('folds suspended time back in when the monotonic clock stopped during sleep', () => {
    let wall = 0;
    let mono = 0;
    const tl = createTimeline({ wall: () => wall, mono: () => mono });
    tl.now();
    // Machine sleeps 10 minutes: wall advances, monotonic does not.
    wall += 10 * MINUTE;
    mono += 5;
    expect(tl.now()).toBe(10 * MINUTE);
    // Afterwards both advance together again.
    wall += 1000;
    mono += 1000;
    expect(tl.now()).toBe(10 * MINUTE + 1000);
  });

  it('ignores the wall clock jumping backwards', () => {
    let wall = 50_000;
    let mono = 0;
    const tl = createTimeline({ wall: () => wall, mono: () => mono });
    tl.now();
    wall -= 3_600_000;
    mono += 1000;
    expect(tl.now()).toBe(51_000);
  });

  it('converts timeline timestamps to wall-clock time', () => {
    let wall = 1000;
    let mono = 0;
    const tl = createTimeline({ wall: () => wall, mono: () => mono });
    wall += 100;
    mono += 100;
    expect(tl.toWall(tl.now() + 5000)).toBe(wall + 5000);
  });
});

describe('duration formatting', () => {
  it('splits and rounds', () => {
    expect(splitDuration(3_723_456)).toEqual({ hours: 1, minutes: 2, seconds: 3, centis: 45 });
    expect(splitDuration(59_001, 'ceil').seconds).toBe(0);
    expect(splitDuration(59_001, 'ceil').minutes).toBe(1);
    expect(splitDuration(-5)).toEqual({ hours: 0, minutes: 0, seconds: 0, centis: 0 });
  });

  it('formats countdowns with ceil so 00:00 appears exactly at zero', () => {
    expect(formatClockDuration(25 * MINUTE, false, 'ceil')).toBe('25:00');
    expect(formatClockDuration(25 * MINUTE - 1, false, 'ceil')).toBe('25:00');
    expect(formatClockDuration(25 * MINUTE - SECOND, false, 'ceil')).toBe('24:59');
    expect(formatClockDuration(1, false, 'ceil')).toBe('00:01');
    expect(formatClockDuration(0, false, 'ceil')).toBe('00:00');
  });

  it('keeps hours visible when requested so layout never jumps', () => {
    expect(formatClockDuration(59 * MINUTE, true, 'ceil')).toBe('00:59:00');
    expect(formatClockDuration(90 * MINUTE, false)).toBe('01:30:00');
  });

  it('formats human and precise strings', () => {
    expect(formatHuman(90 * MINUTE)).toBe('1h 30m');
    expect(formatHuman(2 * HOUR)).toBe('2h');
    expect(formatHuman(25 * MINUTE)).toBe('25m');
    expect(formatHuman(42 * SECOND)).toBe('42s');
    expect(formatPrecise(62_340)).toBe('01:02.34');
    expect(formatPrecise(HOUR + 62_340)).toBe('1:01:02.34');
  });

  it('composes and clamps durations', () => {
    expect(composeDuration(1, 30, 15)).toBe(HOUR + 30 * MINUTE + 15 * SECOND);
    expect(composeDuration(-1, 75, NaN)).toBe(59 * MINUTE);
  });
});

describe('stopwatch engine', () => {
  it('measures elapsed time from timestamps across pause/resume', () => {
    let s = startStopwatch(initialStopwatch, 1000);
    expect(stopwatchElapsed(s, 1500)).toBe(500);
    s = pauseStopwatch(s, 2000);
    expect(stopwatchElapsed(s, 99_999)).toBe(1000);
    s = startStopwatch(s, 10_000);
    expect(stopwatchElapsed(s, 10_250)).toBe(1250);
  });

  it('ignores redundant start/pause', () => {
    const s = startStopwatch(initialStopwatch, 1000);
    expect(startStopwatch(s, 5000)).toBe(s);
    expect(pauseStopwatch(initialStopwatch, 5000)).toBe(initialStopwatch);
  });

  it('records laps only while running and computes splits', () => {
    let s = startStopwatch(initialStopwatch, 0);
    s = lapStopwatch(s, 1000);
    s = lapStopwatch(s, 2500);
    s = lapStopwatch(s, 3000);
    s = pauseStopwatch(s, 3100);
    expect(lapStopwatch(s, 9000)).toBe(s);
    const rows = lapRows(s.laps);
    expect(rows.map((r) => r.index)).toEqual([3, 2, 1]);
    expect(rows.map((r) => r.lapMs)).toEqual([500, 1500, 1000]);
    expect(rows.find((r) => r.fastest)?.index).toBe(3);
    expect(rows.find((r) => r.slowest)?.index).toBe(2);
    expect(rows[0].totalMs).toBe(3000);
  });

  it('does not flag fastest/slowest with fewer than three laps', () => {
    expect(lapRows([1000, 3000]).some((r) => r.fastest || r.slowest)).toBe(false);
  });

  it('clears laps and resets', () => {
    let s = startStopwatch(initialStopwatch, 0);
    s = lapStopwatch(s, 500);
    expect(clearLaps(s).laps).toEqual([]);
    expect(resetStopwatch()).toEqual(initialStopwatch);
  });
});

describe('countdown engine', () => {
  it('counts down from timestamps and survives pause/resume exactly', () => {
    let s = startCountdown(createCountdown(10_000), 0);
    expect(countdownRemaining(s, 3000)).toBe(7000);
    s = pauseCountdown(s, 4000);
    expect(countdownRemaining(s, 1_000_000)).toBe(6000);
    s = startCountdown(s, 50_000);
    expect(s.endsAt).toBe(56_000);
    expect(countdownProgress(s, 53_000)).toBeCloseTo(0.7);
  });

  it('completes once at the scheduled end', () => {
    const s = startCountdown(createCountdown(5000), 1000);
    expect(tickCountdown(s, 5999).completions).toBe(0);
    const t = tickCountdown(s, 6000);
    expect(t.completions).toBe(1);
    expect(t.completedAt).toBe(6000);
    expect(t.state.status).toBe('finished');
    expect(tickCountdown(t.state, 99_999).completions).toBe(0);
  });

  it('does not drift no matter how irregular the ticks are', () => {
    let s = startCountdown(createCountdown(60_000), 0);
    let now = 0;
    let done = 0;
    while (done === 0) {
      now += 137 + ((now * 7919) % 263); // irregular, throttled-looking ticks
      const t = tickCountdown(s, now);
      s = t.state;
      done = t.completions;
      if (done) expect(t.completedAt).toBe(60_000);
    }
  });

  it('chains repeats from the scheduled end, even after a long sleep', () => {
    const s = startCountdown(createCountdown(1000), 0);
    const t = tickCountdown(s, 3500, true);
    expect(t.completions).toBe(3);
    expect(t.completedAt).toBe(3000);
    expect(t.state.status).toBe('running');
    expect(t.state.endsAt).toBe(4000);
  });

  it('resets, restarts and refuses zero durations', () => {
    const s = startCountdown(createCountdown(5000), 0);
    expect(resetCountdown(s)).toEqual(createCountdown(5000));
    expect(restartCountdown(s, 2000).endsAt).toBe(7000);
    expect(startCountdown(createCountdown(0), 0).status).toBe('idle');
  });

  it('adds time while running, idle and finished', () => {
    const running = startCountdown(createCountdown(5000), 0);
    expect(adjustCountdown(running, 60_000, 1000).endsAt).toBe(65_000);
    const idle = adjustCountdown(createCountdown(5000), 60_000, 0);
    expect(idle.durationMs).toBe(65_000);
    const finished = tickCountdown(running, 6000).state;
    const extended = adjustCountdown(finished, 60_000, 6000);
    expect(extended.status).toBe('running');
    expect(countdownRemaining(extended, 6000)).toBe(60_000);
  });
});
