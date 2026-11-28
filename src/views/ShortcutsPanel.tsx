import { useEffect, useState } from 'react';
import { Button } from '../components/ui/controls';
import { ACTION_LABELS } from '../state/actions';
import { captureState, displayKey, keyName } from '../hooks/useShortcuts';
import { defaultShortcuts, updateSettings, useSettings, type ActionId } from '../state/settings';
import { showToast } from '../state/ui';

const RESERVED = new Set(['Escape', 'Tab', 'Enter', 'F11']);

const GROUPS: { title: string; ids: ActionId[] }[] = [
  { title: 'Timers', ids: ['toggleRun', 'reset', 'lap', 'toggleSeconds'] },
  { title: 'Views', ids: ['fullscreen', 'mini', 'focusMode', 'ambient', 'pin'] },
  { title: 'Navigation', ids: ['nextMode', 'modeClock', 'modeStopwatch', 'modeTimer', 'modePomodoro', 'settings', 'stats', 'help'] },
];

function KeyCapture({ id }: { id: ActionId }) {
  const shortcuts = useSettings((s) => s.shortcuts);
  const [capturing, setCapturing] = useState(false);

  useEffect(() => {
    if (!capturing) return;
    captureState.active = true;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const k = keyName(e);
      if (k === 'Escape') {
        setCapturing(false);
        return;
      }
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(k)) return;
      if (RESERVED.has(k)) {
        showToast(`${displayKey(k)} is reserved`);
        return;
      }
      const conflict = (Object.keys(shortcuts) as ActionId[]).find((a) => a !== id && shortcuts[a] === k);
      const patch: Partial<Record<ActionId, string>> = { [id]: k };
      if (conflict) {
        patch[conflict] = '';
        showToast(`${displayKey(k)} moved from “${ACTION_LABELS[conflict]}”`);
      }
      updateSettings({ shortcuts: patch });
      setCapturing(false);
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      captureState.active = false;
      window.removeEventListener('keydown', onKey, true);
    };
  }, [capturing, id, shortcuts]);

  const k = shortcuts[id];
  return (
    <button
      type="button"
      className={`kbd${capturing ? ' capturing' : ''}`}
      onClick={() => setCapturing((c) => !c)}
      aria-label={`${ACTION_LABELS[id]}: ${k ? displayKey(k) : 'unassigned'}. Activate to change.`}
      onBlur={() => setCapturing(false)}
    >
      {capturing ? 'Press a key…' : k ? displayKey(k) : '—'}
    </button>
  );
}

export function ShortcutsPanel() {
  return (
    <div className="sheet-content full">
      <p className="caption-sub" style={{ textAlign: 'left', marginTop: 4 }}>
        Click a key to change it. Shortcuts are ignored while you are typing in a text field.
      </p>
      {GROUPS.map((g) => (
        <div key={g.title}>
          <div className="section-title">{g.title}</div>
          {g.ids.map((id) => (
            <div className="row" key={id}>
              <div className="row-label">
                <span>{ACTION_LABELS[id]}</span>
              </div>
              <div className="row-control">
                <KeyCapture id={id} />
              </div>
            </div>
          ))}
        </div>
      ))}
      <div className="section-title">Fixed</div>
      <div className="row">
        <div className="row-label">
          <span>Close panel · exit focus, ambient or fullscreen</span>
        </div>
        <div className="row-control">
          <kbd>Esc</kbd>
        </div>
      </div>
      <div className="row">
        <div className="row-label">
          <span>Toggle fullscreen</span>
        </div>
        <div className="row-control">
          <kbd>F11</kbd>
        </div>
      </div>
      <div className="row">
        <div className="row-label">
          <span>Back to full window (mini clock)</span>
        </div>
        <div className="row-control">
          <span className="unit">Double-click</span>
        </div>
      </div>
      <div style={{ paddingTop: 16 }}>
        <Button className="small" onClick={() => updateSettings({ shortcuts: { ...defaultShortcuts } })}>
          Restore defaults
        </Button>
      </div>
    </div>
  );
}
