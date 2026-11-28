/**
 * Desktop integration. Every function works in two environments:
 *  - inside Tauri (the real app), using native window/notification APIs;
 *  - in a plain browser (vite dev server, tests), using web fallbacks.
 * UI code never touches Tauri APIs directly.
 */
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { LogicalPosition, LogicalSize } from '@tauri-apps/api/dpi';
import { loadJSON, saveJSON } from '../state/persist';

export const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export type OsFamily = 'windows' | 'linux' | 'mac' | 'other';
export function osFamily(): OsFamily {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (/Windows/i.test(ua)) return 'windows';
  if (/Mac OS X|Macintosh/i.test(ua)) return 'mac';
  if (/Linux|X11/i.test(ua)) return 'linux';
  return 'other';
}

const win = () => getCurrentWindow();

export const NORMAL_MIN = { width: 480, height: 340 };
export const MINI_MIN = { width: 200, height: 84 };

/* ---------------- fullscreen ---------------- */

export async function setFullscreen(on: boolean): Promise<void> {
  if (isTauri) {
    await win().setFullscreen(on);
    return;
  }
  try {
    if (on && !document.fullscreenElement) await document.documentElement.requestFullscreen();
    else if (!on && document.fullscreenElement) await document.exitFullscreen();
  } catch {
    /* browser refused (e.g. not triggered by a gesture) */
  }
}

export async function isFullscreen(): Promise<boolean> {
  if (isTauri) return win().isFullscreen();
  return !!document.fullscreenElement;
}

/** Calls `cb` whenever fullscreen state may have changed. */
export function watchFullscreen(cb: (on: boolean) => void): () => void {
  if (isTauri) {
    let unlisten: UnlistenFn | null = null;
    let disposed = false;
    win()
      .onResized(async () => cb(await win().isFullscreen()))
      .then((u) => (disposed ? u() : (unlisten = u)))
      .catch(() => {});
    return () => {
      disposed = true;
      unlisten?.();
    };
  }
  const h = () => cb(!!document.fullscreenElement);
  document.addEventListener('fullscreenchange', h);
  return () => document.removeEventListener('fullscreenchange', h);
}

/* ---------------- always on top ---------------- */

export async function setAlwaysOnTop(on: boolean): Promise<void> {
  if (isTauri) await win().setAlwaysOnTop(on);
}

/* ---------------- mini mode ---------------- */

interface Bounds {
  width: number;
  height: number;
  x: number | null;
  y: number | null;
  maximized: boolean;
}

let normalBounds: Bounds | null = null;

async function currentBounds(): Promise<Bounds> {
  const w = win();
  const scale = await w.scaleFactor();
  const size = (await w.innerSize()).toLogical(scale);
  let x: number | null = null;
  let y: number | null = null;
  try {
    const pos = (await w.outerPosition()).toLogical(scale);
    x = pos.x;
    y = pos.y;
  } catch {
    /* Wayland does not expose window positions */
  }
  return { width: size.width, height: size.height, x, y, maximized: await w.isMaximized() };
}

export async function enterMiniWindow(opts: { alwaysOnTop: boolean; wide: boolean }): Promise<void> {
  if (!isTauri) return;
  const w = win();
  if (await w.isFullscreen()) await w.setFullscreen(false);
  normalBounds = await currentBounds();
  if (normalBounds.maximized) await w.unmaximize();
  const saved = loadJSON<{ width: number; height: number } | null>('mini.size', null);
  const size = saved ?? (opts.wide ? { width: 380, height: 128 } : { width: 300, height: 128 });
  await w.setDecorations(false);
  await w.setMinSize(new LogicalSize(MINI_MIN.width, MINI_MIN.height));
  await w.setSize(new LogicalSize(size.width, size.height));
  await w.setAlwaysOnTop(opts.alwaysOnTop);
}

export async function exitMiniWindow(opts: { alwaysOnTop: boolean }): Promise<void> {
  if (!isTauri) return;
  const w = win();
  try {
    const b = await currentBounds();
    saveJSON('mini.size', { width: Math.round(b.width), height: Math.round(b.height) });
  } catch {
    /* ignore */
  }
  await w.setDecorations(true);
  await w.setMinSize(new LogicalSize(NORMAL_MIN.width, NORMAL_MIN.height));
  const b = normalBounds ?? { width: 960, height: 620, x: null, y: null, maximized: false };
  await w.setSize(new LogicalSize(Math.max(b.width, NORMAL_MIN.width), Math.max(b.height, NORMAL_MIN.height)));
  if (b.x !== null && b.y !== null) {
    try {
      await w.setPosition(new LogicalPosition(b.x, b.y));
    } catch {
      /* not supported on Wayland */
    }
  }
  if (b.maximized) await w.maximize();
  await w.setAlwaysOnTop(opts.alwaysOnTop);
  normalBounds = null;
}

export function startWindowDrag(): void {
  if (isTauri) win().startDragging().catch(() => {});
}

/* ---------------- window size memory ---------------- */

