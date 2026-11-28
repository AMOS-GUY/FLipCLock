import { useState } from 'react';
import { FlipDisplay } from '../components/flip/FlipDisplay';
import { Button } from '../components/ui/controls';
import { Icon } from '../components/ui/Icon';
import { countdownProgress } from '../core/countdown';
import { composeDuration, formatHuman, MINUTE, splitDuration } from '../core/duration';
import { useProgressRef } from '../hooks/useLive';
import { toggleRun } from '../state/actions';
import { timer, timerStore, useTimer } from '../state/engines';
import { useSettings } from '../state/settings';
import { countdownSource } from '../state/sources';

export const QUICK_PRESETS = [1, 5, 10, 15, 25, 30, 45, 60, 90];

export function TimerDisplay({ heightRatio }: { heightRatio?: number }) {
  const layout = useSettings((s) => s.appearance.layout);
  const scale = useSettings((s) => s.clock.digitScale);
  return <FlipDisplay source={countdownSource} layout={layout} label="Time remaining" scale={scale} heightRatio={heightRatio} />;
}

export function TimerProgress() {
  const ref = useProgressRef<HTMLSpanElement>((t) => countdownProgress(timerStore.getState().cd, t.now));
  return (
    <div className="progress-hair" aria-hidden="true">
      <span ref={ref} />
    </div>
  );
}

function DurationField({ label, name, value, max, onCommit }: { label: string; name: string; value: number; max: number; onCommit: (v: number) => void }) {
  const [draft, setDraft] = useState(String(value).padStart(2, '0'));
  const [last, setLast] = useState(value);
  if (last !== value) {
    setLast(value);
    setDraft(String(value).padStart(2, '0'));
  }
  const id = `dur-${label}`;
  const commit = () => {
    const n = Math.min(max, Math.max(0, Math.floor(Number(draft) || 0)));
    setDraft(String(n).padStart(2, '0'));
    if (n !== value) onCommit(n);
  };
  return (
    <div className="duration-field">
      <input
        id={id}
        aria-label={name}
        type="number"
        inputMode="numeric"
        min={0}
        max={max}
        value={draft}
        onChange={(e) => setDraft(e.target.value.slice(0, 2))}
        onBlur={commit}
        onFocus={(e) => e.target.select()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commit();
            (e.target as HTMLInputElement).blur();
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const n = (Number(draft) || 0) + (e.key === 'ArrowUp' ? 1 : -1);
            const v = (n + max + 1) % (max + 1);
            setDraft(String(v).padStart(2, '0'));
            onCommit(v);
          }
        }}
      />
      <label htmlFor={id} aria-hidden="true">{label}</label>
    </div>
  );
}

function DurationEditor() {
  const durationMs = useTimer((s) => s.cd.durationMs);
  const p = splitDuration(durationMs);
  const set = (h: number, m: number, s: number) => timer.setDuration(composeDuration(h, m, s));
  return (
    <div className="duration-editor" role="group" aria-label="Timer duration">
      <DurationField label="hours" name="Hours" value={p.hours} max={99} onCommit={(v) => set(v, p.minutes, p.seconds)} />
      <span className="duration-colon">:</span>
      <DurationField label="min" name="Minutes" value={p.minutes} max={59} onCommit={(v) => set(p.hours, v, p.seconds)} />
      <span className="duration-colon">:</span>
      <DurationField label="sec" name="Seconds" value={p.seconds} max={59} onCommit={(v) => set(p.hours, p.minutes, v)} />
    </div>
  );
}

