import { describe, expect, it } from 'vitest';
import { MINUTE } from './duration';
import {
  applyConfig,
  createPomodoro,
  defaultPomodoroConfig,
  pausePomodoro,
  pomodoroRemaining,
  restartPhase,
  selectPhase,
  skipPhase,
  startPomodoro,
  tickPomodoro,
  type PomodoroConfig,
  type PomodoroState,
} from './pomodoro';

const c = defaultPomodoroConfig;

function runToEnd(s: PomodoroState, config: PomodoroConfig = c) {
  if (s.status !== 'running') s = startPomodoro(s, 0);
  return tickPomodoro(s, config, s.endsAt!);
}

describe('pomodoro engine', () => {
  it('uses the classic defaults', () => {
    expect(c).toMatchObject({ focusMs: 25 * MINUTE, shortMs: 5 * MINUTE, longMs: 15 * MINUTE, longEvery: 4 });
    const s = createPomodoro(c);
    expect(s.phase).toBe('focus');
    expect(s.remainingMs).toBe(25 * MINUTE);
  });

  it('cycles focus → short ×3 → long after the fourth focus → focus', () => {
    let s = createPomodoro(c);
    const phases: string[] = [];
    for (let i = 0; i < 9; i++) {
      phases.push(s.phase);
      const t = runToEnd(s);
      expect(t.events).toHaveLength(1);
      expect(t.events[0].completed).toBe(true);
      s = t.state;
    }
    expect(phases).toEqual(['focus', 'short', 'focus', 'short', 'focus', 'short', 'focus', 'long', 'focus']);
    // The ninth iteration completed the first focus of the new cycle.
    expect(s.focusInCycle).toBe(1);
    expect(s.phase).toBe('short');
  });

  it('flags the focus completion that closes a cycle', () => {
    let s = createPomodoro(c, 'focus', 3);
    const t = runToEnd(s);
    expect(t.events[0].cycleComplete).toBe(true);
    expect(t.state.phase).toBe('long');
    s = createPomodoro(c, 'focus', 1);
    expect(runToEnd(s).events[0].cycleComplete).toBe(false);
  });

  it('waits after a phase unless auto-start is on', () => {
    const t = runToEnd(createPomodoro(c));
    expect(t.state.status).toBe('idle');
    expect(t.state.phase).toBe('short');
  });

  it('auto-starts chained phases from the scheduled end (no drift, sleep-safe)', () => {
    const auto = { ...c, autoStartBreaks: true, autoStartFocus: true };
    const s = startPomodoro(createPomodoro(auto), 0);
    // Sleep through focus (25) + short (5) and 2 minutes into the next focus.
    const t = tickPomodoro(s, auto, 32 * MINUTE);
    expect(t.events.map((e) => e.phase)).toEqual(['focus', 'short']);
    expect(t.events[1].endedAt).toBe(30 * MINUTE);
    expect(t.state.phase).toBe('focus');
    expect(t.state.status).toBe('running');
    expect(pomodoroRemaining(t.state, 32 * MINUTE)).toBe(23 * MINUTE);
  });

  it('pauses and resumes without losing time', () => {
    let s = startPomodoro(createPomodoro(c), 0);
    s = pausePomodoro(s, 10 * MINUTE);
    expect(pomodoroRemaining(s, 60 * MINUTE)).toBe(15 * MINUTE);
    s = startPomodoro(s, 100 * MINUTE);
    expect(s.endsAt).toBe(115 * MINUTE);
    const t = tickPomodoro(s, c, 115 * MINUTE);
    expect(t.events[0].activeMs).toBe(25 * MINUTE);
    expect(t.events[0].startedAt).toBe(0);
  });

  it('skips with an incomplete event and keeps momentum when running', () => {
    const s = startPomodoro(createPomodoro(c), 0);
    const t = skipPhase(s, c, 10 * MINUTE);
    expect(t.events[0]).toMatchObject({ phase: 'focus', completed: false, activeMs: 10 * MINUTE, next: 'short' });
    expect(t.state.phase).toBe('short');
    expect(t.state.status).toBe('running');
    const idleSkip = skipPhase(createPomodoro(c), c, 0);
    expect(idleSkip.state.status).toBe('idle');
  });

  it('restarts the current phase and keeps running state', () => {
    const s = startPomodoro(createPomodoro(c), 0);
    const r = restartPhase(s, c, 7 * MINUTE);
    expect(r.status).toBe('running');
    expect(r.endsAt).toBe(32 * MINUTE);
    expect(restartPhase(pausePomodoro(s, MINUTE), c, 0).status).toBe('idle');
  });

  it('selects a phase and applies new durations only before a phase starts', () => {
    const s = selectPhase(createPomodoro(c), c, 'long');
    expect(s.phase).toBe('long');
    expect(s.remainingMs).toBe(15 * MINUTE);
    const custom = { ...c, focusMs: 50 * MINUTE };
    expect(applyConfig(createPomodoro(c), custom).remainingMs).toBe(50 * MINUTE);
    const running = startPomodoro(createPomodoro(c), 0);
    expect(applyConfig(running, custom).endsAt).toBe(25 * MINUTE);
  });

  it('respects custom cycle lengths', () => {
    const two = { ...c, longEvery: 2 };
    let s = createPomodoro(two);
    const phases: string[] = [];
    for (let i = 0; i < 5; i++) {
      phases.push(s.phase);
      s = runToEnd(s, two).state;
    }
    expect(phases).toEqual(['focus', 'short', 'focus', 'long', 'focus']);
  });
});
