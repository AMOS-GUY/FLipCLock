import { beforeEach, describe, expect, it } from 'vitest';
import { loadJSON, mergeDefaults, saveJSON } from './persist';
import { defaultSettings, loadSettings, settingsStore, updateSettings } from './settings';
import { applyTheme, contrastRatio, customTokens, resolveTheme, THEMES } from '../themes/themes';
import { backgroundCss, GRADIENTS, SCENES } from '../themes/backgrounds';

describe('persistence', () => {
  it('round-trips JSON and falls back on corrupt data', () => {
    saveJSON('x', { a: 1 });
    expect(loadJSON('x', null)).toEqual({ a: 1 });
    localStorage.setItem('flip.bad', '{not json');
    expect(loadJSON('bad', 'fallback')).toBe('fallback');
  });

  it('merges saved data over defaults, dropping unknown keys and wrong types', () => {
    const defaults = { a: 1, b: { c: true, d: 'x' }, list: [1], open: {} as Record<string, number> };
    const merged = mergeDefaults(defaults, { a: 'nope', b: { c: false, extra: 1 }, zzz: 1, list: [2, 3], open: { k: 4 } });
    expect(merged).toEqual({ a: 1, b: { c: false, d: 'x' }, list: [2, 3], open: { k: 4 } });
    expect(mergeDefaults(defaults, null)).toBe(defaults);
  });
});

describe('settings', () => {
  beforeEach(() => settingsStore.getState().reset());

  it('persists updates to local storage', () => {
    updateSettings({ clock: { hour12: true }, appearance: { theme: 'paper' } });
    const saved = loadJSON<typeof defaultSettings>('settings.v1', defaultSettings);
    expect(saved.clock.hour12).toBe(true);
    expect(saved.appearance.theme).toBe('paper');
    // Untouched values are preserved by the deep merge.
    expect(saved.clock.showSeconds).toBe(defaultSettings.clock.showSeconds);
  });

  it('loads saved settings and clamps out-of-range values', () => {
    saveJSON('settings.v1', { clock: { digitScale: 9 }, focus: { focusMin: -5, longEvery: 99 }, notifications: { volume: 4 } });
    const s = loadSettings();
    expect(s.clock.digitScale).toBe(1);
    expect(s.focus.focusMin).toBe(1);
    expect(s.focus.longEvery).toBe(12);
    expect(s.notifications.volume).toBe(1);
    expect(s.shortcuts.toggleRun).toBe('Space');
  });

  it('survives completely corrupt saved settings', () => {
    localStorage.setItem('flip.settings.v1', '"garbage"');
    expect(loadSettings()).toEqual(defaultSettings);
  });
});

describe('themes', () => {
  it('ships the eight requested themes', () => {
    expect(THEMES.map((t) => t.name)).toEqual(['Midnight', 'Obsidian', 'Warm Minimal', 'Retro Amber', 'Paper', 'Ocean', 'Forest']);
    // + custom
    expect(resolveTheme({ ...defaultSettings, appearance: { ...defaultSettings.appearance, theme: 'custom' } }).bg).toBe(defaultSettings.appearance.custom.bg);
  });

  it.each(THEMES.map((t) => [t.name, t.tokens] as const))('%s keeps digits and text readable (WCAG AA)', (_n, t) => {
    expect(contrastRatio(t.cardDigit, t.cardTop)).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(t.cardDigit, t.cardBottom)).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(t.text, t.bg)).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(t.textMuted, t.bg)).toBeGreaterThanOrEqual(4.5);
  });

  it('derives a light or dark custom theme from base colours', () => {
    expect(customTokens({ bg: '#f5f2ea', card: '#ffffff', digit: '#222222', accent: '#aa5533' }).scheme).toBe('light');
    expect(customTokens({ bg: '#101010', card: '#202020', digit: '#eeeeee', accent: '#aa5533' }).scheme).toBe('dark');
  });

  it('applies tokens, font and accent override to the root element', () => {
    const root = document.createElement('div');
    applyTheme({ ...defaultSettings, appearance: { ...defaultSettings.appearance, theme: 'amber', accent: '#123456', font: 'mono' } }, root);
    expect(root.dataset.theme).toBe('amber');
    expect(root.style.getPropertyValue('--card-digit')).toBe('#ffb547');
    expect(root.style.getPropertyValue('--accent')).toBe('#123456');
    expect(root.style.getPropertyValue('--font-digit')).toContain('JetBrains Mono');
  });

  it('resolves every background option', () => {
    for (const g of GRADIENTS) expect(backgroundCss({ kind: 'gradient', gradient: g.id, scene: '', solid: '' })).toBe(g.css);
    for (const s of SCENES) expect(backgroundCss({ kind: 'scene', scene: s.id, gradient: '', solid: '' })).toBe(s.css);
    expect(backgroundCss({ kind: 'solid', solid: '#abcdef', gradient: '', scene: '' })).toBe('#abcdef');
  });
});
