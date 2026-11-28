# Architecture

## Technology decision

| Need | Choice | Why |
| --- | --- | --- |
| Desktop shell | **Tauri 2** (Rust) | Small binaries (~10 MB versus ~100 MB for Electron). Uses the system webview: WebKitGTK on Linux, WebView2 on Windows. First-class `.deb`, `.rpm` and AppImage bundling. Native tray, notifications and autostart plugins. |
| UI | **React 19 + TypeScript (strict)** | Component model for a stateful UI. Strict typing for the engines. |
| Build | **Vite 8** | Fast dev server with a fixed port for `tauri dev`. Targets Safari 16-level features, the floor for WebKitGTK on Ubuntu 22.04 / Mint 21. |
| State | **zustand** (vanilla stores) | Selector subscriptions keep re-renders local. The stores work outside React, so the runner, tray and shortcuts share them. |
| Animation | **Plain CSS keyframes** on layered elements | Flips only animate `transform`/`opacity`, so they run on the compositor in both WebKitGTK and Chromium. An animation library would add weight without improving the result. |
| Sound | **Web Audio synthesis** | Original sounds with no licensing questions, no files and no network. |
| Tests | **Vitest + Testing Library**, **Playwright**, `cargo test` | Fast unit/integration tests in jsdom, real-browser UI tests, and Rust unit tests. |

Alternatives considered:
- **Electron**: heavier, and adds no capability FLIP needs.
- **GTK/Qt native**: weaker animation tooling, and slower to iterate on from
  Windows.
- **Flutter desktop**: viable, but the Linux packaging story and the
  toolchain are heavier than Tauri's.

### Platform compatibility findings

- **WebKitGTK 4.1** (Ubuntu 22.04+/Mint 21+) supports everything FLIP uses:
  3D transforms with `backface-visibility`, CSS variables inside keyframes,
  `ResizeObserver`, `color-mix()`, IndexedDB and Web Audio.
- **Always on top / positioning on Wayland**: GTK cannot force stacking or
  positions under Wayland compositors. Mint's default Cinnamon session is X11,
  where both work. FLIP degrades gracefully: position restore is wrapped in
  try/catch, and the settings explain the limitation.
- **Tray on Linux** uses libayatana-appindicator. The `.deb` depends on it, and
  Mint ships it. If it is missing, FLIP starts without a tray and disables
  close-to-tray, so the window can never become unreachable. Linux tray hosts
  do not report left clicks, so every action is in the tray menu.
- **NVIDIA proprietary driver**: WebKitGTK's DMA-BUF renderer can show a blank
  window. FLIP sets `WEBKIT_DISABLE_DMABUF_RENDERER=1` only when
  `/proc/driver/nvidia` exists and you have not set the variable yourself.
- **Background throttling**: webviews throttle timers in hidden windows. Timer
  *correctness* never depends on ticks, but notifications would be late, so
  completions are scheduled natively (see below).

## Layout

```
src/
  core/            pure engines, no React, no DOM, fully unit-tested
    timeline.ts      sleep-aware monotonic clock
    duration.ts      duration maths & formatting
    clockFormat.ts   12/24h, zones, date lines
    stopwatch.ts     start/pause/laps
    countdown.ts     countdown, repeat chaining
    pomodoro.ts      phase machine, cycles, auto-start, skip
    stats.ts         day summaries, goals, streaks
  state/           application state (zustand) and orchestration
    settings.ts      typed settings, defaults, clamping, persistence
    engines.ts       stores + actions for stopwatch / timer / pomodoro
    history.ts       session history
    ticker.ts        adaptive display clock
    sources.ts       text sources feeding flip displays
    runner.ts        completions, history, sounds, notifications, alerts
    actions.ts       app-level actions (shortcuts, tray, buttons)
    ui.ts            mode, panels, overlays, toasts
    persist.ts       localStorage helpers + schema-safe merge
  platform/desktop.ts  every Tauri call, with browser fallbacks
  audio/sound.ts       synthesised sounds
  themes/              theme tokens, custom theme maths, backgrounds
  components/flip/     FlipCard, FlipDisplay, flip.css   ← the centrepiece
  components/ui/       buttons, switches, segmented control, icons
  modes/               Clock, Stopwatch, Timer, Pomodoro screens
  views/               top bar, settings, stats, shortcuts, focus, ambient, mini
src-tauri/
  src/lib.rs         alert scheduler, tray, close-to-tray, plugins
  tauri.conf.json    window, CSP, bundles
  capabilities/      the window permissions the UI may use
```