function Presets() {
  const durationMs = useTimer((s) => s.cd.durationMs);
  const presets = useTimer((s) => s.presets);
  const title = useTimer((s) => s.title);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  return (
    <>
      <div className="chips" role="group" aria-label="Quick durations">
        {QUICK_PRESETS.map((m) => (
          <button
            key={m}
            type="button"
            className="chip"
            aria-pressed={durationMs === m * MINUTE}
            onClick={() => timer.setDuration(m * MINUTE)}
          >
            {m < 60 ? `${m}m` : m === 60 ? '1h' : '1h 30m'}
          </button>
        ))}
      </div>
      <div className="chips" role="group" aria-label="Saved timers">
        {presets.map((p) => (
          <span key={p.id} className="chip" aria-pressed={durationMs === p.durationMs && title === p.name}>
            <button type="button" onClick={() => timer.usePreset(p)} style={{ color: 'inherit' }} title={`Use ${p.name}`}>
              {p.name} · {formatHuman(p.durationMs)}
            </button>
            <button type="button" className="chip-x" aria-label={`Delete ${p.name}`} onClick={() => timer.deletePreset(p.id)}>
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                <path d="M2 2l6 6M8 2L2 8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
            </button>
          </span>
        ))}
        {naming ? (
          <form
            className="chip"
            onSubmit={(e) => {
              e.preventDefault();
              timer.savePreset(name || title);
              setNaming(false);
              setName('');
            }}
          >
            <input
              autoFocus
              aria-label="Preset name"
              placeholder="Preset name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => !name && setNaming(false)}
              style={{ background: 'transparent', border: 0, outline: 'none', width: 110 }}
            />
            <button type="submit" className="chip-x" aria-label="Save preset">
              <Icon name="check" />
            </button>
          </form>
        ) : (
          <button type="button" className="chip" onClick={() => { setName(title); setNaming(true); }} disabled={durationMs <= 0}>
            + Save {formatHuman(durationMs)}
          </button>
        )}
      </div>
    </>
  );
}

export function TimerControls() {
  const status = useTimer((s) => s.cd.status);
  const durationMs = useTimer((s) => s.cd.durationMs);
  if (status === 'finished') {
    return (
      <div className="controls">
        <Button variant="quiet" icon="reset" onClick={() => timer.reset()}>
          Reset
        </Button>
        <Button variant="primary" icon="reset" onClick={() => timer.restart()}>
          Restart
        </Button>
        <Button onClick={() => timer.adjust(MINUTE)} icon="plus">
          1 min
        </Button>
      </div>
    );
  }
  return (
    <div className="controls">
      {status !== 'idle' && (
        <Button variant="quiet" icon="reset" onClick={() => timer.reset()} title="Reset (R)">
          Reset
        </Button>
      )}
      <Button
        variant="primary"
        icon={status === 'running' ? 'pause' : 'play'}
        onClick={() => toggleRun('timer')}
        disabled={durationMs <= 0}
        title="Start / pause (Space)"
      >
        {status === 'running' ? 'Pause' : status === 'paused' ? 'Resume' : 'Start'}
      </Button>
      {status !== 'idle' && (
        <>
          <Button onClick={() => timer.restart()} title="Restart from the full duration">
            Restart
          </Button>
          <Button className="round" onClick={() => timer.adjust(MINUTE)} icon="plus" label="Add one minute" title="Add one minute" />
        </>
      )}
    </div>
  );
}

function Options() {
  const repeat = useTimer((s) => s.repeat);
  const focus = useTimer((s) => s.countsAsFocus);
  return (
    <div className="chips">
      <button type="button" className="chip" aria-pressed={repeat} onClick={() => timer.setRepeat(!repeat)}>
        Repeat
      </button>
      <button type="button" className="chip" aria-pressed={focus} onClick={() => timer.setCountsAsFocus(!focus)} title="Count this timer toward focus statistics and the daily goal">
        Counts as focus
      </button>
    </div>
  );
}

export function TimerMode() {
  const status = useTimer((s) => s.cd.status);
  const title = useTimer((s) => s.title);
  const repeat = useTimer((s) => s.repeat);
  const idle = status === 'idle';
  return (
    <section className="mode" aria-label="Timer">
      <div className="mode-header">
        <input
          className="title-input"
          value={title}
          placeholder="What is this timer for?"
          aria-label="Timer title"
          maxLength={80}
          onChange={(e) => timer.setTitle(e.target.value)}
        />
      </div>
      <div className="mode-clock">
        <TimerDisplay heightRatio={idle ? 0.56 : 0.64} />
        {!idle && <TimerProgress />}
      </div>
      <div className="mode-footer">
        {status === 'finished' && <div className="caption" role="status">Time&rsquo;s up{title ? ` — ${title}` : ''}</div>}
        {status === 'paused' && <div className="caption-sub">Paused</div>}
        {status === 'running' && repeat && <div className="caption-sub">Repeats when finished</div>}
        {idle && (
          <>
            <Presets />
            <div style={{ display: 'flex', gap: 22, alignItems: 'flex-end', flexWrap: 'wrap', justifyContent: 'center' }}>
              <DurationEditor />
              <Options />
            </div>
          </>
        )}
        <TimerControls />
      </div>
    </section>
  );
}
