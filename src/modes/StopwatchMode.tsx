import { FlipDisplay } from '../components/flip/FlipDisplay';
import { Button } from '../components/ui/controls';
import { formatPrecise } from '../core/duration';
import { lapRows } from '../core/stopwatch';
import { useSource } from '../hooks/useLive';
import { stopwatch, useStopwatch } from '../state/engines';
import { useSettings } from '../state/settings';
import { stopwatchCentisSource, stopwatchSource } from '../state/sources';

function Centis() {
  const cs = useSource(stopwatchCentisSource);
  return (
    <span className="centis" aria-hidden="true">
      .{cs}
    </span>
  );
}

export function StopwatchDisplay({ heightRatio, centis }: { heightRatio?: number; centis?: boolean }) {
  const layout = useSettings((s) => s.appearance.layout);
  const scale = useSettings((s) => s.clock.digitScale);
  const showCentis = useSettings((s) => s.focus.stopwatchCentis);
  const withCentis = (centis ?? true) && showCentis;
  return (
    <FlipDisplay
      source={stopwatchSource}
      layout={layout}
      label="Elapsed time"
      scale={scale}
      heightRatio={heightRatio}
      suffix={withCentis ? <Centis /> : undefined}
      suffixUnits={0.62}
    />
  );
}

export function StopwatchControls() {
  const status = useStopwatch((s) => s.sw.status);
  return (
    <div className="controls">
      {status !== 'idle' && (
        <Button variant="quiet" icon="reset" onClick={() => stopwatch.reset()} title="Reset (R)">
          Reset
        </Button>
      )}
      <Button variant="primary" icon={status === 'running' ? 'pause' : 'play'} onClick={() => stopwatch.toggle()} title="Start / pause (Space)">
        {status === 'running' ? 'Pause' : status === 'paused' ? 'Resume' : 'Start'}
      </Button>
      {status !== 'idle' && (
        <Button icon="lap" onClick={() => stopwatch.lap()} disabled={status !== 'running'} title="Lap (L)">
          Lap
        </Button>
      )}
    </div>
  );
}

function Laps() {
  const laps = useStopwatch((s) => s.sw.laps);
  if (!laps.length) return null;
  const rows = lapRows(laps);
  return (
    <>
      <div className="laps" role="table" aria-label="Laps">
        <div className="lap-row" role="row" style={{ color: 'var(--text-faint)', fontSize: 11, letterSpacing: '0.12em', textTransform: 'uppercase' }}>
          <span role="columnheader">Lap</span>
          <span role="columnheader">Split</span>
          <span role="columnheader">Total</span>
        </div>
        {rows.map((r) => (
          <div key={r.index} className={`lap-row${r.fastest ? ' fastest' : ''}${r.slowest ? ' slowest' : ''}`} role="row">
            <span role="cell">
              {String(r.index).padStart(2, '0')}
              {r.fastest && <span className="sr-only"> (fastest)</span>}
              {r.slowest && <span className="sr-only"> (slowest)</span>}
            </span>
            <span role="cell">{formatPrecise(r.lapMs)}</span>
            <span role="cell">{formatPrecise(r.totalMs)}</span>
          </div>
        ))}
      </div>
      <Button variant="quiet" className="small" onClick={() => stopwatch.clearLaps()}>
        Clear laps
      </Button>
    </>
  );
}

export function StopwatchMode() {
  const hasLaps = useStopwatch((s) => s.sw.laps.length > 0);
  return (
    <section className="mode" aria-label="Stopwatch">
      <div className="mode-header">
        <span className="eyebrow">Stopwatch</span>
      </div>
      <div className="mode-clock">
        <StopwatchDisplay heightRatio={hasLaps ? 0.6 : 0.64} />
      </div>
      <div className="mode-footer">
        <StopwatchControls />
        <Laps />
      </div>
    </section>
  );
}
