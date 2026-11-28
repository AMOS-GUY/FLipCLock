import { IconButton, Segmented } from '../components/ui/controls';
import { displayKey } from '../hooks/useShortcuts';
import { setMini, toggleAmbient, toggleFullscreen, togglePin } from '../state/actions';
import { useSettings } from '../state/settings';
import { MODE_LABELS, MODES, setMode, togglePanel, useUi, type Mode } from '../state/ui';

export function Topbar() {
  const mode = useUi((s) => s.mode);
  const fullscreen = useUi((s) => s.fullscreen);
  const pinned = useSettings((s) => s.desktop.alwaysOnTop);
  const keys = useSettings((s) => s.shortcuts);
  const k = (id: keyof typeof keys) => displayKey(keys[id]);
  return (
    <header className="topbar">
      <div className="brand" aria-hidden="true">
        FLIP
      </div>
      <nav aria-label="Mode">
        <Segmented<Mode>
          label="Mode"
          value={mode}
          onChange={setMode}
          options={MODES.map((m) => ({ value: m, label: MODE_LABELS[m] }))}
        />
      </nav>
      <div className="topbar-actions">
        <IconButton icon="stats" label="Statistics and history" shortcut={k('stats')} onClick={() => togglePanel('stats')} className="optional" />
        <IconButton icon="moon" label="Ambient mode" shortcut={k('ambient')} onClick={() => toggleAmbient(true)} className="optional" />
        <IconButton icon="pin" label="Always on top" shortcut={k('pin')} pressed={pinned} onClick={() => void togglePin()} className="optional" />
        <IconButton icon="mini" label="Mini clock" shortcut={k('mini')} onClick={() => void setMini(true)} />
        <IconButton
          icon={fullscreen ? 'exitFullscreen' : 'fullscreen'}
          label={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
          shortcut={k('fullscreen')}
          onClick={() => void toggleFullscreen()}
        />
        <IconButton icon="settings" label="Settings" shortcut={k('settings')} onClick={() => togglePanel('settings')} />
      </div>
    </header>
  );
}
