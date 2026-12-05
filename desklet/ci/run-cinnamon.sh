#!/usr/bin/env bash
# Start a virtual X display and a D-Bus session, install the desklet for the
# current user, and run the Cinnamon checks (cinnamon_check.py) in them.
# Meant for CI inside a Linux Mint container; see .github/workflows/desklet.yml.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export OUT="${OUT:-$PWD/desklet-ci}"
mkdir -p "$OUT"

export DISPLAY=:99
export XDG_RUNTIME_DIR
XDG_RUNTIME_DIR="$(mktemp -d)"
chmod 700 "$XDG_RUNTIME_DIR"
export XDG_SESSION_TYPE=x11
export XDG_CURRENT_DESKTOP=X-Cinnamon
export LIBGL_ALWAYS_SOFTWARE=1
export NO_AT_BRIDGE=1

# Cinnamon 6.6 needs a system bus (keyboard layouts come from localed).
# Earlier releases start faster without one in a container.
version="$(cinnamon --version | grep -o '[0-9]\+\.[0-9]\+' | head -n1)"
if [ "$(printf '%s\n6.6\n' "$version" | sort -V | head -n1)" = "6.6" ] &&
   [ ! -S /run/dbus/system_bus_socket ] && command -v dbus-daemon >/dev/null; then
  mkdir -p /run/dbus
  dbus-daemon --system --fork --nopidfile || true
fi

Xvfb :99 -screen 0 1280x800x24 +extension GLX +extension RANDR +render -noreset >"$OUT/xvfb.log" 2>&1 &
XVFB=$!
trap 'kill $XVFB 2>/dev/null || true' EXIT
for _ in $(seq 1 50); do xdpyinfo >/dev/null 2>&1 && break; sleep 0.2; done

bash "$HERE/../install.sh"
dbus-run-session -- python3 "$HERE/cinnamon_check.py"
