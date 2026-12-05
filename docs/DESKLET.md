# FLIP Desklet (Cinnamon)

FLIP Desklet is a native Cinnamon desklet: a FLIP flip clock that lives on the
Linux Mint desktop itself, under your windows, with no app window. It is a
separate component of this repository (`desklet/`). It does not need the FLIP
desktop app, and the app does not need it.

| | |
|---|---|
| UUID | `flip-clock@amosguy` |
| Needs | Cinnamon 5.4 or later (Linux Mint 21, 21.x, 22, 22.x) |
| Install location | `~/.local/share/cinnamon/desklets/flip-clock@amosguy` (no root) |
| Settings | `~/.config/cinnamon/spices/flip-clock@amosguy/<instance>.json` |

## Install

### With the install script (recommended)

```bash
git clone https://github.com/AMOS-GUY/FLipCLock.git
cd FLipCLock
bash desklet/install.sh --add
```

`--add` also puts one clock on the desktop. Without it, add the clock
yourself: right-click the desktop → **Add Desklets** → **FLIP Clock** → **+**
(or drag it onto the desktop).

Other options:

| Command | Does |
|---|---|
| `bash desklet/install.sh` | install or update (a running clock reloads itself) |
| `bash desklet/install.sh --link` | symlink the source folder instead of copying (for development) |
| `bash desklet/install.sh --uninstall` | remove the files; settings are kept |

### By hand

Copy the folder `desklet/flip-clock@amosguy/files/flip-clock@amosguy` to
`~/.local/share/cinnamon/desklets/`, so that
`~/.local/share/cinnamon/desklets/flip-clock@amosguy/metadata.json` exists. It
then appears in **System Settings → Desklets** (the *Manage* tab), where you
add it to the desktop.

### From Cinnamon Spices

