import { FlipDisplay } from '../components/flip/FlipDisplay';
import { Button, IconButton, Segmented } from '../components/ui/controls';
import { formatHuman } from '../core/duration';
import { pomodoroProgress, type PomodoroPhase } from '../core/pomodoro';
import { formatGoal } from '../core/stats';
import { useProgressRef } from '../hooks/useLive';
import { useToday } from '../hooks/useToday';
import { toggleFocusMode, toggleRun } from '../state/actions';
import { pomodoro, pomodoroStore, usePomodoro } from '../state/engines';
import { useSettings } from '../state/settings';
import { pomodoroSource } from '../state/sources';

export function PomodoroDisplay({ heightRatio }: { heightRatio?: number }) {
  const layout = useSettings((s) => s.appearance.layout);
  const scale = useSettings((s) => s.clock.digitScale);
  return <FlipDisplay source={pomodoroSource} layout={layout} label="Session time remaining" scale={scale} heightRatio={heightRatio} />;
}

export function PomodoroProgress() {
  const ref = useProgressRef<HTMLSpanElement>((t) => pomodoroProgress(pomodoroStore.getState().pomo, t.now));
  return (
    <div className="progress-hair" aria-hidden="true">
      <span ref={ref} />
    </div>
  );
}

export function CycleDots() {
  const focusInCycle = usePomodoro((s) => s.pomo.focusInCycle);
  const phase = usePomodoro((s) => s.pomo.phase);
  const longEvery = useSettings((s) => s.focus.longEvery);
  const done = phase === 'long' ? longEvery : focusInCycle;
  return (
    <div className="cycle-dots" role="img" aria-label={`${done} of ${longEvery} focus sessions completed in this cycle`}>
      {Array.from({ length: longEvery }, (_, i) => (
        <span key={i} className={`${i < done ? 'done' : ''}${i === done && phase === 'focus' ? ' current' : ''}`} />
      ))}
    </div>
  );
}

export function PhaseTag() {
  const phase = usePomodoro((s) => s.pomo.phase);
  const names = useSettings((s) => s.focus.names);
  return <span className="phase-tag">{names[phase]}</span>;
}

export function PomodoroControls({ compact }: { compact?: boolean }) {
  const status = usePomodoro((s) => s.pomo.status);
  const started = usePomodoro((s) => s.pomo.phaseStartedAt !== null);
  return (
    <div className="controls">
      <Button variant="quiet" icon="reset" onClick={() => pomodoro.restart()} disabled={!started} title="Restart this session (R)">
        {compact ? undefined : 'Restart'}
      </Button>
      <Button variant="primary" icon={status === 'running' ? 'pause' : 'play'} onClick={() => toggleRun('pomodoro')} title="Start / pause (Space)">
        {status === 'running' ? 'Pause' : started ? 'Resume' : 'Start'}
      </Button>
      <Button variant="quiet" icon="skip" onClick={() => pomodoro.skip()} title="Skip to the next session">
        {compact ? undefined : 'Skip'}
      </Button>
    </div>
  );
}

export function TodayLine() {
  const { summary, goal, progress, streak } = useToday();
  return (
    <div className="today-line">
      <span>
        {summary.focusSessions} session{summary.focusSessions === 1 ? '' : 's'} · {formatHuman(summary.focusMs)} today
      </span>
      {goal.value > 0 && (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }} title={`Daily goal: ${formatGoal(goal)}`}>
          <span className="goal-meter" role="progressbar" aria-label="Daily goal" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
            <span style={{ width: `${progress * 100}%` }} />
          </span>
          {Math.round(progress * 100)}%
        </span>
      )}
      {streak > 1 && <span>{streak}-day streak</span>}
    </div>
  );
}

export function PomodoroMode() {
  const phase = usePomodoro((s) => s.pomo.phase);
  const task = usePomodoro((s) => s.task);
  const names = useSettings((s) => s.focus.names);
  const options: { value: PomodoroPhase; label: string }[] = [
    { value: 'focus', label: names.focus },
    { value: 'short', label: names.short },
    { value: 'long', label: names.long },
  ];
  return (
    <section className="mode" aria-label="Pomodoro">
      <div className="mode-header">
        <Segmented small label="Session type" options={options} value={phase} onChange={(p) => pomodoro.select(p)} />
      </div>
      <div className="mode-clock">
        <PomodoroDisplay heightRatio={0.6} />
        <PomodoroProgress />
      </div>
      <div className="mode-footer">
        <input
          className="title-input"
          value={task}
          placeholder="Current task (optional)"
          aria-label="Current task"
          maxLength={100}
          onChange={(e) => pomodoro.setTask(e.target.value)}
        />
        <CycleDots />
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <PomodoroControls />
          <IconButton icon="focus" label="Enter focus mode" shortcut="Z" onClick={() => toggleFocusMode(true)} />
        </div>
        <TodayLine />
      </div>
    </section>
  );
}