## Time and accuracy

Nothing in FLIP counts ticks. Every engine is a pure function of state and a
timestamp:

- A **countdown** stores `endsAt` while running and `remainingMs` while paused.
  Remaining time is `endsAt - now`.
- A **stopwatch** stores `accumulatedMs` and the `startedAt` of the current run.
- A **Pomodoro** phase works like a countdown. When phases complete, the next
  one is chained from the previous *scheduled end*, not from "now", so
  auto-started cycles never drift. Several phases can complete in one tick
  after a long sleep, and each produces a history event.

`now` comes from the **timeline** (`core/timeline.ts`). It is anchored to the
wall clock, but advances with `performance.now()`, so NTP slews and manual
clock changes do not disturb timers. Some platforms (Linux `CLOCK_MONOTONIC`)
stop the monotonic clock during suspend. Whenever the wall clock gains more
than 1.5 s over the monotonic clock between samples, the timeline folds that
suspended time in, so a 25-minute timer still ends 25 real minutes after it
started even if the laptop slept. Timeline values are epoch-like, so running
timers are persisted and survive an app restart.

Known trade-off: a manual *forward* wall-clock change looks the same as a
suspension and is treated as elapsed time.

### The ticker

The display clock (`state/ticker.ts`) does not run at a fixed rate. Each
"waker" reports how long until its display next changes:

- the clock: until the next wall-clock second;
- running countdowns: until their next ceil-second boundary;
- the stopwatch with hundredths: per frame.

The ticker sleeps exactly that long, plus 4 ms. Flips land on true second
boundaries and the CPU idles in between. A 1 s heartbeat also processes
completions in case display timers are throttled.

### Native alerts

When a timer or Pomodoro phase starts, the runner calls
`schedule_alert(id, atWallMs, …)`. Rust polls the wall clock in steps of at
most 500 ms. Polling, rather than one long sleep, keeps the alert correct
across suspend. When the time arrives, Rust posts the desktop notification and
emits `flip://alert`, which wakes the webview to play the sound and record
history. Each reschedule bumps a generation counter, which retires older
waiting threads. In a plain browser, the runner falls back to the Web
Notification API.

## Rendering the flip

```
FlipDisplay  subscribes only to the *shape* ("##:##:##") → re-renders on layout change
  └ FlipCard × n  subscribe to source.get().slice(i, i+1) → re-render only on change
      └ FlipLeaf  derives {current, previous, id} during render
           static top    = current         z 1
           static bottom = previous        z 1   (until landed)
           shades                          z 2
           bottom flap   = current, 90°→0  z 3   (delay 0.5D, bounce)
           top flap      = previous, 0→−90° z 4
```

The animated layer is a fragment keyed by the change id. A change that arrives
mid-flip remounts the layer from the in-flight value. `animationend` of
`flip-land` settles the card. A generous timeout guards against a missing
stylesheet. Card height is written to `--H` by a `ResizeObserver`, so resizing
never re-renders React. The base duration is capped at 860 ms, so a seconds
card always finishes inside its second.

## Persistence

Everything lives in the webview's local storage, inside the per-user app data
directory (`~/.local/share/app.flipclock.desktop` on Linux):

| Key | Content |
| --- | --- |
| `flip.settings.v1` | settings (merged over defaults with type checks, then clamped) |
| `flip.timer.v1`, `flip.pomodoro.v1`, `flip.stopwatch.v1` | engine state, presets, task/notes |
| `flip.history.v1` | session records (capped at 5,000) |
| `flip.mode`, `flip.window.size`, `flip.mini.size` | UI memory |
| IndexedDB `flip-assets` | custom background image |

Corrupt or older data can never break start-up. `mergeDefaults` keeps only
known keys whose values have the right type.

## Extending

- **New mode**: add an engine in `core/`, a store and actions in
  `state/engines.ts`, a text source in `state/sources.ts`, a waker in
  `runner.ts`, and a screen in `modes/`.
- **New theme**: add an entry to `THEMES`. The contrast tests run over it
  automatically.
- **New shortcut**: add an `ActionId`, a default key, a label, and a case in
  `runAction`.
