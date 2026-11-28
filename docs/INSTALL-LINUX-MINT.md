# Installing FLIP on Linux Mint

Supported: **Linux Mint 21.x** (Ubuntu 22.04 base) and **Linux Mint 22.x**
(Ubuntu 24.04 base), on 64-bit x86. Other Ubuntu-based distributions from
22.04 onwards work the same way.

You do **not** need Rust, Node.js or any development tools to install FLIP.

## Option 1: `.deb` package (recommended)

The `.deb` integrates with the Mint menu, installs its dependencies
automatically, and is removed cleanly with apt.

1. Download `FLIP_<version>_amd64.deb` from the
   [Releases page](https://github.com/AMOS-GUY/FLipCLock/releases).
   Before a release exists: open the latest successful
   **Build desktop apps** run under *Actions* and download the `flip-linux`
   artifact.
2. Install it:

   ```bash
   cd ~/Downloads
   sudo apt install ./FLIP_*_amd64.deb
   ```

   You can also double-click the file and choose **Install Package** in
   Mint's package installer.
3. Start **FLIP** from the menu (*Office*), or run `flip` in a terminal.

Update: install the newer `.deb` the same way.
Remove: `sudo apt remove flip`.

## Option 2: AppImage (portable, no root)

```bash
chmod +x FLIP_*_amd64.AppImage
./FLIP_*_amd64.AppImage
```

AppImages need FUSE 2:

```bash
sudo apt install libfuse2      # Mint 21
sudo apt install libfuse2t64   # Mint 22
```

## Option 3: install script

`scripts/install-linux.sh` installs FLIP for your user. It downloads the
latest release, or uses a file you pass to it.

```bash
# from a clone of the repository, or after downloading the script
bash scripts/install-linux.sh                       # newest release (.deb via apt)
bash scripts/install-linux.sh ~/Downloads/FLIP_1.0.0_amd64.deb
bash scripts/install-linux.sh --appimage            # AppImage into ~/.local/bin + menu entry
bash scripts/install-linux.sh --uninstall
```

## Desktop integration notes (Cinnamon)

| Feature | X11 (Mint default) | Wayland session (experimental in Mint) |
| --- | --- | --- |
| Always on top | ✅ | ⚠️ the compositor decides; may be ignored |
| Mini clock (borderless, resizable) | ✅ | ✅, but the window position is not restored |
| Fullscreen | ✅ | ✅ |
| Desktop notifications | ✅ (Cinnamon notification daemon) | ✅ |
| Tray icon & menu | ✅ (xapp/appindicator). Left click does nothing; use the menu | ✅ |
| Launch at login | ✅ (`~/.config/autostart/FLIP.desktop`) | ✅ |

- **Do Not Disturb** in Cinnamon hides notifications. Sounds still play.
- If the window is blank on an NVIDIA machine, see
  [TROUBLESHOOTING.md](TROUBLESHOOTING.md).

## What has been verified

Automated on every build (GitHub Actions, `build.yml`):

- Bundles are built on **Ubuntu 22.04**: `.deb`, `.AppImage` and `.rpm`.
- On fresh **Ubuntu 22.04** and **Ubuntu 24.04** runners, the `.deb` installs
  through apt (so all runtime dependencies resolve), and the installed app
  starts under Xvfb and stays running. A screenshot is uploaded as an
  artifact.
- The **AppImage** starts and stays running on both.

Not yet verified by hand on a physical Linux Mint machine: tray menu
interaction, always on top under Cinnamon's window manager, notification
appearance, and autostart after login. These use standard Tauri/GTK mechanisms
that Cinnamon supports. Please report anything that misbehaves.

## Uninstall and data

- Remove the app: `sudo apt remove flip`, or delete the AppImage.
- Your settings and history stay in
  `~/.local/share/app.flipclock.desktop/`. Delete that folder to reset FLIP
  completely.
