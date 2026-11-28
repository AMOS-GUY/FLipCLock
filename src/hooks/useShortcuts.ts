import { useEffect } from 'react';
import { escape, runAction } from '../state/actions';
import { settingsStore, type ActionId } from '../state/settings';

/** Normalised key name used in shortcut settings ("Space", "r", "Escape", "?"). */
export function keyName(e: Pick<KeyboardEvent, 'key' | 'code'>): string {
  if (e.key === ' ' || e.code === 'Space') return 'Space';
  if (e.key.length === 1) return e.key.toLowerCase();
  return e.key;
}

export function displayKey(k: string): string {
  if (k === 'Space') return 'Space';
  if (k === 'Escape') return 'Esc';
  if (k.startsWith('Arrow')) return { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' }[k] ?? k;
  return k.length === 1 ? k.toUpperCase() : k;
}

/** Keys that should never trigger shortcuts while the user types. */
export function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = (el as HTMLInputElement).type;
    return !['checkbox', 'radio', 'button', 'submit', 'reset', 'color'].includes(type);
  }
  return false;
}

/** Set while the shortcut editor is capturing a key. */
export const captureState = { active: false };

export function findAction(key: string, shortcuts: Record<ActionId, string>): ActionId | null {
  for (const [id, k] of Object.entries(shortcuts) as [ActionId, string][]) {
    if (k && k === key) return id;
  }
  return null;
}

export function handleShortcut(e: KeyboardEvent): boolean {
  if (captureState.active || e.defaultPrevented || e.isComposing) return false;
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  const key = keyName(e);

  if (key === 'Escape') {
    if (isTypingTarget(e.target)) {
      (e.target as HTMLElement).blur();
      return true;
    }
    if (escape()) {
      e.preventDefault();
      return true;
    }
    return false;
  }

  if (isTypingTarget(e.target)) return false;
  // Let Space/Enter activate focused buttons and switches natively.
  const tag = (e.target as HTMLElement | null)?.tagName;
  if ((key === 'Space' || key === 'Enter') && (tag === 'BUTTON' || tag === 'A')) return false;

  if (key === 'F11') {
    e.preventDefault();
    runAction('fullscreen');
    return true;
  }

  const action = findAction(key, settingsStore.getState().settings.shortcuts);
  if (!action) return false;
  if (e.repeat && action !== 'lap') return false;
  e.preventDefault();
  runAction(action);
  return true;
}

export function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      handleShortcut(e);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
