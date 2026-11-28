/**
 * FLIP's sounds are synthesised at runtime with the Web Audio API — no audio
 * files, no licensing questions, nothing downloaded. Each voice is a small
 * additive-synthesis bell/marimba model with soft attacks and long natural
 * decays so alerts are noticeable without being startling.
 */
import type { SoundId } from '../state/settings';

export const SOUNDS: { id: SoundId; label: string }[] = [
  { id: 'chime', label: 'Chime' },
  { id: 'bowl', label: 'Singing bowl' },
  { id: 'marimba', label: 'Marimba' },
  { id: 'bells', label: 'Bells' },
];

type Ctor = typeof AudioContext;
let ctx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (ctx) return ctx;
  const C: Ctor | undefined =
    typeof window !== 'undefined'
      ? (window.AudioContext ?? (window as unknown as { webkitAudioContext?: Ctor }).webkitAudioContext)
      : undefined;
  if (!C) return null;
  try {
    ctx = new C();
  } catch {
    ctx = null;
  }
  return ctx;
}

/** Call from a user gesture so later (background) playback is allowed. */
export function unlockAudio(): void {
  const c = getCtx();
  if (c && c.state === 'suspended') c.resume().catch(() => {});
}

interface Partial {
  ratio: number;
  gain: number;
  decay: number;
  detune?: number;
}

interface Note {
  freq: number;
  at: number;
  partials: Partial[];
  attack?: number;
  type?: OscillatorType;
}

function play(notes: Note[], volume: number) {
  const c = getCtx();
  if (!c || volume <= 0) return;
  if (c.state === 'suspended') c.resume().catch(() => {});
  const master = c.createGain();
  // Perceptual curve: slider position squared.
  master.gain.value = Math.min(1, volume * volume) * 0.55;
  const soften = c.createBiquadFilter();
  soften.type = 'lowpass';
  soften.frequency.value = 6500;
  master.connect(soften).connect(c.destination);

  const t0 = c.currentTime + 0.02;
  let end = t0;
  for (const n of notes) {
    for (const p of n.partials) {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = n.type ?? 'sine';
      osc.frequency.value = n.freq * p.ratio;
      if (p.detune) osc.detune.value = p.detune;
      const start = t0 + n.at;
      const attack = n.attack ?? 0.006;
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(p.gain, start + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, start + attack + p.decay);
      osc.connect(g).connect(master);
      osc.start(start);
      osc.stop(start + attack + p.decay + 0.05);
      end = Math.max(end, start + attack + p.decay + 0.1);
    }
  }
  setTimeout(() => master.disconnect(), (end - c.currentTime + 0.2) * 1000);
}

const bell = (freq: number, at: number, scale = 1): Note => ({
  freq,
  at,
  attack: 0.004,
  partials: [
    { ratio: 1, gain: 0.5 * scale, decay: 2.4 },
    { ratio: 2.01, gain: 0.16 * scale, decay: 1.5 },
    { ratio: 2.76, gain: 0.09 * scale, decay: 0.9 },
    { ratio: 5.4, gain: 0.025 * scale, decay: 0.35 },
  ],
});

const marimba = (freq: number, at: number): Note => ({
  freq,
  at,
  attack: 0.003,
  partials: [
    { ratio: 1, gain: 0.55, decay: 0.9 },
    { ratio: 3.98, gain: 0.12, decay: 0.18 },
    { ratio: 9.2, gain: 0.03, decay: 0.06 },
  ],
});

const voices: Record<SoundId, () => Note[]> = {
  chime: () => [bell(880, 0), bell(659.25, 0.22, 0.85)],
  bowl: () => [
    {
      freq: 196,
      at: 0,
      attack: 0.06,
      partials: [
        { ratio: 1, gain: 0.45, decay: 4.5 },
        { ratio: 1, gain: 0.25, decay: 4.2, detune: 9 },
        { ratio: 2.71, gain: 0.16, decay: 3.2 },
        { ratio: 2.71, gain: 0.08, decay: 3, detune: -7 },
        { ratio: 5.12, gain: 0.05, decay: 1.6 },
      ],
    },
  ],
  marimba: () => [marimba(523.25, 0), marimba(659.25, 0.14), marimba(783.99, 0.28), marimba(1046.5, 0.46)],
  bells: () => [bell(783.99, 0, 0.8), bell(987.77, 0.18, 0.75), bell(1174.66, 0.36, 0.7)],
};

export function playSound(id: SoundId, volume: number) {
  play((voices[id] ?? voices.chime)(), volume);
}

/** Gentle single "almost done" tone. */
export function playWarning(volume: number) {
  play([{ freq: 1318.5, at: 0, attack: 0.01, partials: [{ ratio: 1, gain: 0.22, decay: 0.7 }, { ratio: 2, gain: 0.04, decay: 0.3 }] }], volume);
}

/** Optional soft mechanical flap click, mixed very low. */
export function playFlip(volume: number) {
  const c = getCtx();
  if (!c || volume <= 0 || c.state !== 'running') return;
  const len = Math.floor(c.sampleRate * 0.03);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 6);
  const src = c.createBufferSource();
  src.buffer = buf;
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 2200;
  bp.Q.value = 0.9;
  const g = c.createGain();
  g.gain.value = 0.12 * volume * volume;
  src.connect(bp).connect(g).connect(c.destination);
  src.start();
}
