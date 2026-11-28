/**
 * The engine runner connects the pure timer engines to the outside world:
 * completion processing, history, sounds, notifications, warnings and the
 * native alert scheduler. It is the only place that reacts to time passing.
 */
import { countdownRemaining, tickCountdown } from '../core/countdown';
import { formatHuman } from '../core/duration';
import { pomodoroRemaining, tickPomodoro, type PhaseEvent, type PomodoroPhase } from '../core/pomodoro';
import { MIN_RECORD_MS, type SessionKind } from '../core/stats';
import { stopwatchElapsed } from '../core/stopwatch';
import { timeline } from '../core/timeline';
import { playSound, playWarning } from '../audio/sound';
import {
  cancelAlert,
  nativeAlerts,
  notify,
  onNativeAlert,
  scheduleAlert,
  setTrayStatus,
} from '../platform/desktop';
import {
  pomodoroStore,
  setPhaseEventHandler,
  setStopwatchEndHandler,
  setTimerAbandonHandler,
  stopwatchStore,
  timerStore,
} from './engines';
import { historyStore } from './history';
import { getSettings, pomodoroConfigFrom, settingsStore, type Settings } from './settings';
import { onTick, registerWaker, reschedule, untilCountdownChange, untilNextWallSecond } from './ticker';
import { showCompletion } from './ui';

const wall = (t: number | null) => (t === null ? Date.now() : timeline.toWall(t));

export function phaseName(phase: PomodoroPhase, s: Settings = getSettings()): string {
  return s.focus.names[phase] || (phase === 'focus' ? 'Focus' : phase === 'short' ? 'Short break' : 'Long break');
}

/* ---------------- messages ---------------- */

function timerMessage(): { title: string; body: string } {
  const { title, cd } = timerStore.getState();
  return {
    title: title ? `${title} — done` : 'Timer complete',
    body: `${formatHuman(cd.durationMs)} timer finished.`,
  };
}

function phaseMessage(phase: PomodoroPhase, next: PomodoroPhase): { title: string; body: string } {
  const s = getSettings();
  if (phase === 'focus') {
    return {
      title: `${phaseName('focus', s)} complete`,
      body: next === 'long' ? `Cycle finished. Enjoy a ${phaseName('long', s).toLowerCase()}.` : `Time for a ${phaseName('short', s).toLowerCase()}.`,
    };
  }
  return { title: `${phaseName(phase, s)} over`, body: `Ready to ${phaseName('focus', s).toLowerCase()}?` };
}

function nextPhaseAfter(phase: PomodoroPhase, focusInCycle: number, longEvery: number): PomodoroPhase {
  if (phase !== 'focus') return 'focus';
  return focusInCycle + 1 >= Math.max(1, longEvery) ? 'long' : 'short';
}

/* ---------------- alerting ---------------- */

function alert(msg: { title: string; body: string }) {
  const s = getSettings();
  if (s.notifications.sound) playSound(s.notifications.soundId, s.notifications.volume);
  // In the desktop app the Rust scheduler has already posted the notification.
  if (s.notifications.desktop && !nativeAlerts) notify(msg.title, msg.body);
  showCompletion(msg.title, msg.body);
}

/* ---------------- history ---------------- */

function record(kind: SessionKind, r: { title: string; startedAt: number | null; endedAt: number | null; plannedMs: number; actualMs: number; completed: boolean; countsAsFocus: boolean; notes?: string }) {
  if (!r.completed && r.actualMs < MIN_RECORD_MS) return;
  const endedAt = wall(r.endedAt);
  historyStore.getState().add({
    kind,
    title: r.title,
    startedAt: r.startedAt === null ? endedAt - r.actualMs : wall(r.startedAt),
    endedAt,
    plannedMs: r.plannedMs,
    actualMs: Math.max(0, Math.round(r.actualMs)),
    completed: r.completed,
    countsAsFocus: r.countsAsFocus,
    notes: r.notes || undefined,
  });
}

