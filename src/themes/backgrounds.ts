/**
 * Built-in backgrounds are pure CSS (gradients + an inline SVG grain), so
 * they cost nothing to load, never touch the network, and adapt to the
 * active theme's colours through CSS variables.
 */
export const GRADIENTS: { id: string; name: string; css: string }[] = [
  { id: 'nocturne', name: 'Nocturne', css: 'linear-gradient(160deg, #0f1020 0%, #191a2c 55%, #0b0b14 100%)' },
  { id: 'ember', name: 'Ember', css: 'linear-gradient(160deg, #1b0f0a 0%, #2a1911 55%, #120a07 100%)' },
  { id: 'tide', name: 'Tide', css: 'linear-gradient(165deg, #04121b 0%, #0b2630 60%, #05141a 100%)' },
  { id: 'moss', name: 'Moss', css: 'linear-gradient(160deg, #0b130e 0%, #18261b 60%, #0a100c 100%)' },
  { id: 'slate', name: 'Slate', css: 'linear-gradient(170deg, #16181d 0%, #22252c 60%, #121317 100%)' },
  { id: 'dawn', name: 'Dawn', css: 'linear-gradient(165deg, #efe7dc 0%, #e3d8cc 60%, #d9cfc4 100%)' },
];

const grain =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .5 0 0 0 0 .5 0 0 0 0 .5 0 0 0 .07 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

export const SCENES: { id: string; name: string; css: string }[] = [
  {
    id: 'glow',
    name: 'Glow',
    css: 'radial-gradient(90% 70% at 50% 42%, var(--bg-glow), transparent 70%), var(--bg)',
  },
  {
    id: 'horizon',
    name: 'Horizon',
    css: 'radial-gradient(140% 55% at 50% 100%, var(--bg-glow), transparent 60%), linear-gradient(180deg, var(--bg) 0%, var(--surface) 100%)',
  },
  {
    id: 'grain',
    name: 'Grain',
    css: `${grain}, radial-gradient(120% 90% at 50% 40%, var(--surface), var(--bg) 75%)`,
  },
  {
    id: 'aurora',
    name: 'Aurora',
    css: 'radial-gradient(45% 40% at 22% 28%, var(--bg-glow), transparent 70%), radial-gradient(50% 45% at 80% 75%, var(--bg-glow), transparent 70%), var(--bg)',
  },
  {
    id: 'vignette',
    name: 'Vignette',
    css: 'radial-gradient(75% 75% at 50% 50%, transparent 40%, rgba(0,0,0,0.45) 100%), var(--bg)',
  },
];

export function backgroundCss(bg: { kind: string; solid: string; gradient: string; scene: string }): string {
  switch (bg.kind) {
    case 'solid':
      return bg.solid;
    case 'gradient':
      return (GRADIENTS.find((g) => g.id === bg.gradient) ?? GRADIENTS[0]).css;
    case 'scene':
      return (SCENES.find((s) => s.id === bg.scene) ?? SCENES[0]).css;
    case 'image':
      return 'var(--bg)';
    default:
      return SCENES[0].css;
  }
}

/* ---------------- custom image storage (IndexedDB) ---------------- */

const DB = 'flip-assets';
const STORE = 'files';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveBackgroundImage(file: Blob): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(file, 'background');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function loadBackgroundImage(): Promise<Blob | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await openDb();
    const blob = await new Promise<Blob | null>((resolve, reject) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get('background');
      req.onsuccess = () => resolve((req.result as Blob) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return blob;
  } catch {
    return null;
  }
}

export async function clearBackgroundImage(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete('background');
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    /* ignore */
  }
}
