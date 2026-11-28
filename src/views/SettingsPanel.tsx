import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button, ConfirmButton, NumberField, RangeRow, Row, Segmented, ToggleRow } from '../components/ui/controls';
import { listTimeZones, systemTimeZone } from '../core/clockFormat';
import { playSound, SOUNDS, unlockAudio } from '../audio/sound';
import { GRADIENTS, SCENES } from '../themes/backgrounds';
import { FONTS, resolveTheme, THEMES } from '../themes/themes';
import {
  getLaunchAtLogin,
  isTauri,
  notify,
  osFamily,
  setAlwaysOnTop,
  setCloseToTray,
  setLaunchAtLogin,
  trayAvailable,
} from '../platform/desktop';
import {
  defaultSettings,
  settingsStore,
  updateSettings,
  useSettings,
  type BackgroundKind,
  type Settings,
  type ThemeId,
} from '../state/settings';
import { historyStore } from '../state/history';
import { showToast, uiStore } from '../state/ui';
import { removeBackgroundImage, setBackgroundImage, useBackgroundImage } from './Backdrop';
import { ShortcutsPanel } from './ShortcutsPanel';

export type SettingsSection = 'clock' | 'animation' | 'appearance' | 'focus' | 'alerts' | 'desktop' | 'shortcuts' | 'data';

export const SECTIONS: { id: SettingsSection; label: string }[] = [
  { id: 'clock', label: 'Clock' },
  { id: 'animation', label: 'Animation' },
  { id: 'appearance', label: 'Appearance' },
  { id: 'focus', label: 'Focus' },
  { id: 'alerts', label: 'Alerts & sound' },
  { id: 'desktop', label: 'Desktop' },
  { id: 'shortcuts', label: 'Shortcuts' },
  { id: 'data', label: 'Data' },
];

const pct = (v: number) => `${Math.round(v * 100)}%`;

function Title({ children }: { children: ReactNode }) {
  return <div className="section-title">{children}</div>;
}

/* ---------------- Clock ---------------- */

function ClockSection({ s }: { s: Settings }) {
  const zones = useMemo(() => listTimeZones(), []);
  const c = s.clock;
  const set = (p: Partial<Settings['clock']>) => updateSettings({ clock: p });
  return (
    <>
      <Title>Time</Title>
      <Row label="Format">
        <Segmented
          small
          label="Hour format"
          value={c.hour12 ? '12' : '24'}
          onChange={(v) => set({ hour12: v === '12' })}
          options={[
            { value: '24', label: '24-hour' },
            { value: '12', label: '12-hour' },
          ]}
        />
      </Row>
      <ToggleRow label="Show seconds" checked={c.showSeconds} onChange={(v) => set({ showSeconds: v })} />
      <ToggleRow label="Show AM / PM" hint="12-hour format only" checked={c.showPeriod} disabled={!c.hour12} onChange={(v) => set({ showPeriod: v })} />
      <ToggleRow label="Leading zero" hint="09:41 instead of a blank first card" checked={c.leadingZero} onChange={(v) => set({ leadingZero: v })} />
      <Title>Date</Title>
      <ToggleRow label="Show weekday" checked={c.showWeekday} onChange={(v) => set({ showWeekday: v })} />
      <ToggleRow label="Show date" checked={c.showDate} onChange={(v) => set({ showDate: v })} />
      <ToggleRow label="Show time zone" checked={c.showTimeZone} onChange={(v) => set({ showTimeZone: v })} />
      <Row label="Time zone" hint={c.timeZone === 'system' ? `System (${systemTimeZone()})` : undefined}>
        <select aria-label="Time zone" value={c.timeZone} onChange={(e) => set({ timeZone: e.target.value })}>
          <option value="system">System default</option>
          {zones.map((z) => (
            <option key={z} value={z}>
              {z.replace(/_/g, ' ')}
            </option>
          ))}
        </select>
      </Row>
      <Title>Size</Title>
      <RangeRow label="Digit size" value={c.digitScale} min={0.5} max={1} step={0.02} onChange={(v) => set({ digitScale: v })} format={pct} />
    </>
  );
}

/* ---------------- Animation ---------------- */