export async function restoreWindowSize(): Promise<void> {
  if (!isTauri) return;
  const saved = loadJSON<{ width: number; height: number } | null>('window.size', null);
  if (saved && saved.width >= NORMAL_MIN.width && saved.height >= NORMAL_MIN.height) {
    await win().setSize(new LogicalSize(saved.width, saved.height));
  }
}

export function rememberWindowSize(isNormal: () => boolean): () => void {
  if (!isTauri) return () => {};
  let t: ReturnType<typeof setTimeout> | null = null;
  let unlisten: UnlistenFn | null = null;
  let disposed = false;
  win()
    .onResized(() => {
      if (t) clearTimeout(t);
      t = setTimeout(async () => {
        if (!isNormal()) return;
        const w = win();
        if ((await w.isFullscreen()) || (await w.isMaximized())) return;
        const size = (await w.innerSize()).toLogical(await w.scaleFactor());
        saveJSON('window.size', { width: Math.round(size.width), height: Math.round(size.height) });
      }, 600);
    })
    .then((u) => (disposed ? u() : (unlisten = u)))
    .catch(() => {});
  return () => {
    disposed = true;
    if (t) clearTimeout(t);
    unlisten?.();
  };
}

/* ---------------- notifications ---------------- */

let tauriPermission: boolean | null = null;

export async function ensureNotificationPermission(): Promise<boolean> {
  if (isTauri) {
    const n = await import('@tauri-apps/plugin-notification');
    if (tauriPermission === null) tauriPermission = await n.isPermissionGranted();
    if (!tauriPermission) tauriPermission = (await n.requestPermission()) === 'granted';
    return tauriPermission;
  }
  if (typeof Notification === 'undefined') return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  return (await Notification.requestPermission()) === 'granted';
}

/** Immediate notification (browser fallback path, or a native "test" notification). */
export async function notify(title: string, body: string): Promise<void> {
  try {
    if (!(await ensureNotificationPermission())) return;
    if (isTauri) {
      const n = await import('@tauri-apps/plugin-notification');
      n.sendNotification({ title, body });
    } else {
      new Notification(title, { body, silent: true });
    }
  } catch {
    /* notifications are best-effort */
  }
}

/* ---------------- native alert scheduler ---------------- */

/**
 * In the desktop app, completion notifications are scheduled in Rust against
 * the system wall clock. They fire on time even if the webview is throttled
 * in the background, and the Rust side wakes the UI with an event.
 */
export const nativeAlerts = isTauri;

export async function scheduleAlert(id: string, atWallMs: number, title: string, body: string, showNotification: boolean) {
  if (!isTauri) return;
  try {
    await invoke('schedule_alert', { id, atMs: Math.max(0, Math.round(atWallMs)), title, body, notify: showNotification });
  } catch (e) {
    console.warn('schedule_alert failed', e);
  }
}

export async function cancelAlert(id: string) {
  if (!isTauri) return;
  try {
    await invoke('cancel_alert', { id });
  } catch {
    /* ignore */
  }
}

export function onNativeAlert(cb: (id: string) => void): () => void {
  if (!isTauri) return () => {};
  let unlisten: UnlistenFn | null = null;
  let disposed = false;
  listen<string>('flip://alert', (e) => cb(e.payload))
    .then((u) => (disposed ? u() : (unlisten = u)))
    .catch(() => {});
  return () => {
    disposed = true;
    unlisten?.();
  };
}

/* ---------------- tray ---------------- */

export type TrayAction = 'toggle' | 'mini' | 'pin' | 'focus';

export function onTrayAction(cb: (a: TrayAction) => void): () => void {
  if (!isTauri) return () => {};
  let unlisten: UnlistenFn | null = null;
  let disposed = false;
  listen<TrayAction>('flip://tray', (e) => cb(e.payload))
    .then((u) => (disposed ? u() : (unlisten = u)))
    .catch(() => {});
  return () => {
    disposed = true;
    unlisten?.();
  };
}

export async function trayAvailable(): Promise<boolean> {
  if (!isTauri) return false;
  try {
    return await invoke<boolean>('tray_available');
  } catch {
    return false;
  }
}

export async function setCloseToTray(enabled: boolean): Promise<void> {
  if (!isTauri) return;
  try {
    await invoke('set_close_to_tray', { enabled });
  } catch {
    /* ignore */
  }
}

export async function setTrayStatus(text: string): Promise<void> {
  if (!isTauri) return;
  try {
    await invoke('set_tray_status', { text });
  } catch {
    /* ignore */
  }
}

/* ---------------- autostart ---------------- */

export async function setLaunchAtLogin(on: boolean): Promise<boolean> {
  if (!isTauri) return false;
  try {
    const a = await import('@tauri-apps/plugin-autostart');
    if (on) await a.enable();
    else await a.disable();
    return await a.isEnabled();
  } catch (e) {
    console.warn('autostart failed', e);
    return false;
  }
}

export async function getLaunchAtLogin(): Promise<boolean | null> {
  if (!isTauri) return null;
  try {
    const a = await import('@tauri-apps/plugin-autostart');
    return await a.isEnabled();
  } catch {
    return null;
  }
}
