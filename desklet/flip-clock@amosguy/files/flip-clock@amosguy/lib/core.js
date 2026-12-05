// FLIP Desklet: pure logic (time faces, countdown, Pomodoro, flip timing,
// perspective maths, colour helpers).
//
// This file has no imports and touches no Cinnamon API, so the same code runs
// inside Cinnamon and in the Node test suite (desklet/tests). Every top-level
// `var` and `function` is a public export: Cinnamon's module loaders export
// top-level declarations, and the tests read them from a sandbox. Keep the
// syntax plain (no class fields, no private names) so it parses on every
// Cinnamon release from 5.4 onwards.
//
// All timers are timestamp-based: state stores the wall-clock time a run
// ends (`endsAt`, ms since the epoch), never a tick counter. Remaining time is
// always `endsAt - now`, so nothing drifts, and a running timer survives a
// Cinnamon restart or a suspended laptop.

var SECOND = 1000;
var MINUTE = 60 * 1000;
var HOUR = 60 * MINUTE;
var MAX_DURATION = 99 * HOUR + 59 * MINUTE + 59 * SECOND;

function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
}

function pad2(n) {
    return n < 10 ? '0' + n : String(n);
}

/* ------------------------------------------------------------------ */
/* Faces: what the cards show                                          */
/* ------------------------------------------------------------------ */

// h, m, s are local wall-clock fields. A space renders as a blank card.
function clockFaces(h, m, s, opts) {
    var use24h = !!opts.use24h;
    var hour = use24h ? h : (h % 12 || 12);
    var hours = pad2(hour);
    if (!opts.leadingZero && hour < 10)
        hours = ' ' + hour;
    return {
        hours: hours,
        minutes: pad2(m),
        seconds: opts.showSeconds ? pad2(s) : null,
        period: !use24h && opts.showPeriod ? (h < 12 ? 'AM' : 'PM') : null,
    };
}

// Remaining time is shown rounded *up* to the second, so a 25-minute timer
// reads 25:00 when it starts and 00:00 only when it has finished.
function durationFaces(ms) {
    var total = Math.ceil(Math.max(0, ms) / SECOND);
    var h = Math.floor(total / 3600);
    var m = Math.floor((total % 3600) / 60);
    var s = total % 60;
    return {
        hours: h > 0 ? pad2(Math.min(h, 99)) : null,
        minutes: pad2(m),
        seconds: pad2(s),
    };
}

/* ------------------------------------------------------------------ */
/* Scheduling: wake only when something visible changes                */
/* ------------------------------------------------------------------ */

// Milliseconds until the next multiple of `unit` (1 s or 1 min) of the epoch.
// Every time zone in use today has a whole-minute offset, so this matches
// local second and minute boundaries too.
function msUntilNext(now, unit) {
    var r = now % unit;
    return r === 0 ? unit : unit - r;
}

// Milliseconds until a ceil-rounded countdown display changes.
function countdownDelay(remaining) {
    if (remaining <= 0)
        return 0;
    return ((Math.ceil(remaining) - 1) % SECOND) + 1;
}

/* ------------------------------------------------------------------ */
/* Countdown                                                           */
/* ------------------------------------------------------------------ */

function countdownCreate(durationMs) {
    var d = clamp(Math.round(durationMs) || MINUTE, SECOND, MAX_DURATION);
    return { status: 'idle', durationMs: d, remainingMs: d, endsAt: 0 };
}

function countdownRemaining(c, now) {
    if (c.status === 'running')
        return Math.max(0, c.endsAt - now);
    if (c.status === 'done')
        return 0;
    return c.remainingMs;
}

function countdownStart(c, now) {
    if (c.status === 'running')
        return c;
    var rem = c.status === 'done' || c.remainingMs <= 0 ? c.durationMs : c.remainingMs;
    return { status: 'running', durationMs: c.durationMs, remainingMs: rem, endsAt: now + rem };
}

function countdownPause(c, now) {
    if (c.status !== 'running')
        return c;
    return { status: 'paused', durationMs: c.durationMs, remainingMs: Math.max(0, c.endsAt - now), endsAt: 0 };
}

function countdownToggle(c, now) {
    return c.status === 'running' ? countdownPause(c, now) : countdownStart(c, now);
}

function countdownReset(c) {
    return countdownCreate(c.durationMs);
}

function countdownSetDuration(c, ms) {
    return countdownCreate(ms);
}

// "+1 minute": extends a running or paused timer; after it has finished it
// starts a fresh run of `ms`.
function countdownAdd(c, ms, now) {
    if (c.status === 'running') {
        var endsAt = Math.min(c.endsAt + ms, now + MAX_DURATION);
        return { status: 'running', durationMs: c.durationMs, remainingMs: endsAt - now, endsAt: endsAt };
    }
    if (c.status === 'done')
        return { status: 'running', durationMs: c.durationMs, remainingMs: ms, endsAt: now + ms };
    var rem = clamp(c.remainingMs + ms, SECOND, MAX_DURATION);
    return {
        status: c.status,
        durationMs: c.status === 'idle' ? rem : c.durationMs,
        remainingMs: rem,
        endsAt: 0,
    };
}