function handlePhaseEvents(events: PhaseEvent[], fromTick: boolean) {
  const { task, notes } = pomodoroStore.getState();
  for (const e of events) {
    record(e.phase, {
      title: e.phase === 'focus' ? task || phaseName('focus') : phaseName(e.phase),
      startedAt: e.startedAt,
      endedAt: e.endedAt,
      plannedMs: e.plannedMs,
      actualMs: e.completed ? e.plannedMs : e.activeMs,
      completed: e.completed,
      countsAsFocus: e.phase === 'focus',
      notes: e.phase === 'focus' ? notes : undefined,
    });
  }
  if (events.some((e) => e.phase === 'focus' && (e.completed || e.activeMs >= MIN_RECORD_MS))) {
    pomodoroStore.setState({ notes: '' });
  }
  const last = events[events.length - 1];
  if (fromTick && last?.completed) alert(phaseMessage(last.phase, last.next));
}

/* ---------------- tick processing ---------------- */

let pomoWarnedFor: number | null = null;

function warningDue(remaining: number, durationMs: number, s: Settings): boolean {
  if (!s.notifications.warning || !s.notifications.sound) return false;
  const w = s.notifications.warningSeconds * 1000;
  return remaining > 0 && remaining <= w && durationMs >= w * 2;
}

export function processTick(now: number) {
  const s = getSettings();

  // Countdown
  const ts = timerStore.getState();
  const tick = tickCountdown(ts.cd, now, ts.repeat);
  if (tick.completions > 0) {
    timerStore.setState({ cd: tick.state, warnedFor: null });
    const n = Math.min(tick.completions, 50);
    for (let i = 0; i < n; i++) {
      record('timer', {
        title: ts.title || 'Timer',
        startedAt: tick.completedAt === null ? null : tick.completedAt - ts.cd.durationMs * (n - i),
        endedAt: tick.completedAt === null ? null : tick.completedAt - ts.cd.durationMs * (n - 1 - i),
        plannedMs: ts.cd.durationMs,
        actualMs: ts.cd.durationMs,
        completed: true,
        countsAsFocus: ts.countsAsFocus,
      });
    }
    alert(timerMessage());
  } else if (ts.cd.status === 'running' && ts.cd.endsAt !== ts.warnedFor) {
    if (warningDue(countdownRemaining(ts.cd, now), ts.cd.durationMs, s)) {
      timerStore.setState({ warnedFor: ts.cd.endsAt });
      playWarning(s.notifications.volume);
    }
  }

  // Pomodoro
  const { pomo } = pomodoroStore.getState();
  const pt = tickPomodoro(pomo, pomodoroConfigFrom(s), now);
  if (pt.events.length) {
    pomodoroStore.setState({ pomo: pt.state });
    handlePhaseEvents(pt.events, true);
  } else if (pomo.status === 'running' && pomo.endsAt !== pomoWarnedFor) {
    if (warningDue(pomodoroRemaining(pomo, now), pomo.phaseDurationMs, s)) {
      pomoWarnedFor = pomo.endsAt;
      playWarning(s.notifications.volume);
    }
  }
}

/* ---------------- native alert sync ---------------- */

let lastTimerKey = '';
let lastPomoKey = '';

