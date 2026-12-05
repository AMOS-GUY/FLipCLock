// Unit tests for the desklet's pure logic. Run: npm run desklet:test
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadCore } from '../scripts/load-core.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, '..', 'flip-clock@amosguy', 'files', 'flip-clock@amosguy');
const C = loadCore(join(pkg, 'lib', 'core.js'));
const T = loadCore(join(pkg, 'lib', 'themes.js'));
const { MINUTE, SECOND, HOUR } = C;
const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`);

test('clock faces: 24-hour, 12-hour, leading zero and AM/PM', () => {
  const o = { use24h: true, showSeconds: true, leadingZero: true, showPeriod: true };
  assert.deepEqual({ ...C.clockFaces(9, 5, 7, o) }, { hours: '09', minutes: '05', seconds: '07', period: null });
  assert.equal(C.clockFaces(0, 0, 0, o).hours, '00');
  const twelve = { ...o, use24h: false };
  assert.equal(C.clockFaces(0, 1, 2, twelve).hours, '12');
  assert.equal(C.clockFaces(0, 1, 2, twelve).period, 'AM');
  assert.equal(C.clockFaces(13, 0, 0, twelve).hours, '01');
  assert.equal(C.clockFaces(12, 0, 0, twelve).period, 'PM');
  assert.equal(C.clockFaces(13, 0, 0, { ...twelve, leadingZero: false }).hours, ' 1');
  assert.equal(C.clockFaces(13, 0, 0, { ...twelve, showPeriod: false }).period, null);
  assert.equal(C.clockFaces(13, 0, 0, { ...o, showSeconds: false }).seconds, null);
});

test('duration faces round up and add hours only when needed', () => {
  assert.deepEqual({ ...C.durationFaces(25 * MINUTE) }, { hours: null, minutes: '25', seconds: '00' });
  assert.equal(C.durationFaces(25 * MINUTE - 1).seconds, '00');
  assert.equal(C.durationFaces(25 * MINUTE - 1).minutes, '25');
  assert.equal(C.durationFaces(1).seconds, '01');
  assert.equal(C.durationFaces(0).seconds, '00');
  assert.equal(C.durationFaces(-50).seconds, '00');
  assert.deepEqual({ ...C.durationFaces(90 * MINUTE) }, { hours: '01', minutes: '30', seconds: '00' });
});

test('scheduling wakes exactly at the next visible change', () => {
  assert.equal(C.msUntilNext(10_250, SECOND), 750);
  assert.equal(C.msUntilNext(10_000, SECOND), 1000);
  assert.equal(C.msUntilNext(61_000, MINUTE), 59_000);
  // Display is ceil-rounded: 2.3 s shows "3" until 2.0 s, i.e. 300 ms.
  assert.equal(C.countdownDelay(2300), 300);
  assert.equal(C.countdownDelay(2000), 1000);
  assert.equal(C.countdownDelay(1), 1);
  assert.equal(C.countdownDelay(0), 0);
});

test('countdown: timestamp-based start, pause, resume and finish', () => {
  let c = C.countdownCreate(10 * SECOND);
  assert.equal(c.status, 'idle');
  c = C.countdownStart(c, 1_000);
  assert.equal(c.endsAt, 11_000);
  assert.equal(C.countdownRemaining(c, 4_000), 7_000);
  c = C.countdownPause(c, 4_000);
  assert.equal(c.status, 'paused');
  assert.equal(C.countdownRemaining(c, 999_999), 7_000, 'paused time does not move');
  c = C.countdownStart(c, 100_000);
  assert.equal(c.endsAt, 107_000);
  let r = C.countdownTick(c, 106_999);
  assert.equal(r.finished, false);
  r = C.countdownTick(c, 107_000);
  assert.equal(r.finished, true);
  assert.equal(r.state.status, 'done');
  assert.equal(C.countdownTick(r.state, 200_000).finished, false, 'finishes only once');
  assert.equal(C.countdownStart(r.state, 300_000).remainingMs, 10 * SECOND, 'restart after done uses full length');
});

test('countdown: +1 minute, reset, limits', () => {
  let c = C.countdownStart(C.countdownCreate(MINUTE), 0);
  c = C.countdownAdd(c, MINUTE, 30_000);
  assert.equal(c.endsAt, 2 * MINUTE);
  const done = C.countdownTick(c, 3 * MINUTE).state;
  const again = C.countdownAdd(done, MINUTE, 500_000);
  assert.equal(again.status, 'running');
  assert.equal(again.endsAt, 500_000 + MINUTE);
  const idle = C.countdownAdd(C.countdownCreate(MINUTE), MINUTE, 0);
  assert.equal(idle.durationMs, 2 * MINUTE);
  assert.equal(C.countdownReset(c).status, 'idle');
  assert.equal(C.countdownCreate(0).durationMs, MINUTE);
  assert.equal(C.countdownCreate(1000 * HOUR).durationMs, C.MAX_DURATION);
});

test('countdown: restore survives a restart and rejects garbage', () => {
  const running = C.countdownStart(C.countdownCreate(5 * MINUTE), 1_000);
  const restored = C.countdownRestore(JSON.parse(JSON.stringify(running)), 25 * MINUTE);
  assert.equal(restored.status, 'running');
  assert.equal(restored.endsAt, running.endsAt);
  for (const junk of [null, 'x', {}, { status: 'flying' }, { status: 'running' }])
    assert.equal(C.countdownRestore(junk, 25 * MINUTE).status, 'idle');
  assert.equal(C.countdownRestore({ status: 'idle', durationMs: 7 * MINUTE }, 1).remainingMs, 7 * MINUTE);
});

test('pomodoro: focus → short ×3 → long, cycle dots reset after the long break', () => {
  const cfg = C.pomodoroConfig({ focusMin: 25, shortMin: 5, longMin: 15, longEvery: 4, autoStartBreaks: false });
  let s = C.pomodoroCreate(cfg);
  const phases = [];
  for (let i = 0; i < 9; i++) {
    s = C.pomodoroNext(s, cfg);
    phases.push(`${s.phase}:${s.done}`);
  }
  assert.deepEqual(phases, ['short:1', 'focus:1', 'short:2', 'focus:2', 'short:3', 'focus:3', 'long:4', 'focus:0', 'short:1']);
});

test('pomodoro: auto-start chains from the scheduled end, not from "now"', () => {
  const cfg = C.pomodoroConfig({ focusMin: 25, shortMin: 5, longEvery: 4, autoStartBreaks: true, autoStartFocus: true });
  let s = C.pomodoroStart(C.pomodoroCreate(cfg), 0);
  // Wake up 2 s late: the break still ends 5 min after the focus ended.
  const r = C.pomodoroTick(s, cfg, 25 * MINUTE + 2000);
  assert.deepEqual([...r.ended], ['focus']);
  assert.equal(r.state.phase, 'short');
  assert.equal(r.state.endsAt, 30 * MINUTE);
  // A long suspend walks through several phases at once.
  const r2 = C.pomodoroTick(r.state, cfg, 61 * MINUTE);
  // short 25–30, focus 30–55, short 55–60, focus 60–85 (running).
  assert.deepEqual([...r2.ended], ['short', 'focus', 'short']);
  assert.equal(r2.state.phase, 'focus');
  assert.equal(r2.state.done, 2);
  assert.equal(r2.state.endsAt, 85 * MINUTE);
});

test('pomodoro: without auto-start the next phase waits', () => {
  const cfg = C.pomodoroConfig({ autoStartBreaks: false });
  const s = C.pomodoroStart(C.pomodoroCreate(cfg), 0);
  const r = C.pomodoroTick(s, cfg, 26 * MINUTE);
  assert.equal(r.state.status, 'idle');
  assert.equal(r.state.phase, 'short');
  assert.equal(C.pomodoroRemaining(r.state, 99 * MINUTE), 5 * MINUTE);
});

test('pomodoro: pause, skip, config changes and restore', () => {
  const cfg = C.pomodoroConfig({});
  let s = C.pomodoroStart(C.pomodoroCreate(cfg), 0);
  s = C.pomodoroPause(s, 10 * MINUTE);
  assert.equal(s.remainingMs, 15 * MINUTE);
  s = C.pomodoroSkip(s, cfg, 11 * MINUTE);
  assert.equal(s.phase, 'short');
  assert.equal(s.status, 'idle');
  const running = C.pomodoroSkip(C.pomodoroStart(C.pomodoroCreate(cfg), 0), cfg, 1000);
  assert.equal(running.status, 'running');
  assert.equal(running.endsAt, 1000 + 5 * MINUTE);
  const longer = C.pomodoroConfig({ focusMin: 50, longEvery: 2 });
  const applied = C.pomodoroApplyConfig({ ...C.pomodoroCreate(cfg), done: 3 }, longer);
  assert.equal(applied.remainingMs, 50 * MINUTE);
  assert.equal(applied.done, 1);
  assert.equal(C.pomodoroRestore({ phase: 'nap', status: 'idle' }, cfg).phase, 'focus');
  assert.equal(C.pomodoroRestore(JSON.parse(JSON.stringify(running)), cfg).endsAt, running.endsAt);
});

test('pomodoro config is clamped', () => {
  const c = C.pomodoroConfig({ focusMin: 0, shortMin: 999, longEvery: 1 });
  assert.equal(c.focusMs, 25 * MINUTE, '0 falls back to the default');
  assert.equal(c.shortMs, 60 * MINUTE);
  assert.equal(c.longEvery, 2);
});

test('flip duration uses the desktop app formula', () => {
  assert.equal(C.flipDuration(1), 600);
  assert.ok(C.flipDuration(0.6) <= 860);
  assert.ok(C.flipDuration(1.6) >= 300);
  // A seconds card must land before the next second.
  assert.ok(C.flipTotal(C.flipDuration(0.6)) < 1000);
});

test('cubic-bezier matches CSS reference values', () => {
  const ease = C.cubicBezier(0.25, 0.1, 0.25, 1);
  close(ease(0.5), 0.8024033877399112, 1e-4);
  const linear = C.cubicBezier(0, 0, 1, 1);
  close(linear(0.3), 0.3, 1e-4);
  assert.equal(ease(0), 0);
  assert.equal(ease(1), 1);
});

test('flip frames follow the app timeline: fold, land, bounce, settle', () => {
  const D = 600;
  const I = C.FLIP_INTENSITY.normal;
  const f0 = C.flipFrame(0, D, I);
  assert.equal(f0.topAngle, 0);
  assert.equal(f0.topVisible, true);
  assert.equal(f0.bottomVisible, false);
  close(f0.revealShade, I.shade * 0.9);
  const mid = C.flipFrame(0.25 * D, D, I);
  assert.ok(mid.topAngle > 0 && mid.topAngle < 45, 'accelerating fold is still early at half time');
  const half = C.flipFrame(0.5 * D, D, I);
  assert.equal(half.topVisible, false);
  assert.equal(half.bottomVisible, true);
  close(half.bottomAngle, 90);
  const landed = C.flipFrame((0.5 + 0.46 * 0.54) * D, D, I);
  close(landed.bottomAngle, 0, 1e-3);
  close(landed.bottomShade, 0, 1e-9);
  const peak = C.flipFrame((0.5 + 0.46 * 0.76) * D, D, I);
  close(peak.bottomAngle, I.bounce, 1e-3);
  const end = C.flipFrame(0.96 * D, D, I);
  close(end.bottomAngle, 0, 1e-3);
  assert.equal(end.done, true);
  assert.equal(C.flipFrame(0.95 * D, D, I).done, false);
  // Angles never go out of range and shades stay translucent.
  for (let ms = 0; ms <= D; ms += 7) {
    const f = C.flipFrame(ms, D, C.FLIP_INTENSITY.dramatic);
    assert.ok(f.topAngle >= 0 && f.topAngle <= 90);
    assert.ok(f.bottomAngle >= -0.001 && f.bottomAngle <= 90);
    for (const k of ['topShade', 'bottomShade', 'revealShade', 'castShade'])
      assert.ok(f[k] >= 0 && f[k] < 1, `${k} ${f[k]}`);
  }
});

test('perspective matrix folds about the hinge with a per-card vanishing point', () => {
  const W = 70, H = 100, P = H / 2, dist = H * 4.2;
  const id = C.flapMatrix(W, P, 0, dist, 1);
  assert.deepEqual([...C.projectPoint(id, 10, 20)].map((v) => Math.round(v * 1e6) / 1e6), [10, 20]);
  // Hinge points never move.
  for (const a of [10, 45, 80]) {
    const m = C.flapMatrix(W, P, a, dist, 1);
    const [x, y] = C.projectPoint(m, 0, P);
    close(x, 0, 1e-9);
    close(y, P, 1e-9);
  }
  // At 90° the top half collapses onto the hinge line.
  close(C.projectPoint(C.flapMatrix(W, P, 90, dist, 1), 0, 0)[1], P, 1e-9);
  // Mid-fold, the free top edge comes towards the viewer: shorter (cos) but
  // wider than the hinge, i.e. a trapezoid, symmetric about the centre.
  const m = C.flapMatrix(W, P, 60, dist, 1);
  const [lx, ly] = C.projectPoint(m, 0, 0);
  const [rx] = C.projectPoint(m, W, 0);
  assert.ok(rx - lx > W, 'top edge is wider in perspective');
  close((lx + rx) / 2, W / 2, 1e-9);
  assert.ok(ly > P - P * Math.cos(Math.PI / 3) - 5 && ly < P, 'top edge is above the hinge');
  // Bottom flap (hinge at its top): bottom edge widens when tilted towards the viewer.
  const b = C.flapMatrix(W, 0, 60, dist, -1);
  const [blx, bly] = C.projectPoint(b, 0, P);
  const [brx] = C.projectPoint(b, W, P);
  assert.ok(brx - blx > W);
  assert.ok(bly > 0 && bly < P);
});

test('colour helpers parse Cinnamon colour chooser values', () => {
  assert.deepEqual([...C.parseColor('rgb(154,168,239)')], [154, 168, 239, 1]);
  assert.deepEqual([...C.parseColor('rgba(10, 20, 30, 0.5)')], [10, 20, 30, 0.5]);
  assert.deepEqual([...C.parseColor('#abc')], [170, 187, 204, 1]);
  assert.equal(C.rgba('#000000', 0.5), 'rgba(0,0,0,0.5)');
  assert.equal(C.mix('#000000', '#ffffff', 0.5), '#808080');
  close(C.contrastRatio('#000000', '#ffffff'), 21, 1e-9);
  const t = C.resolveTokens(T.THEMES, 'ocean', 'rgb(255,255,255)');
  assert.equal(t.accent, 'rgb(255,255,255)');
  assert.equal(t.accentText, '#111111');
  assert.equal(C.resolveTokens(T.THEMES, 'nope', null).bg, T.THEMES.midnight.bg);
});

test('every theme is complete and its digits are readable', () => {
  const required = ['scheme', 'bg', 'text', 'textMuted', 'accent', 'accentText', 'cardTop', 'cardBottom',
    'cardSlit', 'cardDigit', 'cardShadow', 'line', 'surfaceRaised', 'digitGlow'];
  assert.deepEqual([...T.THEME_ORDER], ['midnight', 'obsidian', 'warm', 'amber', 'cream', 'paper', 'ocean', 'forest']);
  for (const id of T.THEME_ORDER) {
    for (const k of required) assert.ok(T.THEMES[id][k], `${id}.${k}`);
    for (const face of ['cardTop', 'cardBottom'])
      assert.ok(C.contrastRatio(T.THEMES[id].cardDigit, T.THEMES[id][face]) >= 4.5, `${id} digit contrast on ${face}`);
    assert.ok(T.THEME_NAMES[id]);
  }
});

test('settings schema and desklet code agree', () => {
  const schema = JSON.parse(readFileSync(join(pkg, 'settings-schema.json'), 'utf8'));
  const js = readFileSync(join(pkg, 'desklet.js'), 'utf8');
  const keys = Object.keys(schema).filter((k) => !['layout'].includes(schema[k].type) && k !== 'layout');
  const used = new Set();
  for (const m of js.matchAll(/_(?:get|set)\('([a-z0-9-]+)'/g)) used.add(m[1]);
  for (const m of js.matchAll(/^const [A-Z_]+_KEYS = \[([^\]]+)\]/gms))
    for (const k of m[1].matchAll(/'([a-z0-9-]+)'/g)) used.add(k[1]);
  used.add('state');
  for (const k of used) assert.ok(k in schema, `desklet.js uses unknown setting "${k}"`);
  for (const k of keys) assert.ok(used.has(k), `setting "${k}" is never used`);
  // Every key is placed on a settings page exactly once.
  const placed = Object.values(schema.layout).filter((v) => v.type === 'section').flatMap((s) => s.keys);
  assert.equal(new Set(placed).size, placed.length);
  for (const k of keys.filter((k) => schema[k].type !== 'generic'))
    assert.ok(placed.includes(k), `setting "${k}" is not on any page`);
  // Theme options are exactly the generated theme list.
  assert.deepEqual(Object.values(schema.theme.options), [...T.THEME_ORDER]);
  for (const v of Object.values(schema.layout).filter((v) => v.type === 'page'))
    for (const s of v.sections) assert.ok(schema.layout[s], `missing section ${s}`);
});