// Returns { state, finished } where finished is true exactly once.
function countdownTick(c, now) {
    if (c.status === 'running' && now >= c.endsAt)
        return { state: { status: 'done', durationMs: c.durationMs, remainingMs: 0, endsAt: 0 }, finished: true };
    return { state: c, finished: false };
}

// Accept anything read back from disk and return a valid countdown.
function countdownRestore(raw, durationMs) {
    if (!raw || typeof raw !== 'object' || ['idle', 'running', 'paused', 'done'].indexOf(raw.status) < 0)
        return countdownCreate(durationMs);
    var c = countdownCreate(raw.durationMs || durationMs);
    c.status = raw.status;
    c.remainingMs = clamp(Number(raw.remainingMs) || 0, 0, MAX_DURATION);
    c.endsAt = Number(raw.endsAt) || 0;
    if (c.status === 'running' && !c.endsAt)
        return countdownCreate(c.durationMs);
    if (c.status === 'idle' || (c.status === 'paused' && c.remainingMs <= 0))
        return countdownCreate(c.durationMs);
    return c;
}

/* ------------------------------------------------------------------ */
/* Pomodoro                                                            */
/* ------------------------------------------------------------------ */

var POMODORO_PHASES = ['focus', 'short', 'long'];

function pomodoroConfig(raw) {
    raw = raw || {};
    return {
        focusMs: clamp(Math.round(raw.focusMin || 25), 1, 180) * MINUTE,
        shortMs: clamp(Math.round(raw.shortMin || 5), 1, 60) * MINUTE,
        longMs: clamp(Math.round(raw.longMin || 15), 1, 90) * MINUTE,
        longEvery: clamp(Math.round(raw.longEvery || 4), 2, 12),
        autoStartBreaks: raw.autoStartBreaks !== false,
        autoStartFocus: !!raw.autoStartFocus,
    };
}

function phaseDuration(phase, cfg) {
    return phase === 'short' ? cfg.shortMs : phase === 'long' ? cfg.longMs : cfg.focusMs;
}

function pomodoroCreate(cfg) {
    return { phase: 'focus', status: 'idle', remainingMs: cfg.focusMs, endsAt: 0, done: 0 };
}

// The phase that follows the current one, as an idle state.
// `done` counts focus sessions completed in the current cycle.
function pomodoroNext(s, cfg) {
    var phase, done = s.done;
    if (s.phase === 'focus') {
        done = s.done + 1;
        phase = done % cfg.longEvery === 0 ? 'long' : 'short';
    } else {
        phase = 'focus';
        if (s.phase === 'long')
            done = 0;
    }
    return { phase: phase, status: 'idle', remainingMs: phaseDuration(phase, cfg), endsAt: 0, done: done };
}

function pomodoroRemaining(s, now) {
    return s.status === 'running' ? Math.max(0, s.endsAt - now) : s.remainingMs;
}

function pomodoroStart(s, now) {
    if (s.status === 'running')
        return s;
    return { phase: s.phase, status: 'running', remainingMs: s.remainingMs, endsAt: now + s.remainingMs, done: s.done };
}

function pomodoroPause(s, now) {
    if (s.status !== 'running')
        return s;
    return { phase: s.phase, status: 'paused', remainingMs: Math.max(0, s.endsAt - now), endsAt: 0, done: s.done };
}

function pomodoroToggle(s, now) {
    return s.status === 'running' ? pomodoroPause(s, now) : pomodoroStart(s, now);
}

// Advance through every phase that has ended by `now`. Auto-started phases
// are chained from the previous scheduled end, not from "now", so a late
// wake-up (suspend, busy CPU) never shifts the schedule.
// Returns { state, ended: [phase, ...] }.
function pomodoroTick(s, cfg, now) {
    var ended = [];
    var guard = 0;
    while (s.status === 'running' && now >= s.endsAt && guard++ < 1000) {
        ended.push(s.phase);
        var next = pomodoroNext(s, cfg);
        var auto = next.phase === 'focus' ? cfg.autoStartFocus : cfg.autoStartBreaks;
        if (auto) {
            next.status = 'running';
            next.endsAt = s.endsAt + next.remainingMs;
        }
        s = next;
    }
    return { state: s, ended: ended };
}

function pomodoroSkip(s, cfg, now) {
    var next = pomodoroNext(s, cfg);
    return s.status === 'running' ? pomodoroStart(next, now) : next;
}