function syncAlerts() {
  const s = getSettings();
  const desktop = s.notifications.desktop;

  const { cd } = timerStore.getState();
  const tKey = cd.status === 'running' ? `${cd.endsAt}|${desktop}` : 'off';
  if (tKey !== lastTimerKey) {
    lastTimerKey = tKey;
    if (cd.status === 'running' && cd.endsAt !== null) {
      const m = timerMessage();
      scheduleAlert('timer', timeline.toWall(cd.endsAt), m.title, m.body, desktop);
    } else cancelAlert('timer');
  }

  const { pomo } = pomodoroStore.getState();
  const pKey = pomo.status === 'running' ? `${pomo.endsAt}|${desktop}|${pomo.phase}` : 'off';
  if (pKey !== lastPomoKey) {
    lastPomoKey = pKey;
    if (pomo.status === 'running' && pomo.endsAt !== null) {
      const m = phaseMessage(pomo.phase, nextPhaseAfter(pomo.phase, pomo.focusInCycle, s.focus.longEvery));
      scheduleAlert('pomodoro', timeline.toWall(pomo.endsAt), m.title, m.body, desktop);
    } else cancelAlert('pomodoro');
  }
}

function syncTray() {
  const { cd, title } = timerStore.getState();
  const { pomo } = pomodoroStore.getState();
  const { sw } = stopwatchStore.getState();
  const parts: string[] = [];
  if (pomo.status === 'running') parts.push(`${phaseName(pomo.phase)} in progress`);
  if (cd.status === 'running') parts.push(`${title || 'Timer'} running`);
  if (sw.status === 'running') parts.push('Stopwatch running');
  setTrayStatus(parts.length ? `FLIP — ${parts.join(' · ')}` : 'FLIP');
}

/* ---------------- start ---------------- */

export function startRunner(): () => void {
  setStopwatchEndHandler((elapsedMs, sessionStart) => {
    record('stopwatch', {
      title: 'Stopwatch',
      startedAt: null,
      endedAt: null,
      plannedMs: 0,
      actualMs: elapsedMs,
      completed: elapsedMs >= MIN_RECORD_MS,
      countsAsFocus: false,
    });
    void sessionStart;
  });
  setTimerAbandonHandler((info) => {
    const { title, countsAsFocus } = timerStore.getState();
    record('timer', {
      title: title || 'Timer',
      startedAt: info.startedAt,
      endedAt: null,
      plannedMs: info.plannedMs,
      actualMs: info.actualMs,
      completed: false,
      countsAsFocus,
    });
  });
  setPhaseEventHandler((events) => handlePhaseEvents(events, false));

  const offs: (() => void)[] = [];
  offs.push(onTick((t) => processTick(t.now)));
  offs.push(onNativeAlert(() => processTick(timeline.now())));

  // Display wakers: sleep exactly until the next visible change.
  offs.push(registerWaker(untilNextWallSecond));
  offs.push(
    registerWaker((t) => {
      const { cd } = timerStore.getState();
      return cd.status === 'running' ? untilCountdownChange(countdownRemaining(cd, t.now)) : null;
    }),
  );
  offs.push(
    registerWaker((t) => {
      const { pomo } = pomodoroStore.getState();
      return pomo.status === 'running' ? untilCountdownChange(pomodoroRemaining(pomo, t.now)) : null;
    }),
  );
  offs.push(
    registerWaker((t) => {
      const { sw } = stopwatchStore.getState();
      if (sw.status !== 'running') return null;
      if (getSettings().focus.stopwatchCentis) return 0;
      return 1000 - (stopwatchElapsed(sw, t.now) % 1000);
    }),
  );

  // Catch up on anything that completed while the app was closed.
  processTick(timeline.now());

  syncAlerts();
  syncTray();
  // State changes (start/pause/…) change when the next visible update is due.
  const onEngineChange = () => {
    syncAlerts();
    syncTray();
    reschedule();
  };
  offs.push(timerStore.subscribe(onEngineChange));
  offs.push(pomodoroStore.subscribe(onEngineChange));
  offs.push(stopwatchStore.subscribe(() => { syncTray(); reschedule(); }));
  offs.push(settingsStore.subscribe((st, prev) => {
    if (st.settings.notifications !== prev.settings.notifications || st.settings.focus.names !== prev.settings.focus.names) {
      lastTimerKey = '';
      lastPomoKey = '';
      syncAlerts();
    }
  }));
  return () => offs.forEach((o) => o());
}
