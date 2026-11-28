import { useMemo } from 'react';
import { FlipDisplay } from '../components/flip/FlipDisplay';
import { formatDateLine, timeZoneLabel } from '../core/clockFormat';
import { useTick } from '../hooks/useLive';
import { clockSource, periodSource } from '../state/sources';
import { resolvedTimeZone, useSettings } from '../state/settings';

export function DateLine({ className }: { className?: string }) {
  const showDate = useSettings((s) => s.clock.showDate);
  const showWeekday = useSettings((s) => s.clock.showWeekday);
  const showZone = useSettings((s) => s.clock.showTimeZone);
  const tz = useSettings(resolvedTimeZone);
  // Only re-renders when the formatted text changes (once a day / zone change).
  const text = useTick((t) => formatDateLine(new Date(t.wall), { showDate, showWeekday, timeZone: tz }));
  const zone = useTick((t) => (showZone ? timeZoneLabel(new Date(t.wall), tz) : ''));
  if (!text && !zone) return null;
  return (
    <div className={className ?? 'date-line'}>
      {text}
      {text && zone && <span aria-hidden="true"> · </span>}
      {zone && <span style={{ color: 'var(--text-faint)' }}>{zone}</span>}
    </div>
  );
}

export function LiveClock({ heightRatio, scale, showSeconds }: { heightRatio?: number; scale?: number; showSeconds?: boolean }) {
  const layout = useSettings((s) => s.appearance.layout);
  const digitScale = useSettings((s) => s.clock.digitScale);
  const source = useMemo(() => clockSource(showSeconds === undefined ? undefined : () => showSeconds), [showSeconds]);
  return (
    <FlipDisplay
      source={source}
      periodSource={periodSource}
      layout={layout}
      label="Current time"
      scale={scale ?? digitScale}
      heightRatio={heightRatio}
    />
  );
}

export function ClockMode() {
  return (
    <section className="mode" aria-label="Clock">
      <div className="mode-header" />
      <div className="mode-clock">
        <LiveClock heightRatio={0.66} />
      </div>
      <div className="mode-footer" style={{ minHeight: 64 }}>
        <DateLine />
      </div>
    </section>
  );
}