function AnimationSection({ s }: { s: Settings }) {
  const a = s.animation;
  const set = (p: Partial<Settings['animation']>) => updateSettings({ animation: p });
  return (
    <>
      <Title>Flip</Title>
      <ToggleRow label="Flip animation" hint="Off swaps digits instantly" checked={a.enabled} onChange={(v) => set({ enabled: v })} />
      <Row label="Motion" hint="System follows your desktop's reduced-motion preference">
        <Segmented
          small
          label="Motion preference"
          value={a.motion}
          onChange={(v) => set({ motion: v })}
          options={[
            { value: 'system', label: 'System' },
            { value: 'reduce', label: 'Reduced' },
            { value: 'full', label: 'Full' },
          ]}
        />
      </Row>
      <RangeRow label="Speed" value={a.speed} min={0.6} max={1.6} step={0.05} onChange={(v) => set({ speed: v })} format={(v) => `${v.toFixed(2)}×`} />
      <Row label="Intensity" hint="Shadow depth and landing bounce">
        <Segmented
          small
          label="Animation intensity"
          value={a.intensity}
          onChange={(v) => set({ intensity: v })}
          options={[
            { value: 'subtle', label: 'Subtle' },
            { value: 'natural', label: 'Natural' },
            { value: 'dramatic', label: 'Dramatic' },
          ]}
        />
      </Row>
      <ToggleRow label="Flip sound" hint="A very soft mechanical click on each flip" checked={a.flipSound} onChange={(v) => { unlockAudio(); set({ flipSound: v }); }} />
    </>
  );
}

/* ---------------- Appearance ---------------- */

function ThemeSwatch({ id, name, selected, settings }: { id: ThemeId; name: string; selected: boolean; settings: Settings }) {
  const t = resolveTheme({ ...settings, appearance: { ...settings.appearance, theme: id, accent: '' } });
  return (
    <button type="button" role="radio" aria-checked={selected} className="swatch" onClick={() => updateSettings({ appearance: { theme: id } })}>
      <span className="swatch-preview" style={{ background: t.bg }}>
        {['1', '2'].map((d) => (
          <span key={d} className="swatch-card" style={{ background: `linear-gradient(${t.cardTop} 50%, ${t.cardBottom} 50%)`, color: t.cardDigit }}>
            {d}
          </span>
        ))}
        <span style={{ position: 'absolute', right: 8, bottom: 8, width: 8, height: 8, borderRadius: 4, background: t.accent }} />
      </span>
      {name}
    </button>
  );
}

function ColorRow({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Row label={label}>
      <input className="color-input" type="color" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} />
      <span className="unit" style={{ fontVariantNumeric: 'tabular-nums', width: 62 }}>
        {value}
      </span>
    </Row>
  );
}

function BackgroundOptions({ s }: { s: Settings }) {
  const bg = s.appearance.background;
  const set = (p: Partial<Settings['appearance']['background']>) => updateSettings({ appearance: { background: p } });
  const url = useBackgroundImage();
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <Row label="Background">
        <select aria-label="Background type" value={bg.kind} onChange={(e) => set({ kind: e.target.value as BackgroundKind })}>
          <option value="theme">Theme default</option>
          <option value="scene">Built-in scene</option>
          <option value="gradient">Gradient</option>
          <option value="solid">Solid colour</option>
          <option value="image">Custom image</option>
        </select>
      </Row>
      {bg.kind === 'scene' && (
        <Row label="Scene">
          <select aria-label="Scene" value={bg.scene} onChange={(e) => set({ scene: e.target.value })}>
            {SCENES.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </Row>
      )}
      {bg.kind === 'gradient' && (
        <Row label="Gradient">
          <select aria-label="Gradient" value={bg.gradient} onChange={(e) => set({ gradient: e.target.value })}>
            {GRADIENTS.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </Row>
      )}
      {bg.kind === 'solid' && <ColorRow label="Colour" value={bg.solid} onChange={(v) => set({ solid: v })} />}
      {bg.kind === 'image' && (
        <>
          <Row label="Image" hint={url ? 'Stored locally on this computer' : 'No image chosen yet'}>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                if (f.size > 25 * 1024 * 1024) {
                  showToast('Please choose an image under 25 MB');
                  return;
                }
                try {
                  await setBackgroundImage(f);
                } catch {
                  showToast('Could not store that image');
                }
                e.target.value = '';
              }}
            />
            <Button className="small" onClick={() => fileRef.current?.click()}>
              {url ? 'Change…' : 'Choose…'}
            </Button>
            {url && (
              <Button variant="quiet" className="small" onClick={() => void removeBackgroundImage()}>
                Remove
              </Button>
            )}
          </Row>
          <RangeRow label="Blur" value={bg.blur} min={0} max={40} step={1} onChange={(v) => set({ blur: v })} format={(v) => `${v}px`} />
          <RangeRow label="Dim" hint="Keeps the clock readable" value={bg.dim} min={0} max={0.9} step={0.05} onChange={(v) => set({ dim: v })} format={pct} />
        </>
      )}
    </>
  );
}