function pomodoroReset(cfg) {
    return pomodoroCreate(cfg);
}

// New durations apply at once to a phase that has not started yet.
function pomodoroApplyConfig(s, cfg) {
    var done = Math.min(s.done, cfg.longEvery - 1);
    if (s.status === 'idle')
        return { phase: s.phase, status: 'idle', remainingMs: phaseDuration(s.phase, cfg), endsAt: 0, done: done };
    return { phase: s.phase, status: s.status, remainingMs: s.remainingMs, endsAt: s.endsAt, done: done };
}

function pomodoroRestore(raw, cfg) {
    if (!raw || typeof raw !== 'object' || POMODORO_PHASES.indexOf(raw.phase) < 0 ||
        ['idle', 'running', 'paused'].indexOf(raw.status) < 0)
        return pomodoroCreate(cfg);
    var s = {
        phase: raw.phase,
        status: raw.status,
        remainingMs: clamp(Number(raw.remainingMs) || 0, 0, MAX_DURATION),
        endsAt: Number(raw.endsAt) || 0,
        done: clamp(Math.round(Number(raw.done) || 0), 0, cfg.longEvery - 1),
    };
    if (s.status === 'running' && !s.endsAt)
        return pomodoroCreate(cfg);
    if (s.status === 'idle')
        s.remainingMs = phaseDuration(s.phase, cfg);
    return s;
}

/* ------------------------------------------------------------------ */
/* Flip animation timing                                               */
/* ------------------------------------------------------------------ */

// Same curves and proportions as the desktop app's flip
// (src/components/flip/flip.css), checked by desklet/scripts/sync-tokens.mjs.
//   top flap     0 → 0.50 D   folds 0° → 90°, accelerating like gravity
//   bottom flap  0.50 D → 0.96 D   swings 90° → 0°, bounces, settles
var FLIP_TIMING = {
    topEnd: 0.5,
    bottomStart: 0.5,
    bottomLength: 0.46,
    fold: [0.22, 0.04, 0.56, 0.12],
    land: [0.3, 0.3, 0.75, 0.9],
    rebound: [0.2, 0.7, 0.4, 1],
    settle: [0.6, 0, 0.8, 0.5],
    landAt: 0.54,
    reboundAt: 0.76,
    darken: [0.4, 0, 0.9, 0.6],
    reveal: [0.3, 0.6, 0.5, 1],
    cast: [0.5, 0, 0.9, 0.5],
};

// The intensity presets of the desktop app.
var FLIP_INTENSITY = {
    subtle: { bounce: 3, shade: 0.28 },
    normal: { bounce: 6, shade: 0.42 },
    dramatic: { bounce: 10, shade: 0.58 },
};

// The desktop app's duration formula: a seconds card always lands within
// one second, whatever the speed setting.
function flipDuration(speed) {
    return Math.round(Math.min(860, Math.max(300, 600 / (speed || 1))));
}

// CSS cubic-bezier(x1, y1, x2, y2) as a function of t in [0, 1].
function cubicBezier(x1, y1, x2, y2) {
    function bx(t) { return ((1 - 3 * x2 + 3 * x1) * t + (3 * x2 - 6 * x1)) * t * t + 3 * x1 * t; }
    function by(t) { return ((1 - 3 * y2 + 3 * y1) * t + (3 * y2 - 6 * y1)) * t * t + 3 * y1 * t; }
    function dx(t) { return 3 * (1 - 3 * x2 + 3 * x1) * t * t + 2 * (3 * x2 - 6 * x1) * t + 3 * x1; }
    return function (x) {
        if (x <= 0)
            return 0;
        if (x >= 1)
            return 1;
        var t = x;
        for (var i = 0; i < 8; i++) {
            var err = bx(t) - x;
            if (Math.abs(err) < 1e-6)
                return by(t);
            var d = dx(t);
            if (Math.abs(d) < 1e-6)
                break;
            t -= err / d;
        }
        var lo = 0, hi = 1;
        t = x;
        for (var j = 0; j < 40; j++) {
            if (bx(t) < x)
                lo = t;
            else
                hi = t;
            t = (lo + hi) / 2;
        }
        return by(t);
    };
}

var _curves = {};
function curve(points) {
    var key = points.join(',');
    if (!_curves[key])
        _curves[key] = cubicBezier(points[0], points[1], points[2], points[3]);
    return _curves[key];
}

