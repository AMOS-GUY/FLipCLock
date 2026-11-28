import { useLayoutEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react';
import type { TextSource } from '../../state/sources';
import type { CardLayout } from '../../state/settings';
import { FlipCard } from './FlipCard';

/** Geometry in units of card height. Keep in sync with flip.css. */
export const GEOMETRY = {
  splitWidth: 0.7,
  pairedWidth: (chars: number) => 0.18 + 0.52 * chars,
  cardGap: 0.05,
  separator: 0.34,
  period: 0.36 + 0.1,
};

interface Group {
  start: number;
  end: number;
}

/** Split "09:41:07" into character groups between colons. */
export function groupsOf(shape: string): Group[] {
  const groups: Group[] = [];
  let start = 0;
  for (let i = 0; i <= shape.length; i++) {
    if (i === shape.length || shape[i] === ':') {
      if (i > start) groups.push({ start, end: i });
      start = i + 1;
    }
  }
  return groups;
}

export function displayUnits(groups: Group[], layout: CardLayout, hasPeriod: boolean): number {
  let units = 0;
  for (const g of groups) {
    const n = g.end - g.start;
    units += layout === 'paired' ? GEOMETRY.pairedWidth(n) : n * GEOMETRY.splitWidth + (n - 1) * GEOMETRY.cardGap;
  }
  units += Math.max(0, groups.length - 1) * GEOMETRY.separator;
  if (hasPeriod) units += GEOMETRY.period;
  return units;
}

export interface FlipDisplayProps {
  source: TextSource;
  periodSource?: TextSource;
  layout: CardLayout;
  /** Accessible name, e.g. "Current time". */
  label: string;
  /** Fraction of the available width the display may use (0–1). */
  scale?: number;
  /** Max card height as a fraction of the available height. */
  heightRatio?: number;
  /** Upper bound for card height in px. */
  maxHeight?: number;
  className?: string;
  /** Small trailing element (e.g. stopwatch hundredths) and its width in card heights. */
  suffix?: ReactNode;
  suffixUnits?: number;
}

/**
 * Lays out flip cards for a text source and sizes them to fit the element it
 * is placed in. The card height is written straight to a CSS variable from a
 * ResizeObserver, so resizing never re-renders React.
 */
export function FlipDisplay({ source, periodSource, layout, label, scale = 0.86, heightRatio = 0.62, maxHeight = 520, className, suffix, suffixUnits = 0 }: FlipDisplayProps) {
  const shape = useSyncExternalStore(
    source.subscribe,
    () => source.get().replace(/[^:]/g, '#'),
    () => source.get().replace(/[^:]/g, '#'),
  );
  const period = useSyncExternalStore(
    periodSource?.subscribe ?? noopSubscribe,
    () => periodSource?.get() ?? '',
    () => periodSource?.get() ?? '',
  );
  const groups = useMemo(() => groupsOf(shape), [shape]);
  const stageRef = useRef<HTMLDivElement>(null);
  const units = displayUnits(groups, layout, !!period) + (suffix ? suffixUnits : 0);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const fit = () => {
      const w = stage.clientWidth;
      const h = stage.clientHeight;
      if (!w || !h) return;
      const byWidth = (w * scale) / units;
      const byHeight = h * heightRatio;
      const size = Math.max(24, Math.floor(Math.min(byWidth, byHeight, maxHeight)));
      stage.style.setProperty('--H', `${size}px`);
    };
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(fit);
    ro.observe(stage);
    return () => ro.disconnect();
  }, [units, scale, heightRatio, maxHeight]);

  return (
    <div ref={stageRef} className={`flip-stage${className ? ' ' + className : ''}`}>
      <div className="flip-display" data-layout={layout} role="timer" aria-label={label}>
        <ScreenReaderValue source={source} />
        {groups.map((g, gi) => (
          <div className="flip-unit" key={`${gi}-${g.end - g.start}`}>
            {gi > 0 && <Separator />}
            <div className="flip-group">
              {layout === 'paired' ? (
                <FlipCard source={source} start={g.start} end={g.end} className={`flip-card--w${g.end - g.start}`} />
              ) : (
                Array.from({ length: g.end - g.start }, (_, i) => (
                  <FlipCard key={i} source={source} start={g.start + i} end={g.start + i + 1} />
                ))
              )}
            </div>
          </div>
        ))}
        {period && periodSource && (
          <div className="flip-period">
            <FlipCard source={periodSource} start={0} end={2} className="flip-card--period" />
          </div>
        )}
        {suffix && <div className="flip-suffix">{suffix}</div>}
      </div>
    </div>
  );
}

const noopSubscribe = () => () => {};

function Separator() {
  return (
    <div className="flip-sep" aria-hidden="true">
      <span />
      <span />
    </div>
  );
}

/** Visually hidden text for assistive tech. Not live: a clock announcing every second is noise. */
function ScreenReaderValue({ source }: { source: TextSource }) {
  const text = useSyncExternalStore(source.subscribe, source.get, source.get);
  return <span className="sr-only">{text.trim()}</span>;
}
