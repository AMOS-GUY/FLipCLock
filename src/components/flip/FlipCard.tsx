import { createContext, Fragment, memo, useContext, useEffect, useState, useSyncExternalStore, type AnimationEvent } from 'react';
import type { TextSource } from '../../state/sources';

export interface FlipMotion {
  /** False for reduced motion or when flip animation is disabled. */
  enabled: boolean;
  /** Base flip duration in ms (the whole flip takes ~0.96× this). */
  ms: number;
  /** Called once per flip (used for the optional flip sound). */
  onFlip?: () => void;
}

export const FlipMotionContext = createContext<FlipMotion>({ enabled: true, ms: 600 });

interface FlipState {
  current: string;
  previous: string;
  /** Increments on every change; also the React key of the animated layer. */
  id: number;
}

const show = (s: string) => (s === ' ' || s === '' ? ' ' : s);

/**
 * One physical flip card.
 *
 * Layers, back to front:
 *   1. static top half    – the NEW value (revealed as the top flap falls)
 *   2. static bottom half – the OLD value until the bottom flap lands
 *   3. shades             – shadow on the halves cast by the moving flap
 *   4. bottom flap        – NEW value's lower half, swings down from 90°
 *   5. top flap           – OLD value's upper half, folds from 0° to −90°
 *
 * The animated layer is keyed by the change id, so an update arriving
 * mid-flip remounts it cleanly from the in-flight value — never showing a
 * wrong intermediate digit. When nothing changes, nothing animates.
 */
export const FlipLeaf = memo(function FlipLeaf({ value, className }: { value: string; className?: string }) {
  const motion = useContext(FlipMotionContext);
  const [st, setSt] = useState<FlipState>({ current: value, previous: value, id: 0 });
  const [settled, setSettled] = useState(0);

  // Derive state during render (no extra commit, no flash of stale content).
  if (st.current !== value) {
    setSt({ current: value, previous: st.current, id: st.id + 1 });
  }
  if (!motion.enabled && settled !== st.id) {
    setSettled(st.id);
  }

  const flipping = motion.enabled && settled !== st.id;

  useEffect(() => {
    if (st.id > 0 && motion.enabled) motion.onFlip?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st.id]);

  // Safety net: if animation events never arrive (stylesheet missing, element
  // detached), settle anyway so the card can never get stuck on the old value.
  useEffect(() => {
    if (!flipping) return;
    const id = st.id;
    const t = setTimeout(() => setSettled(id), Math.max(2500, motion.ms * 4));
    return () => clearTimeout(t);
  }, [flipping, st.id, motion.ms]);

  const onLanded = (e: AnimationEvent<HTMLDivElement>) => {
    if (e.animationName === 'flip-land') setSettled(st.id);
  };

  return (
    <div className={`flip-card${flipping ? ' is-flipping' : ''}${className ? ' ' + className : ''}`} aria-hidden="true">
      <div className="flip-half flip-top">
        <span className="flip-glyph">{show(st.current)}</span>
      </div>
      <div className="flip-half flip-bottom">
        <span className="flip-glyph">{show(flipping ? st.previous : st.current)}</span>
      </div>
      {flipping && (
        <Fragment key={st.id}>
          <div className="flip-shade flip-shade-top" />
          <div className="flip-shade flip-shade-bottom" />
          <div className="flip-half flip-bottom flip-flap flip-flap-bottom" onAnimationEnd={onLanded}>
            <span className="flip-glyph">{show(st.current)}</span>
          </div>
          <div className="flip-half flip-top flip-flap flip-flap-top">
            <span className="flip-glyph">{show(st.previous)}</span>
          </div>
        </Fragment>
      )}
      <div className="flip-hinge" />
    </div>
  );
});

/** A card bound to a slice of a text source; re-renders only when its slice changes. */
export function FlipCard({ source, start, end, className }: { source: TextSource; start: number; end: number; className?: string }) {
  const value = useSyncExternalStore(
    source.subscribe,
    () => source.get().slice(start, end),
    () => source.get().slice(start, end),
  );
  return <FlipLeaf value={value} className={className} />;
}