function AppearanceSection({ s }: { s: Settings }) {
  const a = s.appearance;
  const set = (p: Partial<Settings['appearance']>) => updateSettings({ appearance: p });
  const themeAccent = resolveTheme({ ...s, appearance: { ...a, accent: '' } }).accent;
  return (
    <>
      <Title>Theme</Title>
      <div className="swatches" role="radiogroup" aria-label="Theme">
        {THEMES.map((t) => (
          <ThemeSwatch key={t.id} id={t.id} name={t.name} selected={a.theme === t.id} settings={s} />
        ))}
        <ThemeSwatch id="custom" name="Custom" selected={a.theme === 'custom'} settings={s} />
      </div>
      {a.theme === 'custom' && (
        <>
          <ColorRow label="Background" value={a.custom.bg} onChange={(v) => set({ custom: { ...a.custom, bg: v } })} />
          <ColorRow label="Cards" value={a.custom.card} onChange={(v) => set({ custom: { ...a.custom, card: v } })} />
          <ColorRow label="Digits" value={a.custom.digit} onChange={(v) => set({ custom: { ...a.custom, digit: v } })} />
          <ColorRow label="Accent" value={a.custom.accent} onChange={(v) => set({ custom: { ...a.custom, accent: v } })} />
        </>
      )}
      {a.theme !== 'custom' && (
        <Row label="Accent colour" hint={a.accent ? 'Custom accent' : 'Theme default'}>
          <input className="color-input" type="color" aria-label="Accent colour" value={a.accent || themeAccent} onChange={(e) => set({ accent: e.target.value })} />
          {a.accent && (
            <Button variant="quiet" className="small" onClick={() => set({ accent: '' })}>
              Reset
            </Button>
          )}
        </Row>
      )}
      <Title>Clock face</Title>
      <Row label="Font">
        <Segmented small label="Digit font" value={a.font} onChange={(v) => set({ font: v })} options={FONTS.map((f) => ({ value: f.id, label: f.name }))} />
      </Row>
      <Row label="Cards" hint="One card per digit, or one per pair">
        <Segmented
          small
          label="Card layout"
          value={a.layout}
          onChange={(v) => set({ layout: v })}
          options={[
            { value: 'split', label: 'Per digit' },
            { value: 'paired', label: 'Paired' },
          ]}
        />
      </Row>
      <Title>Background</Title>
      <BackgroundOptions s={s} />
      <Title>Interface</Title>
      <ToggleRow label="Hide controls when idle" hint="Controls fade after a few seconds without input" checked={a.autoHideControls} onChange={(v) => set({ autoHideControls: v })} />
      <ToggleRow label="Date in ambient mode" checked={a.ambientShowDate} onChange={(v) => set({ ambientShowDate: v })} />
    </>
  );
}

/* ---------------- Focus ---------------- */