// The state of every animated layer `ms` into a flip of duration `D`.
// Angles are in degrees, positive = the free edge tilted towards the viewer.
function flipFrame(ms, D, intensity) {
    var T = FLIP_TIMING;
    var I = intensity || FLIP_INTENSITY.normal;
    var u = clamp(ms / (T.topEnd * D), 0, 1);
    var v = clamp((ms - T.bottomStart * D) / (T.bottomLength * D), 0, 1);
    var bottomAngle;
    if (v < T.landAt)
        bottomAngle = 90 * (1 - curve(T.land)(v / T.landAt));
    else if (v < T.reboundAt)
        bottomAngle = I.bounce * curve(T.rebound)((v - T.landAt) / (T.reboundAt - T.landAt));
    else
        bottomAngle = I.bounce * (1 - curve(T.settle)((v - T.reboundAt) / (1 - T.reboundAt)));
    return {
        topVisible: u < 1,
        topAngle: 90 * curve(T.fold)(u),
        topShade: I.shade * curve(T.darken)(u),
        revealShade: I.shade * 0.9 * (1 - curve(T.reveal)(u)),
        castShade: u < 1 ? I.shade * 0.85 * curve(T.cast)(u) : 0,
        bottomVisible: ms >= T.bottomStart * D,
        bottomAngle: ms >= T.bottomStart * D ? bottomAngle : 90,
        bottomShade: I.shade * Math.max(0, 1 - v / T.landAt),
        done: ms >= (T.bottomStart + T.bottomLength) * D,
    };
}

function flipTotal(D) {
    return (FLIP_TIMING.bottomStart + FLIP_TIMING.bottomLength) * D;
}

/* ------------------------------------------------------------------ */
/* Perspective                                                         */
/* ------------------------------------------------------------------ */

// A 4×4 projective matrix (column-major, the layout of Clutter.Matrix /
// CoglMatrix) that folds a flat card half about the horizontal hinge line
// y = pivotY by `angle` degrees towards the viewer, seen in perspective from
// `distance` pixels in front of the hinge's centre.
//
// The result keeps z = 0, so Cinnamon's stage-wide projection adds nothing:
// each card gets its own vanishing point, like CSS `perspective` on the card
// in the desktop app. `side` is +1 for a top half (the free edge is above
// the hinge) and -1 for a bottom half.
function flapMatrix(width, pivotY, angle, distance, side) {
    var rad = angle * Math.PI / 180;
    var c = Math.cos(rad);
    var k = side * Math.sin(rad) / distance;
    var px = width / 2, py = pivotY;
    return [
        1, 0, 0, 0,
        px * k, py * k + c, 0, k,
        0, 0, 1, 0,
        -px * py * k, py - py * py * k - py * c, 0, 1 - py * k,
    ];
}

// Apply a column-major 4×4 matrix to the point (x, y, 0, 1) and divide by w.
function projectPoint(m, x, y) {
    var X = m[0] * x + m[4] * y + m[12];
    var Y = m[1] * x + m[5] * y + m[13];
    var W = m[3] * x + m[7] * y + m[15];
    return [X / W, Y / W];
}

/* ------------------------------------------------------------------ */
/* Colour                                                              */
/* ------------------------------------------------------------------ */

function hexToRgb(hex) {
    var h = String(hex || '').replace('#', '').trim();
    if (h.length === 3)
        h = h.split('').map(function (ch) { return ch + ch; }).join('');
    var n = parseInt(h.slice(0, 6), 16);
    if (isNaN(n))
        return [0, 0, 0];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// Accepts #rgb, #rrggbb, rgb(r, g, b) and rgba(r, g, b, a) (Cinnamon's
// colour chooser stores rgb()/rgba()). Returns [r, g, b, a].
function parseColor(str) {
    var s = String(str || '').trim();
    var m = s.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i);
    if (m)
        return [Math.round(+m[1]), Math.round(+m[2]), Math.round(+m[3]), m[4] === undefined ? 1 : +m[4]];
    var rgb = hexToRgb(s);
    return [rgb[0], rgb[1], rgb[2], 1];
}

function toHex(r, g, b) {
    return '#' + [r, g, b].map(function (v) {
        var x = Math.round(clamp(v, 0, 255)).toString(16);
        return x.length < 2 ? '0' + x : x;
    }).join('');
}

function mix(a, b, t) {
    var p = parseColor(a), q = parseColor(b);
    return toHex(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t);
}

function rgba(color, alpha) {
    var p = parseColor(color);
    return 'rgba(' + p[0] + ',' + p[1] + ',' + p[2] + ',' + (Math.round(alpha * p[3] * 1000) / 1000) + ')';
}

function luminance(color) {
    var p = parseColor(color);
    var lin = [p[0], p[1], p[2]].map(function (v) {
        var x = v / 255;
        return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

function contrastRatio(a, b) {
    var la = luminance(a), lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

// Theme tokens with an optional accent override, as in the desktop app.
function resolveTokens(themes, id, accent) {
    var base = themes[id] || themes.midnight;
    var t = {};
    for (var k in base)
        t[k] = base[k];
    if (accent) {
        t.accent = accent;
        t.accentText = luminance(accent) > 0.4 ? '#111111' : '#ffffff';
    }
    return t;
}
