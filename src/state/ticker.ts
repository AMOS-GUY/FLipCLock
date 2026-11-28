import { createStore } from 'zustand/vanilla';
import { timeline } from '../core/timeline';

/**
 * The single source of "now" for the UI.
 *
 * Instead of a fixed-rate interval, the ticker asks each registered waker how
 * long until its display next changes and sleeps exactly that long (clock:
 * until the next wall-clock second; countdowns: until their next second
 * boundary). A waker returning 0 requests per-frame updates (stopwatch
 * centiseconds). This keeps flips aligned to real second boundaries while
 * idling the CPU between them.
 *
 * Note that the ticker only drives *display*. Timer correctness never depends
 * on it: every value is recomputed from timestamps.
 */
export interface TickState {
  /** Timeline time (monotonic, sleep-aware). */
  now: number;
  /** Wall-clock epoch time, for the live clock. */
  wall: number;
}

export const tickStore = createStore<TickState>(() => ({ now: timeline.now(), wall: Date.now() }));

export type Waker = (t: TickState) => number | null;

const wakers = new Set<Waker>();
const listeners = new Set<(t: TickState) => void>();
let timer: ReturnType<typeof setTimeout> | null = null;
let frame: number | null = null;
let heartbeat: ReturnType<typeof setInterval> | null = null;
let running = false;

export function registerWaker(w: Waker): () => void {
  wakers.add(w);
  reschedule();
  return () => {
    wakers.delete(w);
    reschedule();
  };
}

/** Called on every tick (display or heartbeat) — used by the engine runner. */
export function onTick(fn: (t: TickState) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function tickNow(): TickState {
  const t = { now: timeline.now(), wall: Date.now() };
  tickStore.setState(t);
  for (const l of listeners) l(t);
  return t;
}

function nextDelay(t: TickState): number {
  let best = 1000;
  for (const w of wakers) {
    const d = w(t);
    if (d !== null && d < best) best = d;
  }
  return Math.max(0, best);
}

let inLoop = false;

function clearScheduled() {
  if (timer) clearTimeout(timer);
  if (frame !== null) cancelAnimationFrame(frame);
  timer = null;
  frame = null;
}

function loop() {
  clearScheduled();
  if (!running) return;
  inLoop = true;
  let t: TickState;
  try {
    t = tickNow();
  } finally {
    inLoop = false;
  }
  const delay = nextDelay(t);
  const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
  if (delay === 0 && !hidden && typeof requestAnimationFrame === 'function') {
    frame = requestAnimationFrame(loop);
  } else {
    // +4 ms lands just after the boundary rather than a hair before it.
    timer = setTimeout(loop, Math.max(16, delay === 0 ? 250 : delay + 4));
  }
}

/** Re-evaluate the next wake-up (after a timer starts, pauses, …). */
export function reschedule() {
  // Changes made while a tick is being processed are picked up by that tick.
  if (!running || inLoop) return;
  loop();
}

export function startTicker() {
  if (running) return;
  running = true;
  loop();
  // Safety net: completions are processed even if display wakers misbehave
  // or the webview throttles timers in the background.
  heartbeat = setInterval(() => {
    const t = { now: timeline.now(), wall: Date.now() };
    for (const l of listeners) l(t);
  }, 1000);
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', reschedule);
}

export function stopTicker() {
  running = false;
  clearScheduled();
  if (heartbeat) clearInterval(heartbeat);
  heartbeat = null;
  if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', reschedule);
}

/** Milliseconds until the next whole wall-clock second. */
export const untilNextWallSecond = (t: TickState) => 1000 - (t.wall % 1000);

/** Milliseconds until a countdown with `remaining` ms left changes its ceil-second display. */
export const untilCountdownChange = (remaining: number) => {
  const r = remaining % 1000;
  return r === 0 ? 1000 : r;
};
