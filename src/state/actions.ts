/**
 * App-level actions shared by buttons, keyboard shortcuts and the tray menu.
 */
import { unlockAudio } from '../audio/sound';
import {
  enterMiniWindow,
  exitMiniWindow,
  isTauri,
  setAlwaysOnTop,
  setFullscreen,
} from '../platform/desktop';
import { pomodoro, pomodoroStore, stopwatch, stopwatchStore, timer, timerStore } from './engines';
import { getSettings, updateSettings, type ActionId } from './settings';
import { cycleMode, dismissCompletion, setMode, setPanel, showToast, togglePanel, uiStore, type Mode } from './ui';

/** The mode whose timer the run/reset actions control. */
export function controlledMode(): Mode {
  const { mode } = uiStore.getState();
  if (mode !== 'clock') return mode;
  // From the clock (or the tray) act on whatever is running.
  if (pomodoroStore.getState().pomo.status !== 'idle') return 'pomodoro';
  if (timerStore.getState().cd.status === 'running' || timerStore.getState().cd.status === 'paused') return 'timer';
  if (stopwatchStore.getState().sw.status !== 'idle') return 'stopwatch';
  return 'clock';
}

export function isRunning(mode: Mode): boolean {
  if (mode === 'stopwatch') return stopwatchStore.getState().sw.status === 'running';
  if (mode === 'timer') return timerStore.getState().cd.status === 'running';
  if (mode === 'pomodoro') return pomodoroStore.getState().pomo.status === 'running';
  return false;
}

export function toggleRun(mode: Mode = controlledMode()) {
  unlockAudio();
  dismissCompletion();
  const wasRunning = isRunning(mode);
  if (mode === 'stopwatch') stopwatch.toggle();
  else if (mode === 'timer') {
    if (timerStore.getState().cd.durationMs <= 0) {
      showToast('Set a duration first');
      return;
    }
    timer.toggle();
  } else if (mode === 'pomodoro') pomodoro.toggle();
  else return;
  if (!wasRunning && isRunning(mode) && getSettings().focus.enterFocusModeOnStart && (mode === 'timer' || mode === 'pomodoro')) {
    uiStore.setState({ focusMode: true });
  }
}

export function resetCurrent(mode: Mode = controlledMode()) {
  dismissCompletion();
  if (mode === 'stopwatch') stopwatch.reset();
  else if (mode === 'timer') timer.reset();
  else if (mode === 'pomodoro') pomodoro.restart();
}

export async function toggleFullscreen(force?: boolean) {
  const { fullscreen, mini } = uiStore.getState();
  if (mini) return;
  const next = force ?? !fullscreen;
  uiStore.setState({ fullscreen: next });
  await setFullscreen(next);
}

export async function setMini(on: boolean) {
  const st = uiStore.getState();
  if (st.mini === on) return;
  const s = getSettings();
  if (on) {
    uiStore.setState({ mini: true, panel: null, focusMode: false, ambient: false, fullscreen: false });
    const wide = st.mode === 'clock' ? s.desktop.miniShowSeconds : timerHasHours(st.mode);
    try {
      await enterMiniWindow({ alwaysOnTop: s.desktop.miniAlwaysOnTop, wide });
    } catch (e) {
      console.warn('mini mode failed', e);
    }
  } else {
    uiStore.setState({ mini: false });
    try {
      await exitMiniWindow({ alwaysOnTop: s.desktop.alwaysOnTop });
    } catch (e) {
      console.warn('exit mini failed', e);
    }
  }
}

function timerHasHours(mode: Mode) {
  if (mode === 'timer') return timerStore.getState().cd.durationMs >= 3_600_000;
  if (mode === 'pomodoro') return pomodoroStore.getState().pomo.phaseDurationMs >= 3_600_000;
  return false;
}

