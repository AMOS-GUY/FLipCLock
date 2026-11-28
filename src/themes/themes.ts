import type { FontId, Settings, ThemeId } from '../state/settings';

/**
 * Themes are sets of design tokens applied as CSS custom properties on the
 * document root, so the clock and the interface always change together.
 */
export interface ThemeTokens {
  scheme: 'dark' | 'light';
  bg: string;
  bgGlow: string;
  surface: string;
  surfaceRaised: string;
  line: string;
  text: string;
  textMuted: string;
  textFaint: string;
  accent: string;
  accentText: string;
  cardTop: string;
  cardBottom: string;
  cardSlit: string;
  cardDigit: string;
  cardEdge: string;
  cardShadow: string;
  digitGlow: string;
  breakColor: string;
  longColor: string;
}

export interface ThemeDef {
  id: ThemeId;
  name: string;
  tokens: ThemeTokens;
}

export const THEMES: ThemeDef[] = [
  {
    id: 'midnight',
    name: 'Midnight',
    tokens: {
      scheme: 'dark',
      bg: '#0b0c10',
      bgGlow: 'rgba(120, 132, 190, 0.10)',
      surface: '#13151b',
      surfaceRaised: '#1a1d25',
      line: 'rgba(255,255,255,0.08)',
      text: '#e9eaee',
      textMuted: '#9a9eab',
      textFaint: '#5d616d',
      accent: '#9aa8ef',
      accentText: '#0b0c10',
      cardTop: '#1d2029',
      cardBottom: '#181a22',
      cardSlit: '#050608',
      cardDigit: '#eef0f4',
      cardEdge: 'rgba(255,255,255,0.06)',
      cardShadow: 'rgba(0,0,0,0.55)',
      digitGlow: 'transparent',
      breakColor: '#7cc4b0',
      longColor: '#b7a2e8',
    },
  },
  {
    id: 'obsidian',
    name: 'Obsidian',
    tokens: {
      scheme: 'dark',
      bg: '#030303',
      bgGlow: 'rgba(255,255,255,0.035)',
      surface: '#0e0e0e',
      surfaceRaised: '#161616',
      line: 'rgba(255,255,255,0.08)',
      text: '#ededed',
      textMuted: '#8f8f8f',
      textFaint: '#555555',
      accent: '#e8e8e8',
      accentText: '#050505',
      cardTop: '#151515',
      cardBottom: '#101010',
      cardSlit: '#000000',
      cardDigit: '#f4f4f4',
      cardEdge: 'rgba(255,255,255,0.05)',
      cardShadow: 'rgba(0,0,0,0.8)',
      digitGlow: 'transparent',
      breakColor: '#a7c9b9',
      longColor: '#c3b9da',
    },
  },
  {
    id: 'warm',
    name: 'Warm Minimal',
    tokens: {
      scheme: 'dark',
      bg: '#171411',
      bgGlow: 'rgba(217, 160, 102, 0.08)',
      surface: '#1f1b17',
      surfaceRaised: '#27221d',
      line: 'rgba(255,236,214,0.09)',
      text: '#f1e8dc',
      textMuted: '#ab9f90',
      textFaint: '#6f665b',
      accent: '#d9a066',
      accentText: '#1a140e',
      cardTop: '#2a2520',
      cardBottom: '#24201b',
      cardSlit: '#0c0a08',
      cardDigit: '#f3eadf',
      cardEdge: 'rgba(255,236,214,0.06)',
      cardShadow: 'rgba(0,0,0,0.5)',
      digitGlow: 'transparent',
      breakColor: '#9fbf96',
      longColor: '#c9a3b8',
    },
  },
  {
    id: 'amber',
    name: 'Retro Amber',
    tokens: {
      scheme: 'dark',
      bg: '#0d0905',
      bgGlow: 'rgba(255, 166, 51, 0.09)',
      surface: '#160f08',
      surfaceRaised: '#1e150b',
      line: 'rgba(255,181,71,0.12)',
      text: '#ffcf86',
      textMuted: '#b98a4a',
      textFaint: '#6e522c',
      accent: '#ffb547',
      accentText: '#140c03',
      cardTop: '#1d150b',
      cardBottom: '#181008',
      cardSlit: '#050301',
      cardDigit: '#ffb547',
      cardEdge: 'rgba(255,181,71,0.08)',
      cardShadow: 'rgba(0,0,0,0.65)',
      digitGlow: 'rgba(255, 160, 40, 0.35)',
      breakColor: '#c7d27a',
      longColor: '#ff8d5c',
    },
  },
  {
    id: 'paper',
    name: 'Paper',
    tokens: {
      scheme: 'light',
      bg: '#ece8e0',
      bgGlow: 'rgba(255,255,255,0.55)',
      surface: '#f6f3ee',
      surfaceRaised: '#fffdf9',
      line: 'rgba(40,34,28,0.10)',
      text: '#29251f',
      textMuted: '#6f685e',
      textFaint: '#a59d92',
      accent: '#b0573a',
      accentText: '#fffaf4',
      cardTop: '#fbf9f5',
      cardBottom: '#f3f0ea',
      cardSlit: '#c9c2b6',
      cardDigit: '#2b2722',
      cardEdge: 'rgba(255,255,255,0.9)',
      cardShadow: 'rgba(70,55,35,0.22)',
      digitGlow: 'transparent',
      breakColor: '#4f8a6e',
      longColor: '#7b5ea7',
    },
  },
  {
    id: 'ocean',
    name: 'Ocean',
    tokens: {
      scheme: 'dark',
      bg: '#06121a',
      bgGlow: 'rgba(92, 200, 214, 0.09)',
      surface: '#0b1a24',
      surfaceRaised: '#10222e',
      line: 'rgba(170,230,255,0.09)',
      text: '#dcefff',
      textMuted: '#86a3b5',
      textFaint: '#4a6474',
      accent: '#5cc8d6',
      accentText: '#04121a',
      cardTop: '#10222f',
      cardBottom: '#0d1c27',
      cardSlit: '#02080c',
      cardDigit: '#e2f4ff',
      cardEdge: 'rgba(170,230,255,0.06)',
      cardShadow: 'rgba(0,0,0,0.55)',
      digitGlow: 'transparent',
      breakColor: '#8fd6a8',
      longColor: '#a6b6f2',
    },
  },
  {
    id: 'forest',
    name: 'Forest',
    tokens: {
      scheme: 'dark',
      bg: '#0a100c',
      bgGlow: 'rgba(143, 191, 138, 0.08)',
      surface: '#101912',
      surfaceRaised: '#162118',
      line: 'rgba(210,240,205,0.08)',
      text: '#e4eee2',
      textMuted: '#93a690',
      textFaint: '#56664f',
      accent: '#9cc78f',
      accentText: '#0a120b',
      cardTop: '#17221a',
      cardBottom: '#131c16',
      cardSlit: '#040705',
      cardDigit: '#e8f1e5',
      cardEdge: 'rgba(210,240,205,0.06)',
      cardShadow: 'rgba(0,0,0,0.55)',
      digitGlow: 'transparent',
      breakColor: '#d7c17f',
      longColor: '#8fb6d6',
    },
  },
];

