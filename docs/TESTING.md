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