Not yet. The package already follows the Spices layout and passes the
official `validate-spice` check, so it can be submitted to
[cinnamon-spices-desklets](https://github.com/linuxmint/cinnamon-spices-desklets)
by copying `desklet/flip-clock@amosguy/` into that repository and opening a
pull request there. After it is accepted it can be installed from the
*Download* tab of the Desklets settings.

## Use

- **Drag** the clock anywhere. Cinnamon remembers its position.
- **Hover** to show the mode buttons (Clock, Timer, Focus) and the timer
  buttons (start/pause, +1 minute or skip, reset).
- **Right-click** for the menu: start/pause, reset, skip phase, mode, countdown
  presets (1, 5, 10, 15, 25, 30, 45, 60, 90 minutes), show seconds, theme,
  size, **Open FLIP**, and Cinnamon's own *Configure…* and *Remove*.
- **Ctrl + scroll** over the clock resizes it.
- Click a finished countdown to clear it.

Desklets cannot be resized with the mouse in Cinnamon, so size is a setting
(Small, Medium, Large, Extra large or a custom card height) plus Ctrl+scroll.

Several clocks can run at once (for example a clock and a Pomodoro timer),
each with its own settings.

### Open FLIP

**Open FLIP** starts the FLIP desktop app if it is installed: it looks for
the `.deb` menu entry, then a `flip` command, then
`~/.local/bin/flip.AppImage` (where `scripts/install-linux.sh` puts the
AppImage). If FLIP is somewhere else, set *Command to open FLIP* in the
desklet settings. If FLIP is already running, it is brought to the front.

## Settings

| Page | Settings |
|---|---|
| Clock | mode; controls on hover/always/never; time format (system, 24-hour, 12-hour); seconds; AM/PM; leading zero; weekday; date |
| Appearance | theme; custom accent colour; digit style (Grotesk, Condensed, Mono, Serif); clock size; card height; digit size; background panel and its opacity |
| Animation | motion (follow system, full, reduced); flip speed; bounce and shadow intensity |
| Timers | countdown length; Pomodoro focus/short/long minutes and long-break interval; auto-start breaks/focus; notification; sound; command to open FLIP |

**Digit styles** use fonts already on the system (Ubuntu, Noto, DejaVu). If
you install the FLIP fonts (Inter, Oswald, JetBrains Mono, Fraunces) system
wide, the desklet uses them and looks exactly like the app.

**Reduced motion**: *Follow system* turns flips off when Cinnamon's desktop
effects/animations are turned off.

## How it works

```
desklet/
  flip-clock@amosguy/            Spices package (copy this folder to cinnamon-spices-desklets)
    info.json, README.md, screenshot.png
    files/flip-clock@amosguy/    what Cinnamon loads
      metadata.json              uuid, name, supported Cinnamon versions
      settings-schema.json       settings pages and keys (Cinnamon xlet settings)
      desklet.js                 the desklet: UI, modes, menu, scheduling, persistence
      lib/core.js                pure logic, no Cinnamon APIs (shared with the tests)
      lib/flipcard.js            one flip card built from St/Clutter actors
      lib/themes.js              GENERATED theme tokens (from src/themes/themes.ts)
      stylesheet.css, icon.png
  install.sh                     no-root installer
  scripts/                       token sync, package validator
  tests/                         Node tests for lib/core.js and the package
  ci/                            real-Cinnamon test harness used by CI
```

**The flip.** Each card has the same layers as the app's `FlipLeaf`: the new
value's top half and the old value's bottom half underneath; a top flap with
the old value folding 0° → 90°; a bottom flap with the new value swinging
90° → 0° with a small bounce; and shade layers for the shadow the flap casts.
The curves and proportions are the app's (`flip.css`), copied into
`lib/core.js` and checked against `flip.css` by `sync-tokens.mjs --check`.

Cinnamon's compositor (Clutter) has a single perspective for the whole
screen, centred on the screen, so a plain `rotation-angle-x` would make cards
near the screen edge fold at a slant. Instead each flap folds about its own
hinge as a 2D scale (`Core.flapTransform`): its height follows the true
perspective projection of the fold (the free edge lands exactly where the
projection puts it, with the app's CSS perspective of 4.2 × card height) and
it widens as it comes towards you. That is an affine approximation of the
real trapezoid, so it draws identically and cheaply on every Cinnamon release.

A true per-card projective transform (`Clutter.Actor.set_transform`) was
tried first. In CI it either did not draw the flaps (Cinnamon 6.0) or the
matrix probes stopped Cinnamon 6.4/6.6 from starting, so it is not used.

Only cards whose character changes animate. A change during a running flip
finishes that flip at once and starts the new one, so a card never shows a
wrong digit. Each flip runs on a `Clutter.Timeline`, so frames follow the
compositor's frame clock.

**Time.** Clock time comes from `GLib.DateTime` (local time zone). Countdown and
Pomodoro store the wall-clock time they end (`endsAt`), never a tick count,
so they do not drift and keep running when Cinnamon restarts or the laptop
sleeps. Pomodoro phases that auto-start are chained from the previous
scheduled end.

**Wake-ups.** One `GLib.timeout_add` at a time, set for the next moment a
digit changes: once a second with seconds shown, otherwise every 5 s at most
(GLib timeouts stop during suspend, so the cap keeps a minutes-only clock
right soon after waking). An idle timer schedules nothing.

**Clean-up.** `on_desklet_removed` removes the timeout, disconnects every
signal (settings, buttons, menu, system settings), destroys the cards and
finalizes the settings object.

**Settings and state.** Settings use Cinnamon's xlet settings API
(`settings-schema.json`), so they are per instance and survive restarts. The
running timer state is stored in a hidden `generic` setting.

**Design tokens.** `lib/themes.js` is generated from the app's
`src/themes/themes.ts` by `node desklet/scripts/sync-tokens.mjs`, so both
products share one palette without the desklet depending on the app at
runtime. *Warm Cream* is a desklet-only light theme defined in that script.
After changing a theme in the app, run `npm run desklet:tokens`; CI fails if
the file is out of date.

## Development

On the Windows PC (no Cinnamon available), everything except the Cinnamon
run itself works locally:

```powershell
npm run desklet:test     # logic tests (Node's test runner)
npm run desklet:check    # tokens/timing in sync + package validation
npm run desklet:tokens   # regenerate lib/themes.js
```

On a Mint machine:

```bash
bash desklet/install.sh --link   # edits in the repo are live after a reload
```

Reload after an edit: right-click the clock → *Remove*, then add it again, or
run `gdbus call --session --dest org.Cinnamon --object-path /org/Cinnamon
--method org.Cinnamon.ReloadXlet flip-clock@amosguy DESKLET`. Errors appear in
Looking Glass (`Alt+F2`, type `lg`, Enter) under *Log*, and in
`~/.xsession-errors`.

Code rules: `lib/core.js` must stay free of Cinnamon APIs (the tests load it
in Node). Library files export with top-level `var`/`function`, which is what
both Cinnamon module loaders (5.4–6.4 `require()`, 6.6+ `getCurrentExtension()`)
understand. Avoid syntax newer than what Cinnamon 5.4's JavaScript engine
supports (no private class fields).

## Testing

See [TESTING.md](TESTING.md#flip-desklet). In short: the Desklet workflow
runs the logic tests and the official Spices validator, then starts real
Cinnamon from the official Linux Mint 21.3, 22.1 and 22.3 images on a virtual
display and checks the desklet there, with screenshots.

## Known limitations

- Cinnamon only. Desklets are a Cinnamon feature; MATE, Xfce and GNOME do not
  load them.
- Desklets cannot be resized by dragging their edges. Use the size setting or
  Ctrl+scroll.
- Only the X11 Cinnamon session has been tested. The experimental Wayland
  session of Mint 22 has not.
- Fonts: the FLIP fonts are not bundled (Spices packages cannot install
  fonts), so digits use system fonts unless you install them.
- The CI Cinnamon runs use software rendering (llvmpipe) on a virtual display.
  There every animation frame repaints the whole screen on the CPU, so the
  CPU figures in CI are an upper bound and say nothing about a real GPU.
  If CPU matters on an old machine, hide seconds (one flip a minute) or use
  reduced motion; both measured near zero in CI.
