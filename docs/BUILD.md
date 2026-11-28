# Building FLIP

## Artifacts

| Platform | Bundles | Output folder |
| --- | --- | --- |
| Linux | `.deb`, `.AppImage`, `.rpm` | `src-tauri/target/release/bundle/{deb,appimage,rpm}` |
| Windows | `.msi`, NSIS `-setup.exe` | `src-tauri/target/release/bundle/{msi,nsis}` |

## In CI (recommended)

`.github/workflows/build.yml` runs on pull requests, on pushes to `main`, on
`v*` tags, and on demand (*Actions → Build desktop apps → Run workflow*).

1. **linux**: builds on Ubuntu 22.04. The oldest supported base keeps glibc
   compatible with Mint 21 and newer. Uploads `flip-linux`.
2. **linux-smoke**: on clean Ubuntu 22.04 and 24.04, installs the `.deb` with
   apt, launches it and the AppImage under Xvfb, checks they stay running, and
   uploads screenshots and logs.
3. **windows**: builds the `.msi` and `.exe`, launches `flip.exe` for 15 s,
   and uploads `flip-windows`.
4. **release**: on `v*` tags only, collects every bundle into a **draft**
   GitHub release.

Download artifacts from the workflow run page, or with the CLI:

```bash
gh run download --repo AMOS-GUY/FLipCLock --name flip-linux
```

## Locally on Linux (Ubuntu 22.04+ / Mint 21+)

```bash
sudo apt update
sudo apt install -y build-essential curl wget file libssl-dev libwebkit2gtk-4.1-dev \
  libayatana-appindicator3-dev librsvg2-dev patchelf rpm
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh   # Rust
# Node 22: https://nodejs.org or `nvm install 22`
npm ci
npm run tauri:build
```

Build only one bundle type: `npm run tauri build -- --bundles deb`.

## Locally on Windows

See [DEVELOPMENT-WINDOWS.md](DEVELOPMENT-WINDOWS.md), then run
`npm run tauri:build`.

## Versioning

The version lives in three places. Keep them equal:
`package.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`.
The `tauri` crate minor version must match `@tauri-apps/api` (both 2.12.x).
The Tauri CLI refuses to build when they differ.
