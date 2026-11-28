import { act, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FlipLeaf, FlipMotionContext } from './FlipCard';
import { displayUnits, FlipDisplay, GEOMETRY, groupsOf } from './FlipDisplay';
import type { TextSource } from '../../state/sources';

function mutableSource(initial: string) {
  let value = initial;
  const subs = new Set<() => void>();
  const src: TextSource & { set(v: string): void } = {
    get: () => value,
    subscribe(cb) {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    set(v: string) {
      value = v;
      subs.forEach((s) => s());
    },
  };
  return src;
}

/** jsdom has no AnimationEvent, so build one with the property React reads. */
function animationEnd(el: Element, animationName: string) {
  // React may bind the prefixed name when the environment lacks AnimationEvent.
  for (const type of ['animationend', 'webkitAnimationEnd']) {
    const ev = new Event(type, { bubbles: true });
    Object.defineProperty(ev, 'animationName', { value: animationName });
    act(() => void el.dispatchEvent(ev));
  }
}

const glyphs = (el: Element, sel: string) => Array.from(el.querySelectorAll(`${sel} .flip-glyph`)).map((g) => g.textContent);

function renderLeaf(value: string, enabled = true) {
  const utils = render(
    <FlipMotionContext.Provider value={{ enabled, ms: 600 }}>
      <FlipLeaf value={value} />
    </FlipMotionContext.Provider>,
  );
  const rerender = (v: string, en = enabled) =>
    utils.rerender(
      <FlipMotionContext.Provider value={{ enabled: en, ms: 600 }}>
        <FlipLeaf value={v} />
      </FlipMotionContext.Provider>,
    );
  return { ...utils, rerender, card: () => utils.container.querySelector('.flip-card')! };
}

describe('FlipLeaf', () => {
  it('renders static halves and no animated layer when idle', () => {
    const { card } = renderLeaf('4');
    expect(card().classList.contains('is-flipping')).toBe(false);
    expect(card().querySelectorAll('.flip-flap')).toHaveLength(0);
    expect(glyphs(card(), '.flip-top:not(.flip-flap)')).toEqual(['4']);
    expect(glyphs(card(), '.flip-bottom:not(.flip-flap)')).toEqual(['4']);
  });

  it('does not animate when re-rendered with the same value', () => {
    const { rerender, card } = renderLeaf('4');
    rerender('4');
    expect(card().classList.contains('is-flipping')).toBe(false);
  });

  it('builds the correct layers for a flip: new top, old bottom, old flap, new flap', () => {
    const { rerender, card } = renderLeaf('4');
    rerender('5');
    const c = card();
    expect(c.classList.contains('is-flipping')).toBe(true);
    expect(glyphs(c, '.flip-top:not(.flip-flap)')).toEqual(['5']);
    expect(glyphs(c, '.flip-bottom:not(.flip-flap)')).toEqual(['4']);
    expect(glyphs(c, '.flip-flap-top')).toEqual(['4']);
    expect(glyphs(c, '.flip-flap-bottom')).toEqual(['5']);
    expect(c.querySelectorAll('.flip-shade')).toHaveLength(2);
  });

  it('settles on the new value when the landing animation ends', () => {
    const { rerender, card } = renderLeaf('4');
    rerender('5');
    const flap = card().querySelector('.flip-flap-bottom')!;
    // Ending some other animation (e.g. the shading) must not settle the card.
    animationEnd(flap, 'flip-brighten');
    expect(card().classList.contains('is-flipping')).toBe(true);
    animationEnd(flap, 'flip-land');
    expect(card().classList.contains('is-flipping')).toBe(false);
    expect(card().querySelectorAll('.flip-flap')).toHaveLength(0);
    expect(glyphs(card(), '.flip-bottom')).toEqual(['5']);
  });

  it('restarts cleanly from the in-flight value when changed mid-flip', () => {
    const { rerender, card } = renderLeaf('1');
    rerender('2');
    const firstFlap = card().querySelector('.flip-flap-top');
    rerender('3');
    const c = card();
    expect(c.querySelector('.flip-flap-top')).not.toBe(firstFlap); // remounted
    expect(glyphs(c, '.flip-flap-top')).toEqual(['2']);
    expect(glyphs(c, '.flip-flap-bottom')).toEqual(['3']);
    expect(glyphs(c, '.flip-bottom:not(.flip-flap)')).toEqual(['2']);
    expect(glyphs(c, '.flip-top:not(.flip-flap)')).toEqual(['3']);
  });

  it('swaps instantly with no animated layer under reduced motion', () => {
    const { rerender, card } = renderLeaf('7', false);
    rerender('8', false);
    expect(card().classList.contains('is-flipping')).toBe(false);
    expect(card().querySelectorAll('.flip-flap')).toHaveLength(0);
    expect(glyphs(card(), '.flip-half')).toEqual(['8', '8']);
  });

  it('does not replay a stale flip when motion is re-enabled', () => {
    const { rerender, card } = renderLeaf('7', false);
    rerender('8', false);
    rerender('8', true);
    expect(card().classList.contains('is-flipping')).toBe(false);
  });

  it('renders spaces as a blank card', () => {
    const { card } = renderLeaf(' ');
    expect(glyphs(card(), '.flip-top')[0]).toBe(' ');
  });
});

describe('FlipDisplay', () => {
  it('groups characters between colons', () => {
    expect(groupsOf('##:##:##')).toEqual([
      { start: 0, end: 2 },
      { start: 3, end: 5 },
      { start: 6, end: 8 },
    ]);
    expect(groupsOf('##:##')).toHaveLength(2);
  });

  it('computes layout width units', () => {
    const g = groupsOf('##:##');
    expect(displayUnits(g, 'split', false)).toBeCloseTo(4 * GEOMETRY.splitWidth + 2 * GEOMETRY.cardGap + GEOMETRY.separator);
    expect(displayUnits(g, 'paired', true)).toBeCloseTo(2 * GEOMETRY.pairedWidth(2) + GEOMETRY.separator + GEOMETRY.period);
  });

  it('renders one card per digit (split) or per pair (paired)', () => {
    const src = mutableSource('09:41:07');
    const { container, rerender } = render(<FlipDisplay source={src} layout="split" label="Time" />);
    expect(container.querySelectorAll('.flip-card')).toHaveLength(6);
    expect(container.querySelectorAll('.flip-sep')).toHaveLength(2);
    rerender(<FlipDisplay source={src} layout="paired" label="Time" />);
    expect(container.querySelectorAll('.flip-card')).toHaveLength(3);
  });

  it('only flips the cards whose characters changed', () => {
    const src = mutableSource('09:41:07');
    const { container } = render(<FlipDisplay source={src} layout="split" label="Time" />);
    act(() => src.set('09:41:08'));
    const flipping = Array.from(container.querySelectorAll('.flip-card')).map((c) => c.classList.contains('is-flipping'));
    expect(flipping).toEqual([false, false, false, false, false, true]);
    // 41:08 → 42:00 changes the minutes-ones and seconds-ones cards only;
    // the seconds-tens card shows 0 before and after, so it must not flip.
    act(() => src.set('09:42:00'));
    const after = Array.from(container.querySelectorAll('.flip-card')).map((c) => c.classList.contains('is-flipping'));
    expect(after).toEqual([false, false, false, true, false, true]);
  });

  it('exposes the value to assistive technology', () => {
    const src = mutableSource('25:00');
    const { getByRole } = render(<FlipDisplay source={src} layout="split" label="Time remaining" />);
    const timer = getByRole('timer', { name: 'Time remaining' });
    expect(timer.textContent).toContain('25:00');
  });

  it('renders the AM/PM card when a period source has text', () => {
    const src = mutableSource('02:30');
    const period = mutableSource('PM');
    const { container } = render(<FlipDisplay source={src} periodSource={period} layout="split" label="Time" />);
    expect(container.querySelector('.flip-card--period')).not.toBeNull();
    act(() => period.set(''));
    expect(container.querySelector('.flip-card--period')).toBeNull();
  });
});
