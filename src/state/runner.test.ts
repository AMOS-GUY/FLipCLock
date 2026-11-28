import { beforeEach, describe, expect, it, vi } from 'vitest';

const clock = vi.hoisted(() => ({ now: 1_000_000 }));
vi.mock('../core/timeline', () => ({
  timeline: { now: () => clock.now, toWall: (t: number) => t },
  createTimeline: () => ({ now: () => clock.now, toWall: (t: number) => t }),
}));
const sounds = vi.hoisted(() => ({ played: [] as string[], warnings: 0 }));
vi.mock('../audio/sound', () => ({
  playSound: (id: string) => sounds.played.push(id),
  playWarning: () => sounds.warnings++,
  playFlip: () => {},
  unlockAudio: () => {},
  SOUNDS: [],
}));

import { MINUTE } from '../core/duration';
import { createPomodoro } from '../core/pomodoro';
import { createCountdown } from '../core/countdown';
import { initialStopwatch } from '../core/stopwatch';
import { pomodoro, pomodoroStore, stopwatch, stopwatchStore, timer, timerStore } from './engines';
import { historyStore } from './history';
import { processTick, startRunner } from './runner';
import { pomodoroConfigFrom, settingsStore, updateSettings } from './settings';
import { uiStore } from './ui';

let stop: () => void = () => {};

beforeEach(() => {
  stop();
  clock.now = 1_000_000;
  sounds.played = [];
  sounds.warnings = 0;
  settingsStore.getState().reset();
  historyStore.getState().clear();
  timerStore.setState({ cd: createCountdown(25 * MINUTE), title: '', repeat: false, countsAsFocus: true, warnedFor: null });
  pomodoroStore.setState({ pomo: createPomodoro(pomodoroConfigFrom(settingsStore.getState().settings)), task: '', notes: '' });
  stopwatchStore.setState({ sw: initialStopwatch, sessionStart: null });
  uiStore.setState({ completion: null });
  stop = startRunner();
});

const advance = (ms: number) => {
  clock.now += ms;
  processTick(clock.now);
};

describe('timer completion', () => {
  it('finishes, records history, plays the sound and shows a completion message', () => {
    timer.setTitle('Essay');
    timer.start();
    advance(25 * MINUTE - 1);
    expect(timerStore.getState().cd.status).toBe('running');
    advance(1);
    expect(timerStore.getState().cd.status).toBe('finished');
    const [r] = historyStore.getState().records;
    expect(r).toMatchObject({ kind: 'timer', title: 'Essay', completed: true, actualMs: 25 * MINUTE, countsAsFocus: true });
    expect(sounds.played).toEqual(['chime']);
    expect(uiStore.getState().completion?.title).toBe('Essay — done');
  });

  it('records the time actually spent when reset early, but ignores trivial runs', () => {
    timer.start();
    advance(10_000);
    timer.reset();
    expect(historyStore.getState().records).toHaveLength(0);
    timer.start();
    advance(3 * MINUTE);
    timer.toggle(); // pause
    advance(10 * MINUTE); // paused time does not count
    timer.reset();
    const [r] = historyStore.getState().records;
    expect(r).toMatchObject({ completed: false, actualMs: 3 * MINUTE });
  });

  it('records every repeat completion when catching up after sleep', () => {
    timer.setDuration(MINUTE);
    timer.setRepeat(true);
    timer.start();
    advance(3 * MINUTE + 5000);
    expect(historyStore.getState().records).toHaveLength(3);
    expect(timerStore.getState().cd.status).toBe('running');
    expect(sounds.played).toHaveLength(1);
  });

  it('plays the almost-done warning exactly once', () => {
    updateSettings({ notifications: { warning: true, warningSeconds: 60 } });
    timer.start();
    advance(23 * MINUTE);
    expect(sounds.warnings).toBe(0);
    advance(MINUTE + 1000);
    advance(1000);
    advance(1000);
    expect(sounds.warnings).toBe(1);
  });

  it('stays silent when sound is disabled', () => {
    updateSettings({ notifications: { sound: false } });
    timer.start();
    advance(25 * MINUTE);
    expect(sounds.played).toHaveLength(0);
    expect(historyStore.getState().records).toHaveLength(1);
  });
});

describe('pomodoro sessions', () => {
  it('records a completed focus session with task and notes, then waits on the break', () => {
    pomodoro.setTask('Chapter 3');
    pomodoro.start();
    pomodoro.setNotes('Read sections 3.1–3.4');
    advance(25 * MINUTE);
    const [r] = historyStore.getState().records;
    expect(r).toMatchObject({ kind: 'focus', title: 'Chapter 3', completed: true, notes: 'Read sections 3.1–3.4', countsAsFocus: true });
    expect(pomodoroStore.getState().notes).toBe('');
    const { pomo } = pomodoroStore.getState();
    expect(pomo.phase).toBe('short');
    expect(pomo.status).toBe('idle');
    expect(uiStore.getState().completion?.title).toBe('Focus complete');
  });

  it('auto-starts breaks and focus when enabled', () => {
    updateSettings({ focus: { autoStartBreaks: true, autoStartFocus: true } });
    pomodoro.start();
    advance(25 * MINUTE);
    expect(pomodoroStore.getState().pomo).toMatchObject({ phase: 'short', status: 'running' });
    advance(5 * MINUTE);
    expect(pomodoroStore.getState().pomo).toMatchObject({ phase: 'focus', status: 'running' });
    const kinds = historyStore.getState().records.map((r) => r.kind);
    expect(kinds).toEqual(['focus', 'short']);
  });

  it('records a skipped session as incomplete', () => {
    pomodoro.start();
    advance(5 * MINUTE);
    pomodoro.skip();
    const [r] = historyStore.getState().records;
    expect(r).toMatchObject({ kind: 'focus', completed: false, actualMs: 5 * MINUTE });
    expect(pomodoroStore.getState().pomo.phase).toBe('short');
  });

  it('uses custom session names in messages', () => {
    updateSettings({ focus: { names: { focus: 'Deep work', short: 'Stretch', long: 'Walk' } } });
    pomodoro.start();
    advance(25 * MINUTE);
    expect(uiStore.getState().completion).toMatchObject({ title: 'Deep work complete', body: 'Time for a stretch.' });
  });

  it('picks up custom durations for the idle phase', () => {
    updateSettings({ focus: { focusMin: 50 } });
    expect(pomodoroStore.getState().pomo.remainingMs).toBe(50 * MINUTE);
  });
});

describe('stopwatch history', () => {
  it('records stopwatch sessions longer than a minute, not as focus', () => {
    stopwatch.toggle();
    advance(2 * MINUTE);
    stopwatch.reset();
    const [r] = historyStore.getState().records;
    expect(r).toMatchObject({ kind: 'stopwatch', actualMs: 2 * MINUTE, countsAsFocus: false });
  });
});
