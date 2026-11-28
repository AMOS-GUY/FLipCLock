import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App, flipDuration } from './App';
import { createCountdown } from './core/countdown';
import { MINUTE } from './core/duration';
import { initialStopwatch } from './core/stopwatch';
import { findAction, isTypingTarget, keyName } from './hooks/useShortcuts';
import { stopwatchStore, timerStore } from './state/engines';
import { defaultShortcuts, settingsStore } from './state/settings';
import { uiStore } from './state/ui';

beforeEach(() => {
  settingsStore.getState().reset();
  uiStore.setState({ mode: 'clock', panel: null, focusMode: false, ambient: false, mini: false, fullscreen: false, completion: null, toast: null });
  timerStore.setState({ cd: createCountdown(25 * MINUTE), title: '', repeat: false });
  stopwatchStore.setState({ sw: initialStopwatch, sessionStart: null });
});

const press = (key: string, target: Document | Element | Window = window) => act(() => void fireEvent.keyDown(target, { key }));

describe('shortcut helpers', () => {
  it('normalises keys', () => {
    expect(keyName({ key: ' ', code: 'Space' })).toBe('Space');
    expect(keyName({ key: 'R', code: 'KeyR' })).toBe('r');
    expect(keyName({ key: 'Escape', code: 'Escape' })).toBe('Escape');
  });

  it('recognises typing targets', () => {
    const input = document.createElement('input');
    const checkbox = Object.assign(document.createElement('input'), { type: 'checkbox' });
    expect(isTypingTarget(input)).toBe(true);
    expect(isTypingTarget(document.createElement('textarea'))).toBe(true);
    expect(isTypingTarget(checkbox)).toBe(false);
    expect(isTypingTarget(document.createElement('div'))).toBe(false);
  });

  it('maps keys to actions', () => {
    expect(findAction('Space', defaultShortcuts)).toBe('toggleRun');
    expect(findAction('f', defaultShortcuts)).toBe('fullscreen');
    expect(findAction('q', defaultShortcuts)).toBeNull();
  });

  it('caps flip duration so a seconds card always finishes within a second', () => {
    expect(flipDuration(1)).toBe(600);
    expect(flipDuration(0.6)).toBeLessThanOrEqual(860);
    expect(flipDuration(1.6)).toBeGreaterThanOrEqual(300);
  });
});

describe('App', () => {
  it('shows the live clock by default', () => {
    render(<App />);
    expect(screen.getByRole('timer', { name: 'Current time' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Clock' })).toHaveAttribute('aria-checked', 'true');
  });

  it('switches modes with the segmented control and number keys', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('radio', { name: 'Timer' }));
    expect(screen.getByRole('timer', { name: 'Time remaining' })).toHaveTextContent('25:00');
    press('2');
    expect(screen.getByRole('timer', { name: 'Elapsed time' })).toBeInTheDocument();
    press('t');
    expect(uiStore.getState().mode).toBe('timer');
  });

  it('starts, pauses and resets the stopwatch from the keyboard', () => {
    uiStore.setState({ mode: 'stopwatch' });
    render(<App />);
    press(' ');
    expect(stopwatchStore.getState().sw.status).toBe('running');
    press(' ');
    expect(stopwatchStore.getState().sw.status).toBe('paused');
    press('r');
    expect(stopwatchStore.getState().sw.status).toBe('idle');
  });

  it('ignores shortcuts while typing in a text field', async () => {
    uiStore.setState({ mode: 'timer' });
    const user = userEvent.setup();
    render(<App />);
    const title = screen.getByRole('textbox', { name: 'Timer title' });
    await user.type(title, 'read f t');
    expect(title).toHaveValue('read f t');
    expect(timerStore.getState().cd.status).toBe('idle');
    expect(uiStore.getState().mode).toBe('timer');
    expect(uiStore.getState().fullscreen).toBe(false);
  });

  it('uses quick presets and starts a countdown', async () => {
    uiStore.setState({ mode: 'timer' });
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: '5m' }));
    expect(screen.getByRole('timer', { name: 'Time remaining' })).toHaveTextContent('05:00');
    await user.click(screen.getByRole('button', { name: 'Start' }));
    expect(timerStore.getState().cd.status).toBe('running');
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
  });

  it('edits the duration with the h/m/s fields', async () => {
    uiStore.setState({ mode: 'timer' });
    const user = userEvent.setup();
    render(<App />);
    const min = screen.getByRole('spinbutton', { name: 'Minutes' });
    await user.clear(min);
    await user.type(min, '45{Enter}');
    expect(timerStore.getState().cd.durationMs).toBe(45 * MINUTE);
  });

  it('opens settings with a shortcut, closes with Escape, and switches theme', async () => {
    const user = userEvent.setup();
    render(<App />);
    press(',');
    const dialog = screen.getByRole('dialog', { name: 'Settings' });
    await user.click(within(dialog).getByRole('tab', { name: 'Appearance' }));
    await user.click(within(dialog).getByRole('radio', { name: /Paper/ }));
    expect(document.documentElement.dataset.theme).toBe('paper');
    expect(document.documentElement.dataset.scheme).toBe('light');
    press('Escape');
    expect(screen.queryByRole('dialog', { name: 'Settings' })).toBeNull();
  });

  it('applies reduced motion', async () => {
    const user = userEvent.setup();
    render(<App />);
    press(',');
    await user.click(screen.getByRole('tab', { name: 'Animation' }));
    await user.click(screen.getByRole('radio', { name: 'Reduced' }));
    expect(document.documentElement.dataset.motion).toBe('reduce');
    expect(settingsStore.getState().settings.animation.motion).toBe('reduce');
  });

  it('toggles seconds with S', () => {
    render(<App />);
    const timer = screen.getByRole('timer', { name: 'Current time' });
    expect(timer.querySelectorAll('.flip-card')).toHaveLength(6);
    press('s');
    expect(timer.querySelectorAll('.flip-card')).toHaveLength(4);
  });

  it('enters and exits focus mode and ambient mode', () => {
    uiStore.setState({ mode: 'pomodoro' });
    render(<App />);
    press('z');
    expect(screen.getByRole('dialog', { name: 'Focus mode' })).toBeInTheDocument();
    press('Escape');
    expect(screen.queryByRole('dialog', { name: 'Focus mode' })).toBeNull();
    press('a');
    expect(screen.getByRole('dialog', { name: /Ambient clock/ })).toBeInTheDocument();
    press('Escape');
    expect(uiStore.getState().ambient).toBe(false);
  });

  it('switches to the compact mini clock and back', () => {
    render(<App />);
    press('m');
    expect(uiStore.getState().mini).toBe(true);
    expect(screen.getByRole('button', { name: 'Back to full window' })).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Clock' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back to full window' }));
    expect(uiStore.getState().mini).toBe(false);
  });

  it('rebinds a shortcut', async () => {
    const user = userEvent.setup();
    render(<App />);
    press('?');
    const dialog = screen.getByRole('dialog', { name: 'Keyboard shortcuts' });
    await user.click(within(dialog).getByRole('button', { name: /Toggle fullscreen: F/ }));
    press('g');
    expect(settingsStore.getState().settings.shortcuts.fullscreen).toBe('g');
  });

  it('opens statistics', () => {
    render(<App />);
    press('h');
    expect(screen.getByRole('dialog', { name: 'Focus statistics' })).toHaveTextContent('No sessions yet');
  });
});
