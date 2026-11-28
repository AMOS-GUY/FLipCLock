import { useEffect, useState } from 'react';
import { useIdle } from '../hooks/useLive';
import { toggleAmbient } from '../state/actions';
import { useSettings } from '../state/settings';
import { DateLine, LiveClock } from '../modes/ClockMode';
import { Backdrop } from './Backdrop';

/**
 * Screensaver-style clock. The clock drifts very slowly to a new position
 * every couple of minutes so static pixels never burn in on OLED/plasma
 * screens. Double-click or Escape exits.
 */
export function Ambient() {
  const idle = useIdle(2500);
  const showDate = useSettings((s) => s.appearance.ambientShowDate);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const move = () => setOffset({ x: (Math.random() - 0.5) * 8, y: (Math.random() - 0.5) * 10 });
    const t = setInterval(move, 120_000);
    return () => clearInterval(t);
  }, []);

  return (
    <div
      className="immersive ambient"
      role="dialog"
      aria-modal="true"
      aria-label="Ambient clock. Press Escape or click to exit."
      data-idle={idle}
      onDoubleClick={() => toggleAmbient(false)}
    >
      <Backdrop calm />
      <div className="ambient-drift" style={{ transform: `translate(${offset.x}vw, ${offset.y}vh)` }}>
        <div className="ambient-clock">
          <LiveClock heightRatio={0.9} scale={0.8} />
        </div>
        {showDate && <DateLine />}
      </div>
      <div className="ambient-hint">Double-click or press Esc to exit</div>
    </div>
  );
}