/* ---------------- colour helpers for the custom theme ---------------- */

function hexToRgb(hex: string): [number, number, number] {
  let h = hex.replace('#', '').trim();
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  if (Number.isNaN(n)) return [0, 0, 0];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const toHex = (r: number, g: number, b: number) =>
  '#' + [r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');

export function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return toHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function rgba(hex: string, alpha: number) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function customTokens(c: Settings['appearance']['custom']): ThemeTokens {
  const light = luminance(c.bg) > 0.4;
  const toward = light ? '#000000' : '#ffffff';
  const away = light ? '#ffffff' : '#000000';
  return {
    scheme: light ? 'light' : 'dark',
    bg: c.bg,
    bgGlow: rgba(c.accent, 0.08),
    surface: mix(c.bg, toward, 0.04),
    surfaceRaised: mix(c.bg, toward, 0.08),
    line: rgba(light ? '#000000' : '#ffffff', 0.09),
    text: mix(c.digit, c.bg, 0.05),
    textMuted: mix(c.digit, c.bg, 0.4),
    textFaint: mix(c.digit, c.bg, 0.62),
    accent: c.accent,
    accentText: luminance(c.accent) > 0.4 ? '#111111' : '#ffffff',
    cardTop: mix(c.card, toward, 0.03),
    cardBottom: mix(c.card, away, 0.06),
    cardSlit: mix(c.bg, away, 0.6),
    cardDigit: c.digit,
    cardEdge: rgba(light ? '#ffffff' : '#ffffff', light ? 0.8 : 0.06),
    cardShadow: light ? 'rgba(0,0,0,0.2)' : 'rgba(0,0,0,0.55)',
    digitGlow: 'transparent',
    breakColor: mix(c.accent, '#7cc4b0', 0.6),
    longColor: mix(c.accent, '#b7a2e8', 0.6),
  };
}

export function resolveTheme(s: Settings): ThemeTokens {
  const base =
    s.appearance.theme === 'custom'
      ? customTokens(s.appearance.custom)
      : (THEMES.find((t) => t.id === s.appearance.theme) ?? THEMES[0]).tokens;
  if (!s.appearance.accent) return base;
  return {
    ...base,
    accent: s.appearance.accent,
    accentText: luminance(s.appearance.accent) > 0.4 ? '#111111' : '#ffffff',
  };
}

export const FONTS: { id: FontId; name: string; stack: string; weight: number; dy: string }[] = [
  { id: 'inter', name: 'Grotesk', stack: "'Inter Variable', system-ui, sans-serif", weight: 600, dy: '-0.035em' },
  { id: 'oswald', name: 'Condensed', stack: "'Oswald Variable', 'Arial Narrow', sans-serif", weight: 500, dy: '-0.02em' },
  { id: 'mono', name: 'Mono', stack: "'JetBrains Mono Variable', ui-monospace, monospace", weight: 600, dy: '-0.03em' },
  { id: 'serif', name: 'Serif', stack: "'Fraunces Variable', Georgia, serif", weight: 560, dy: '-0.03em' },
];

const kebab = (k: string) => k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());

export function applyTheme(s: Settings, root: HTMLElement = document.documentElement) {
  const t = resolveTheme(s);
  for (const [k, v] of Object.entries(t)) {
    if (k === 'scheme') continue;
    root.style.setProperty(`--${kebab(k)}`, v);
  }
  root.dataset.scheme = t.scheme;
  root.dataset.theme = s.appearance.theme;
  root.style.colorScheme = t.scheme;
  const font = FONTS.find((f) => f.id === s.appearance.font) ?? FONTS[0];
  root.style.setProperty('--font-digit', font.stack);
  root.style.setProperty('--digit-weight', String(font.weight));
  root.style.setProperty('--glyph-dy', font.dy);
}
