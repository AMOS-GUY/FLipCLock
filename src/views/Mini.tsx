import type { PointerEvent } from 'react';
import { IconButton } from '../components/ui/controls';
import { countdownProgress } from '../core/countdown';
import { pomodoroProgress } from '../core/pomodoro';
import { useProgressRef } from '../hooks/useLive';
import { isRunning, setMini, togglePin, toggleRun } from '../state/actions';
import { pomodoroStore, timerStore, usePomodoro, useStopwatch, useTimer } from '../state/engines';
import { useSettings } from '../state/settings';
import { startWindowDrag } from '../platform/desktop';
import { useUi } from '../state/ui';
import { LiveClock } from '../modes/ClockMode';
import { PomodoroDisplay } from '../modes/PomodoroMode';
import { StopwatchDisplay } from '../modes/StopwatchMode';
import { TimerDisplay } from '../modes/TimerMode';

function MiniProgress({ mode }: { mode: 'timer' | 'pomodoro' }) {
  const ref = useProgressRef<HTMLSpanElement>((t) =>
    mode === 'timer' ? countdownProgress(timerStore.getState().cd, t.now) : pomodoroProgress(pomodoroStore.getState().pomo, t.now),
  );
  return (
    <div className="mini-progress" aria-hidden="true">
      <span ref={ref} />
    </div>
  );
}

/**
 * Compact floating clock. In the desktop app the window itself shrinks,
 * loses its decorations and (optionally) stays on top; the whole surface is
 * a drag handle.
 */
export function Mini() {
  const mode = useUi((s) => s.mode);
  const pinned = useSettings((s) => s.desktop.miniAlwaysOnTop);
  const showSeconds = useSettings((s) => s.desktop.miniShowSeconds);
  const phase = usePomodoro((s) => s.pomo.phase);
  const names = useSettings((s) => s.focus.names);
  // Subscribe so the play/pause icon updates.
  useTimer((s) => s.cd.status);
  usePomodoro((s) => s.pomo.status);
  useStopwatch((s) => s.sw.status);
  const running = isRunning(mode);

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button')) return;
    startWindowDrag();
  };

  return (
    <div className="mini" onPointerDown={onPointerDown} onDoubleClick={() => void setMini(false)} data-tauri-drag-region>
      {mode === 'pomodoro' && <div className="mini-label">{names[phase]}</div>}
      <div className="mini-clock">
        {mode === 'clock' && <LiveClock heightRatio={0.92} scale={0.94} showSeconds={showSeconds} />}
        {mode === 'timer' && <TimerDisplay heightRatio={0.92} />}
        {mode === 'pomodoro' && <PomodoroDisplay heightRatio={0.92} />}
        {mode === 'stopwatch' && <StopwatchDisplay heightRatio={0.92} centis={false} />}
      </div>
      {(mode === 'timer' || mode === 'pomodoro') && <MiniProgress mode={mode} />}
      <div className="mini-bar">
        {mode !== 'clock' && <IconButton icon={running ? 'pause' : 'play'} label={running ? 'Pause' : 'Start'} onClick={() => toggleRun(mode)} />}
        <IconButton icon="pin" label="Keep on top" pressed={pinned} onClick={() => void togglePin()} />
        <IconButton icon="expand" label="Back to full window" onClick={() => void setMini(false)} />
      </div>
    </div>
  );
}