function FocusSection({ s }: { s: Settings }) {
  const f = s.focus;
  const set = (p: Partial<Settings['focus']>) => updateSettings({ focus: p });
  return (
    <>
      <Title>Pomodoro</Title>
      <Row label="Focus length">
        <NumberField label="Focus minutes" value={f.focusMin} min={1} max={240} onChange={(v) => set({ focusMin: v })} unit="min" />
      </Row>
      <Row label="Short break">
        <NumberField label="Short break minutes" value={f.shortMin} min={1} max={120} onChange={(v) => set({ shortMin: v })} unit="min" />
      </Row>
      <Row label="Long break">
        <NumberField label="Long break minutes" value={f.longMin} min={1} max={180} onChange={(v) => set({ longMin: v })} unit="min" />
      </Row>
      <Row label="Long break after">
        <NumberField label="Focus sessions before a long break" value={f.longEvery} min={1} max={12} onChange={(v) => set({ longEvery: v })} unit="sessions" />
      </Row>
      <ToggleRow label="Start breaks automatically" checked={f.autoStartBreaks} onChange={(v) => set({ autoStartBreaks: v })} />
      <ToggleRow label="Start focus automatically" hint="After a break ends" checked={f.autoStartFocus} onChange={(v) => set({ autoStartFocus: v })} />
      <ToggleRow label="Enter focus mode on start" hint="Go immersive whenever a timer starts" checked={f.enterFocusModeOnStart} onChange={(v) => set({ enterFocusModeOnStart: v })} />
      <Title>Session names</Title>
      {(['focus', 'short', 'long'] as const).map((k) => (
        <Row key={k} label={defaultSettings.focus.names[k]}>
          <input
            className="text-field"
            aria-label={`Name for ${defaultSettings.focus.names[k]}`}
            value={f.names[k]}
            maxLength={24}
            onChange={(e) => set({ names: { ...f.names, [k]: e.target.value } })}
            onBlur={(e) => !e.target.value.trim() && set({ names: { ...f.names, [k]: defaultSettings.focus.names[k] } })}
          />
        </Row>
      ))}
      <Title>Daily goal</Title>
      <Row label="Goal">
        <NumberField label="Daily goal amount" value={f.goal.value} min={0} max={f.goal.type === 'minutes' ? 1440 : 50} onChange={(v) => set({ goal: { ...f.goal, value: v } })} />
        <select aria-label="Goal unit" value={f.goal.type} onChange={(e) => set({ goal: { type: e.target.value as 'minutes' | 'sessions', value: e.target.value === 'minutes' ? 120 : 6 } })}>
          <option value="minutes">minutes of focus</option>
          <option value="sessions">focus sessions</option>
        </select>
      </Row>
      <Title>Stopwatch</Title>
      <ToggleRow label="Show hundredths" checked={f.stopwatchCentis} onChange={(v) => set({ stopwatchCentis: v })} />
    </>
  );
}

/* ---------------- Alerts ---------------- */

function AlertsSection({ s }: { s: Settings }) {
  const n = s.notifications;
  const set = (p: Partial<Settings['notifications']>) => updateSettings({ notifications: p });
  return (
    <>
      <Title>Notifications</Title>
      <ToggleRow label="Desktop notification" hint="When a timer or session ends" checked={n.desktop} onChange={(v) => set({ desktop: v })} />
      <Row label="Test notification">
        <Button className="small" onClick={() => void notify('FLIP', 'Notifications are working.')}>
          Send test
        </Button>
      </Row>
      <Title>Sound</Title>
      <ToggleRow label="Completion sound" checked={n.sound} onChange={(v) => { unlockAudio(); set({ sound: v }); }} />
      <Row label="Sound">
        <select aria-label="Completion sound" value={n.soundId} onChange={(e) => { set({ soundId: e.target.value as Settings['notifications']['soundId'] }); unlockAudio(); playSound(e.target.value as Settings['notifications']['soundId'], n.volume); }}>
          {SOUNDS.map((x) => (
            <option key={x.id} value={x.id}>
              {x.label}
            </option>
          ))}
        </select>
        <Button className="small" icon="volume" onClick={() => { unlockAudio(); playSound(n.soundId, n.volume); }}>
          Preview
        </Button>
      </Row>
      <RangeRow label="Volume" value={n.volume} min={0} max={1} step={0.05} onChange={(v) => set({ volume: v })} format={pct} />
      <ToggleRow label="Almost-done warning" hint="A single soft tone before a timer ends" checked={n.warning} onChange={(v) => set({ warning: v })} />
      <Row label="Warn before end">
        <select aria-label="Warning time" value={n.warningSeconds} disabled={!n.warning} onChange={(e) => set({ warningSeconds: Number(e.target.value) })}>
          {[10, 30, 60, 120, 300].map((v) => (
            <option key={v} value={v}>
              {v < 60 ? `${v} seconds` : `${v / 60} minute${v === 60 ? '' : 's'}`}
            </option>
          ))}
        </select>
      </Row>
    </>
  );
}

/* ---------------- Desktop ---------------- */

