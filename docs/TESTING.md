# Testing

| Layer | Tool | Command | Where |
| --- | --- | --- | --- |
| Engines & logic | Vitest | `npm test` | `src/core/*.test.ts` |
| State, persistence, themes, runner | Vitest | `npm test` | `src/state/*.test.ts` |
| Components & app flows | Vitest + Testing Library (jsdom) | `npm test` | `src/**/*.test.tsx` |
| Real-browser UI | Playwright | `npm run test:e2e` | `e2e/` |
| Native | `cargo test`, clippy, rustfmt | in `src-tauri/` | `src-tauri/src/lib.rs` |
| Packaging & launch | GitHub Actions + Xvfb | `build.yml` | Ubuntu 22.04 / 24.04, Windows |

## What is covered

- **Timeline**: monotonic advance, ignoring NTP slews, folding in suspended
  time, ignoring backwards clock jumps.
- **Formatting**: 12/24 h, midnight/noon, AM/PM, leading zero, time zones,
  date line, ceil rounding for countdowns, stable hour layout.
- **Stopwatch**: pause/resume from timestamps, laps, splits, fastest and
  slowest.
- **Countdown**: exact completion, pause/resume, no drift under irregular
  ticks, chaining repeats across a long sleep, +time, reset, restart.
- **Pomodoro**: the full 4-session cycle, custom cycle lengths, auto-start
  chaining across sleep, pause accounting, skip, restart, config changes.
- **Stats**: day summaries, goals by minutes and by sessions, streaks, 7-day
  view.
- **Persistence**: corrupt JSON, schema-safe merge, value clamping, settings
  round trip.
- **Themes**: every theme meets WCAG contrast (≥ 7:1 for digits and text,
  ≥ 4.5:1 for muted text). Custom theme derivation. Token application.
- **Flip card**: correct layer contents during a flip, settling only on
  `flip-land`, clean restart mid-flip, no animation for unchanged values,
  instant swap under reduced motion, no stale replay when motion is
  re-enabled.
- **Flip display**: grouping, width units, split vs paired card counts,
  *only changed cards flip*, the screen-reader value, the AM/PM card.
- **Runner**: timer completion → history + sound + message, partial-session
  recording, repeats, the one-time warning, mute; Pomodoro completion with
  task and notes, auto-start, skip, custom names; stopwatch history.
- **App**: modes, presets, duration fields, keyboard shortcuts, ignoring
  shortcuts while typing, settings and theme switching, reduced motion,
  seconds toggle, focus/ambient/mini modes, shortcut rebinding, statistics.
- **Playwright (real Chromium)**: real CSS flip timing (one flip per second,
  settled on the right digit); fewer than 3 cards touched per second (no full
  re-render); reduced motion never renders flaps; countdown accuracy with the
  main thread blocked; settings and a *running* timer survive reload;
  keyboard flows; no clipping at 480×340, 800×500 and 1920×1080.
- **Rust**: alert generation and cancellation logic, poll stepping.

## Not automated

- Visual quality of the animation. It was checked by stepping a paused flip
  frame by frame. The capture approach is in the Playwright tests: pause
  `getAnimations()` and set `currentTime`.
- The tray, notifications and always on top on a real desktop session. These
  are covered by launch smoke tests only. See
  [INSTALL-LINUX-MINT.md](INSTALL-LINUX-MINT.md#what-has-been-verified).

## FLIP Desklet

The Cinnamon desklet (`desklet/`) has its own checks and its own workflow,
`.github/workflows/desklet.yml`, which runs when `desklet/`, the app's themes
or `flip.css` change.

| Check | Command | Where |
|---|---|---|
| Logic tests: clock faces, countdown and Pomodoro engines (restore, suspend catch-up, chaining), flip timeline, perspective matrices, colours, theme contrast, settings schema ↔ code | `npm run desklet:test` | local + CI |
| Theme tokens generated from `src/themes/themes.ts` are current; flip curves match `flip.css` | `node desklet/scripts/sync-tokens.mjs --check` | local + CI |
| Package layout, metadata, icon, JavaScript parses | `node desklet/scripts/validate.mjs` | local + CI |
| Official Cinnamon Spices validator (`validate-spice`, pinned commit) | see workflow | CI |
| `shellcheck` of the install and CI scripts | see workflow | CI |
| **Real Cinnamon**: Cinnamon from the official `linuxmintd/mint21.3`, `mint22.1` and `mint22.3` images, on Xvfb with Mesa llvmpipe | `desklet/ci/run-cinnamon.sh` | CI |

The real-Cinnamon job installs the desklet with `install.sh`, enables it,
starts `cinnamon --replace`, and drives it through Cinnamon's own D-Bus
`Eval` method (`desklet/ci/cinnamon_check.py`). It checks that:

- Cinnamon loads the desklet; a frozen mid-fold flap is shown, shortened and
  widened in perspective;
- about one card flips per second (unchanged digits never animate);
- Pomodoro shows 25:00 and counts down; a countdown preset starts;
- a running countdown survives a Cinnamon restart with the same end time;
- the context menu, 12-hour AM/PM card and reduced motion work;
- Cinnamon's own settings window (`xlet-settings`) opens for the desklet;
- removing the desklet releases its timeout, signals and cards;
- the Cinnamon log holds no errors from the desklet.

It also measures the Cinnamon process's CPU with and without the desklet,
and uploads screenshots of the real Cinnamon stage: every mode and theme, a
light and a dark wallpaper, the context menu, the settings window, a burst
of natural mid-flip captures, and `flip-filmstrip.png`, one flip frozen at
eleven points of its timeline. Download them from the
`desklet-cinnamon-mint*` artifacts of a run.

**Limits.** The display is virtual and rendering is in software, so CPU
figures are an upper bound and nothing in CI judges smoothness by eye. Mouse
dragging, hovering with a real pointer, sound output and notifications are
not exercised; they need a hand test on a Mint desktop (see
[DESKLET.md](DESKLET.md)).
