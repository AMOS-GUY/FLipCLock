/**
 * Local persistence. Everything FLIP stores lives in the webview's
 * localStorage (and IndexedDB for background images), which Tauri keeps in the
 * per-user app data directory, so data survives restarts and never leaves the
 * machine.
 */
const PREFIX = 'flip.';

export function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = globalThis.localStorage?.getItem(PREFIX + key);
    if (raw == null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveJSON(key: string, value: unknown): void {
  try {
    globalThis.localStorage?.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* storage full or unavailable: the app keeps working in memory */
  }
}

export function removeKey(key: string): void {
  try {
    globalThis.localStorage?.removeItem(PREFIX + key);
  } catch {
    /* ignore */
  }
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Merge saved data over defaults. Only keys that exist in `defaults` are kept
 * and values must match the default's type, so settings written by an older
 * (or corrupted) version can never break the app. Objects whose defaults are
 * empty (maps such as custom records) accept any saved keys.
 */
export function mergeDefaults<T>(defaults: T, saved: unknown): T {
  if (saved === undefined || saved === null) return defaults;
  if (Array.isArray(defaults)) return (Array.isArray(saved) ? saved : defaults) as T;
  if (isPlainObject(defaults)) {
    if (!isPlainObject(saved)) return defaults;
    const keys = Object.keys(defaults);
    if (keys.length === 0) return { ...saved } as T;
    const out: Record<string, unknown> = {};
    for (const k of keys) out[k] = mergeDefaults((defaults as Record<string, unknown>)[k], saved[k]);
    return out as T;
  }
  if (defaults === null) return saved as T;
  return (typeof saved === typeof defaults ? saved : defaults) as T;
}
