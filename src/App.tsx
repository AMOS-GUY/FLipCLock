import { useEffect, useMemo, useState } from 'react';
import { FlipMotionContext, type FlipMotion } from './components/flip/FlipCard';
import { Button } from './components/ui/controls';
import { playFlip, unlockAudio } from './audio/sound';
import { useIdle } from './hooks/useLive';
import { useShortcuts } from './hooks/useShortcuts';
import { ClockMode } from './modes/ClockMode';
import { PomodoroMode } from './modes/PomodoroMode';
import { StopwatchMode } from './modes/StopwatchMode';
import { TimerMode } from './modes/TimerMode';
import {
  isTauri,
  onTrayAction,
  rememberWindowSize,
  restoreWindowSize,
  setAlwaysOnTop,
  setCloseToTray,
  watchFullscreen,
} from './platform/desktop';
import { setMini, toggleFocusMode, togglePin, toggleRun } from './state/actions';
import { usePomodoro } from './state/engines';
import { startRunner } from './state/runner';
import { getSettings, settingsStore, useSettings, type Settings } from './state/settings';
import { startTicker, stopTicker } from './state/ticker';
import { dismissCompletion, setPanel, uiStore, useUi } from './state/ui';
import { applyTheme } from './themes/themes';
import { Ambient } from './views/Ambient';
import { Backdrop, initBackgroundImage } from './views/Backdrop';
import { FocusOverlay } from './views/FocusOverlay';
import { Mini } from './views/Mini';
import { SettingsPanel, type SettingsSection } from './views/SettingsPanel';
import { Sheet } from './views/Sheet';
import { ShortcutsPanel } from './views/ShortcutsPanel';
import { StatsPanel } from './views/StatsPanel';
import { Topbar } from './views/Topbar';

const INTENSITY = {
  subtle: { bounce: 0, shade: 0.26 },
  natural: { bounce: 6, shade: 0.42 },
  dramatic: { bounce: 12, shade: 0.6 },
} as const;

/** Base flip duration; capped so a seconds card always finishes within its second. */
export function flipDuration(speed: number): number {
  return Math.round(Math.min(860, Math.max(300, 600 / speed)));
}

function useReducedMotion(pref: Settings['animation']['motion']): boolean {
  const query = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const [system, setSystem] = useState(() => query?.matches ?? false);
  useEffect(() => {
    if (!query) return;
    const h = () => setSystem(query.matches);
    query.addEventListener?.('change', h);
    return () => query.removeEventListener?.('change', h);
  }, [query]);
  return pref === 'reduce' || (pref === 'system' && system);
}

/** One-time startup: engines, ticker, native integration. */
function useBoot() {
  useEffect(() => {
    startTicker();
    const stopRunner = startRunner();
    void initBackgroundImage();

    const unlock = () => unlockAudio();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });

    const offs: (() => void)[] = [];
    const s = getSettings();
    if (isTauri) {
      void restoreWindowSize();
      void setAlwaysOnTop(s.desktop.alwaysOnTop);
      void setCloseToTray(s.desktop.closeToTray);
      offs.push(rememberWindowSize(() => !uiStore.getState().mini));
      offs.push(
        onTrayAction((a) => {
          if (a === 'toggle') toggleRun();
          else if (a === 'mini') void setMini(!uiStore.getState().mini);
          else if (a === 'pin') void togglePin();
          else if (a === 'focus') toggleFocusMode(true);
        }),
      );
    }
    offs.push(
      watchFullscreen((on) => {
        if (uiStore.getState().fullscreen !== on) uiStore.setState({ fullscreen: on });
      }),
    );
    return () => {
      stopTicker();
      stopRunner();
      offs.forEach((o) => o());
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);
}

function Completion() {
  const c = useUi((s) => s.completion);
  if (!c) return null;
  return (
    <div className="completion" role="status" aria-live="polite">
      <div>
        <strong>{c.title}</strong>
        <span>{c.body}</span>
      </div>
      <Button className="small" onClick={dismissCompletion}>
        OK
      </Button>
    </div>
  );
}

function Toast() {
  const t = useUi((s) => s.toast);
  if (!t) return null;
  return (
    <div className="toast" role="status" aria-live="polite" key={t.id}>
      {t.text}
    </div>
  );
}

export function App() {
  const settings = useSettings((s) => s);
  const mode = useUi((s) => s.mode);
  const panel = useUi((s) => s.panel);
  const focusMode = useUi((s) => s.focusMode);
  const ambient = useUi((s) => s.ambient);
  const mini = useUi((s) => s.mini);
  const phase = usePomodoro((s) => s.pomo.phase);
  const [section, setSection] = useState<SettingsSection>('clock');
  const reduced = useReducedMotion(settings.animation.motion);

  useBoot();
  useShortcuts();

  // Theme + motion tokens live on :root so every surface updates together.
  useEffect(() => {
    applyTheme(settings);
  }, [settings]);

  const ms = flipDuration(settings.animation.speed);
  const intensity = INTENSITY[settings.animation.intensity];
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.motion = reduced ? 'reduce' : 'full';
    root.style.setProperty('--flip-ms', `${ms}ms`);
    root.style.setProperty('--flip-bounce', String(intensity.bounce));
    root.style.setProperty('--flip-shade', String(intensity.shade));
  }, [reduced, ms, intensity]);

  const motion = useMemo<FlipMotion>(() => {
    let last = 0;
    return {
      enabled: settings.animation.enabled && !reduced,
      ms,
      onFlip: settings.animation.flipSound
        ? () => {
            // Many cards can flip in the same frame (09:59 → 10:00): click once.
            const now = performance.now();
            if (now - last < 60) return;
            last = now;
            playFlip(settingsStore.getState().settings.notifications.volume);
          }
        : undefined,
    };
  }, [settings.animation.enabled, settings.animation.flipSound, reduced, ms]);

  const chromeIdle = useIdle(4500, settings.appearance.autoHideControls && !panel && !mini && !focusMode && !ambient);

  if (mini) {
    return (
      <FlipMotionContext.Provider value={motion}>
        <div className="app" data-phase={mode === 'pomodoro' ? phase : undefined}>
          <Mini />
          <Toast />
        </div>
      </FlipMotionContext.Provider>
    );
  }

  return (
    <FlipMotionContext.Provider value={motion}>
      <div className="app" data-chrome={chromeIdle ? 'hidden' : 'visible'} data-phase={mode === 'pomodoro' ? phase : undefined}>
        <Backdrop />
        <Topbar />
        <main className="stage-area" key={mode}>
          {mode === 'clock' && <ClockMode />}
          {mode === 'stopwatch' && <StopwatchMode />}
          {mode === 'timer' && <TimerMode />}
          {mode === 'pomodoro' && <PomodoroMode />}
        </main>
        {!focusMode && <Completion />}
        {focusMode && <FocusOverlay />}
        {ambient && <Ambient />}
        {panel === 'settings' && (
          <Sheet title="Settings" onClose={() => setPanel(null)}>
            <SettingsPanel section={section} onSection={setSection} />
          </Sheet>
        )}
        {panel === 'stats' && (
          <Sheet title="Focus statistics" onClose={() => setPanel(null)}>
            <StatsPanel />
          </Sheet>
        )}
        {panel === 'shortcuts' && (
          <Sheet title="Keyboard shortcuts" onClose={() => setPanel(null)}>
            <ShortcutsPanel />
          </Sheet>
        )}
        <Toast />
      </div>
    </FlipMotionContext.Provider>
  );
}