function DesktopSection({ s }: { s: Settings }) {
  const d = s.desktop;
  const set = (p: Partial<Settings['desktop']>) => updateSettings({ desktop: p });
  const [tray, setTray] = useState<boolean | null>(null);
  const [autostart, setAutostart] = useState<boolean | null>(null);
  useEffect(() => {
    trayAvailable().then(setTray);
    getLaunchAtLogin().then(setAutostart);
  }, []);
  const linux = osFamily() === 'linux';
  return (
    <>
      {!isTauri && (
        <div className="notice">
          You are running FLIP in a browser. Window options (always on top, mini window, tray, launch at login) take effect in the desktop app.
        </div>
      )}
      <Title>Window</Title>
      <ToggleRow
        label="Always on top"
        checked={d.alwaysOnTop}
        onChange={(v) => {
          set({ alwaysOnTop: v });
          if (!uiStore.getState().mini) void setAlwaysOnTop(v);
        }}
      />
      <Title>Mini clock</Title>
      <ToggleRow label="Keep mini clock on top" checked={d.miniAlwaysOnTop} onChange={(v) => { set({ miniAlwaysOnTop: v }); if (uiStore.getState().mini) void setAlwaysOnTop(v); }} />
      <ToggleRow label="Seconds in mini clock" checked={d.miniShowSeconds} onChange={(v) => set({ miniShowSeconds: v })} />
      <Title>System</Title>
      <ToggleRow
        label="Launch at login"
        hint={isTauri ? (linux ? 'Adds FLIP to ~/.config/autostart' : undefined) : 'Desktop app only'}
        checked={autostart ?? d.launchAtLogin}
        disabled={!isTauri}
        onChange={async (v) => {
          const actual = await setLaunchAtLogin(v);
          setAutostart(actual);
          set({ launchAtLogin: actual });
          if (actual !== v) showToast('Could not change launch at login');
        }}
      />
      <ToggleRow
        label="Close to tray"
        hint={tray === false ? 'No system tray available on this desktop' : 'Closing the window keeps FLIP running in the tray'}
        checked={d.closeToTray && tray !== false}
        disabled={!tray}
        onChange={(v) => {
          set({ closeToTray: v });
          void setCloseToTray(v);
        }}
      />
      {linux && (
        <div className="notice">
          On Wayland sessions the compositor decides window stacking and placement, so “always on top” and restoring the mini clock&rsquo;s position may be ignored. Linux Mint&rsquo;s default Cinnamon (X11) session supports both.
        </div>
      )}
    </>
  );
}

/* ---------------- Data ---------------- */

function DataSection() {
  const count = historyStore.getState().records.length;
  return (
    <>
      <Title>Storage</Title>
      <p className="caption-sub" style={{ textAlign: 'left' }}>
        Settings, presets and {count} history entr{count === 1 ? 'y' : 'ies'} are stored locally on this computer. Nothing is sent anywhere.
      </p>
      <Row label="Reset all settings" hint="History and saved timers are kept">
        <ConfirmButton label="Reset" confirmLabel="Reset every setting?" onConfirm={() => settingsStore.getState().reset()} />
      </Row>
      <Row label="Session history">
        <ConfirmButton label="Clear" confirmLabel="Delete all history?" onConfirm={() => historyStore.getState().clear()} />
      </Row>
      <Title>About</Title>
      <p className="caption-sub" style={{ textAlign: 'left' }}>
        FLIP {__APP_VERSION__} · {isTauri ? 'Desktop app' : 'Browser preview'}
      </p>
    </>
  );
}

export function SettingsPanel({ section, onSection }: { section: SettingsSection; onSection: (s: SettingsSection) => void }) {
  const s = useSettings((x) => x);
  return (
    <div className="sheet-body">
      <nav className="sheet-nav" role="tablist" aria-label="Settings sections" aria-orientation="vertical">
        {SECTIONS.map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={section === x.id} onClick={() => onSection(x.id)}>
            {x.label}
          </button>
        ))}
      </nav>
      {section === 'shortcuts' ? (
        <ShortcutsPanel />
      ) : (
        <div className="sheet-content" role="tabpanel" aria-label={SECTIONS.find((x) => x.id === section)?.label}>
          {section === 'clock' && <ClockSection s={s} />}
          {section === 'animation' && <AnimationSection s={s} />}
          {section === 'appearance' && <AppearanceSection s={s} />}
          {section === 'focus' && <FocusSection s={s} />}
          {section === 'alerts' && <AlertsSection s={s} />}
          {section === 'desktop' && <DesktopSection s={s} />}
          {section === 'data' && <DataSection />}
        </div>
      )}
    </div>
  );
}
