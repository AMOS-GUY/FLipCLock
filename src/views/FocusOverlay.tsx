import { useState } from 'react';
import { IconButton } from '../components/ui/controls';
import { useIdle } from '../hooks/useLive';
import { toggleFocusMode } from '../state/actions';
import { pomodoro, usePomodoro, useTimer } from '../state/engines';
import { useUi } from '../state/ui';
import { StopwatchControls, StopwatchDisplay } from '../modes/StopwatchMode';
import { TimerControls, TimerDisplay, TimerProgress } from '../modes/TimerMode';
import { CycleDots, PhaseTag, PomodoroControls, PomodoroDisplay, PomodoroProgress, TodayLine } from '../modes/PomodoroMode';
import { Backdrop } from './Backdrop';

/**
 * Immersive focus mode: the timer fills the screen, everything else fades
 * away, and controls appear only when the pointer moves.
 */
export function FocusOverlay() {
  const mode = useUi((s) => s.mode);
  const completion = useUi((s) => s.completion);
  const [notesOpen, setNotesOpen] = useState(false);
  const idle = useIdle(3200, !notesOpen);
  const task = usePomodoro((s) => s.task);
  const notes = usePomodoro((s) => s.notes);
  const timerTitle = useTimer((s) => s.title);

  return (
    <div className="immersive" role="dialog" aria-modal="true" aria-label="Focus mode" data-idle={idle}>
      <Backdrop calm />
      <div className="immersive-inner">
        <div className="immersive-top">
          {mode === 'pomodoro' && <PhaseTag />}
          {mode === 'timer' && <span className="eyebrow">Timer</span>}
          {mode === 'stopwatch' && <span className="eyebrow">Stopwatch</span>}
          <div className="immersive-title">{mode === 'pomodoro' ? task : mode === 'timer' ? timerTitle : ''}</div>
        </div>
        <div className="immersive-clock">
          {mode === 'pomodoro' && <PomodoroDisplay heightRatio={0.72} />}
          {mode === 'timer' && <TimerDisplay heightRatio={0.72} />}
          {mode === 'stopwatch' && <StopwatchDisplay heightRatio={0.72} />}
        </div>
        <div className="immersive-bottom">
          {completion ? (
            <div className="focus-message" role="status">
              {completion.title}. <span style={{ color: 'var(--text-muted)' }}>{completion.body}</span>
            </div>
          ) : (
            <div style={{ minHeight: 24 }} />
          )}
          {mode === 'pomodoro' && <PomodoroProgress />}
          {mode === 'timer' && <TimerProgress />}
          <div className="chrome" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
            {mode === 'pomodoro' && <CycleDots />}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {mode === 'pomodoro' && <PomodoroControls compact />}
              {mode === 'timer' && <TimerControls />}
              {mode === 'stopwatch' && <StopwatchControls />}
              {mode === 'pomodoro' && (
                <IconButton icon="notes" label={notesOpen ? 'Hide session notes' : 'Session notes'} pressed={notesOpen} onClick={() => setNotesOpen((v) => !v)} />
              )}
              <IconButton icon="close" label="Exit focus mode" shortcut="Esc" onClick={() => toggleFocusMode(false)} />
            </div>
            {notesOpen && mode === 'pomodoro' && (
              <textarea
                className="notes-area"
                autoFocus
                placeholder="Notes for this session — saved to its history entry"
                aria-label="Session notes"
                value={notes}
                onChange={(e) => pomodoro.setNotes(e.target.value)}
              />
            )}
            {mode === 'pomodoro' && <TodayLine />}
          </div>
        </div>
      </div>
    </div>
  );
}
