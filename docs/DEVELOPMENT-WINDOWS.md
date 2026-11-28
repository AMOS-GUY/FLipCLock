# Developing FLIP on Windows

## Two ways to work

1. **UI only (no Rust needed).** Most of FLIP is the web UI. Run
   `npm run dev` and open http://localhost:1420 in Edge or Chrome.
   Everything works except native window features (always on top, mini
   *window*, tray, launch at login), which fall back gracefully.
2. **Full desktop app.** Needs the Rust toolchain and the MSVC build tools.

## Prerequisites

| Tool | Version | Notes |
| --- | --- | --- |
| Node.js | 22 LTS or newer | `node -v` |
| npm | 10+ | ships with Node |
| WebView2 | evergreen | preinstalled on Windows 10/11 |
| Rust | stable (1.77.2+) | only for the desktop app |
| Visual Studio Build Tools | 2022, "Desktop development with C++" | only for the desktop app |

Install Rust and the build tools (once):

```powershell
winget install --id Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
```

```powershell
winget install --id Rustlang.Rustup
```

Then open a new terminal and check:

```powershell
rustc -V
```

> The Build Tools plus the Rust toolchain take about 6–8 GB on `C:`. If your
> system drive is short on space, you can move the Rust toolchain by setting
> `RUSTUP_HOME` and `CARGO_HOME` (for example to `E:\rust\rustup` and
> `E:\rust\cargo`) *before* running `rustup-init`. You can also skip local
> native builds entirely: GitHub Actions builds the Windows installers on
> every push (see [BUILD.md](BUILD.md)).

## Day-to-day commands

```powershell
npm ci
```

```powershell
npm run dev
```

```powershell
npm run tauri:dev
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server on port 1420 (browser preview) |
| `npm run tauri:dev` | Native window with hot reload (compiles Rust the first time, ~2–4 min) |
| `npm run typecheck` | TypeScript, strict |
| `npm run lint` | ESLint |
| `npm test` | Vitest unit + integration tests |
| `npm run test:e2e` | Playwright UI tests. Uses your installed Edge; set `PW_CHANNEL=chrome` to use Chrome |
| `npm run tauri:build` | Release build → `src-tauri/target/release/bundle/{msi,nsis}` |

Tip: in the browser preview, the stores are reachable for debugging through
dynamic imports in the devtools console, for example
`(await import('/src/state/settings.ts')).updateSettings({ appearance: { theme: 'paper' } })`.

## Windows vs Linux workflows

Windows is for development and for Windows builds. Linux artifacts are built
by CI on Ubuntu (see [BUILD.md](BUILD.md)). Tauri cannot cross-compile Linux
bundles from Windows, because the WebKitGTK system libraries are Linux-only.
