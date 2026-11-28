# Troubleshooting

### Linux: the window is blank or white
Usually a GPU/driver problem with WebKitGTK's DMA-BUF renderer. FLIP already
works around this on NVIDIA's proprietary driver. If you still see it, run:

```bash
WEBKIT_DISABLE_DMABUF_RENDERER=1 flip
```

If that helps, make it permanent by adding the variable to the
`Exec=` line of `~/.local/share/applications/flip.desktop` (copy the file
from `/usr/share/applications/` first), for example
`Exec=env WEBKIT_DISABLE_DMABUF_RENDERER=1 flip`.
As a last resort, `WEBKIT_DISABLE_COMPOSITING_MODE=1` disables GPU
compositing, which makes the flips less smooth.

### Linux: the AppImage does not start ("dlopen(): error loading libfuse.so.2")
Install FUSE 2: `sudo apt install libfuse2` (Mint 21) or
`sudo apt install libfuse2t64` (Mint 22). Or use the `.deb`.

### Linux: no tray icon
Make sure the panel has the *System Tray* or *XApp Status* applet (it does by
default in Cinnamon). The `.deb` depends on `libayatana-appindicator3-1`.
Without a tray, FLIP turns off "Close to tray" automatically so the window
cannot get lost.

### "Always on top" does nothing
On Wayland, the compositor may refuse it. Use the default Cinnamon (X11)
session. On X11, make sure you are not in fullscreen. FLIP leaves fullscreen
before entering the mini clock.

### No notification appears
- Check **Settings → Alerts & sound → Send test**.
- Cinnamon: make sure *Do not disturb* is off (System Settings →
  Notifications).
- Windows: check *Focus assist*, and Settings → System → Notifications →
  FLIP. When running `tauri dev`, notifications show under PowerShell's name.
  That is expected for unbundled apps.

### No sound
Sounds can only start after you interact with the window once (webview
autoplay policy). Click or press any key after launch. Check the volume slider
and that "Completion sound" is on.

### The flip looks choppy
Try **Settings → Animation → Speed 1.0× / Intensity Natural**, and close
other GPU-heavy apps. On very old GPUs, choose "Subtle" intensity or turn the
flip animation off.

### Reset everything
Settings → Data → Reset all settings. To wipe all data, delete
`~/.local/share/app.flipclock.desktop/` (Linux) or
`%LOCALAPPDATA%\app.flipclock.desktop\` (Windows) while FLIP is closed.

### Building: "Found version mismatched Tauri packages"
Keep the `tauri` crate and `@tauri-apps/api` on the same minor version
(`~2.12` / `^2.12`). See [BUILD.md](BUILD.md#versioning).