export async function togglePin() {
  const { mini } = uiStore.getState();
  const s = getSettings();
  if (mini) {
    const next = !s.desktop.miniAlwaysOnTop;
    updateSettings({ desktop: { miniAlwaysOnTop: next } });
    await setAlwaysOnTop(next);
    showToast(next ? 'Mini clock stays on top' : 'Mini clock no longer on top');
  } else {
    const next = !s.desktop.alwaysOnTop;
    updateSettings({ desktop: { alwaysOnTop: next } });
    await setAlwaysOnTop(next);
    showToast(next ? 'Always on top' : 'Always on top off');
  }
  if (!isTauri) showToast('Always on top works in the desktop app');
}

export function toggleFocusMode(force?: boolean) {
  const st = uiStore.getState();
  if (st.mini) return;
  const next = force ?? !st.focusMode;
  if (next && st.mode === 'clock') {
    // Focus mode is for timed work; pick Pomodoro if nothing is running.
    const target = controlledMode();
    setMode(target === 'clock' ? 'pomodoro' : target);
  }
  uiStore.setState({ focusMode: next, ambient: false, panel: null });
}

export function toggleAmbient(force?: boolean) {
  const st = uiStore.getState();
  if (st.mini) return;
  uiStore.setState({ ambient: force ?? !st.ambient, focusMode: false, panel: null });
}

export function toggleSeconds() {
  const s = getSettings();
  if (uiStore.getState().mini) {
    updateSettings({ desktop: { miniShowSeconds: !s.desktop.miniShowSeconds } });
    return;
  }
  updateSettings({ clock: { showSeconds: !s.clock.showSeconds } });
  showToast(s.clock.showSeconds ? 'Seconds hidden' : 'Seconds shown');
}

/** Escape: close the top-most layer. Returns true if something closed. */
export function escape(): boolean {
  const st = uiStore.getState();
  if (st.panel) {
    setPanel(null);
    return true;
  }
  if (st.completion) {
    dismissCompletion();
    return true;
  }
  if (st.focusMode) {
    uiStore.setState({ focusMode: false });
    return true;
  }
  if (st.ambient) {
    uiStore.setState({ ambient: false });
    return true;
  }
  if (st.fullscreen) {
    void toggleFullscreen(false);
    return true;
  }
  return false;
}

export function runAction(id: ActionId) {
  switch (id) {
    case 'toggleRun':
      return toggleRun();
    case 'reset':
      return resetCurrent();
    case 'lap':
      if (uiStore.getState().mode === 'stopwatch') stopwatch.lap();
      return;
    case 'fullscreen':
      return void toggleFullscreen();
    case 'mini':
      return void setMini(!uiStore.getState().mini);
    case 'nextMode':
      if (!uiStore.getState().focusMode) cycleMode(1);
      return;
    case 'toggleSeconds':
      return toggleSeconds();
    case 'focusMode':
      return toggleFocusMode();
    case 'ambient':
      return toggleAmbient();
    case 'pin':
      return void togglePin();
    case 'settings':
      return togglePanel('settings');
    case 'stats':
      return togglePanel('stats');
    case 'help':
      return togglePanel('shortcuts');
    case 'modeClock':
      return setMode('clock');
    case 'modeStopwatch':
      return setMode('stopwatch');
    case 'modeTimer':
      return setMode('timer');
    case 'modePomodoro':
      return setMode('pomodoro');
  }
}

export const ACTION_LABELS: Record<ActionId, string> = {
  toggleRun: 'Start / pause',
  reset: 'Reset (restart session in Pomodoro)',
  lap: 'Record lap',
  fullscreen: 'Toggle fullscreen',
  mini: 'Toggle mini clock',
  nextMode: 'Next mode',
  toggleSeconds: 'Show / hide seconds',
  focusMode: 'Focus mode',
  ambient: 'Ambient (screensaver) mode',
  pin: 'Always on top',
  settings: 'Settings',
  stats: 'Statistics & history',
  help: 'Keyboard shortcuts',
  modeClock: 'Clock',
  modeStopwatch: 'Stopwatch',
  modeTimer: 'Timer',
  modePomodoro: 'Pomodoro',
};
