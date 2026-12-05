#!/usr/bin/env bash
# Install FLIP Desklet (flip-clock@amosguy) for the current user.
# No root needed: it copies the desklet into
#   ~/.local/share/cinnamon/desklets/flip-clock@amosguy
#
#   desklet/install.sh             install or update
#   desklet/install.sh --add       install and put one clock on the desktop
#   desklet/install.sh --link      symlink instead of copy (for development)
#   desklet/install.sh --uninstall remove it (your settings are kept)
#   desklet/install.sh --help
set -euo pipefail

UUID="flip-clock@amosguy"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC="$HERE/$UUID/files/$UUID"
DESKLETS="${XDG_DATA_HOME:-$HOME/.local/share}/cinnamon/desklets"
DEST="$DESKLETS/$UUID"

say() { printf '\033[1m%s\033[0m\n' "$*"; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

cinnamon_running() {
  command -v gdbus >/dev/null 2>&1 &&
    gdbus call --session --dest org.freedesktop.DBus --object-path /org/freedesktop/DBus \
      --method org.freedesktop.DBus.NameHasOwner org.Cinnamon 2>/dev/null | grep -q true
}

is_enabled() {
  command -v gsettings >/dev/null 2>&1 &&
    gsettings get org.cinnamon enabled-desklets 2>/dev/null | grep -q "'$UUID:"
}

reload() {
  # Ask a running Cinnamon to load the new code (only if the desklet is in use).
  if cinnamon_running && is_enabled; then
    gdbus call --session --dest org.Cinnamon --object-path /org/Cinnamon \
      --method org.Cinnamon.ReloadXlet "$UUID" DESKLET >/dev/null 2>&1 &&
      say "Reloaded the running desklet."
  fi
}

add_to_desktop() {
  command -v gsettings >/dev/null 2>&1 || die "gsettings not found; add the desklet from Cinnamon's Desklets settings instead."
  if is_enabled; then
    say "FLIP Clock is already on your desktop."
    return
  fi
  local id list
  id="$(gsettings get org.cinnamon next-desklet-id)"
  list="$(gsettings get org.cinnamon enabled-desklets)"
  list="${list#@as }"
  if [ "$list" = "[]" ]; then
    list="['$UUID:$id:120:120']"
  else
    list="${list%]}, '$UUID:$id:120:120']"
  fi
  gsettings set org.cinnamon enabled-desklets "$list"
  gsettings set org.cinnamon next-desklet-id "$((id + 1))"
  say "Added FLIP Clock to the desktop. Drag it where you like."
}

install_files() {
  local mode="$1"
  [ -f "$SRC/metadata.json" ] || die "Package not found at $SRC (run this script from the FLIP repository)."
  [ "$(id -u)" -ne 0 ] || say "Note: running as root installs the desklet for root only."
  mkdir -p "$DESKLETS"
  if [ -L "$DEST" ] || [ -e "$DEST" ]; then rm -rf "$DEST"; fi
  if [ "$mode" = link ]; then
    ln -s "$SRC" "$DEST"
  else
    cp -r "$SRC" "$DEST.tmp.$$"
    mv "$DEST.tmp.$$" "$DEST"
  fi
  say "Installed FLIP Desklet to $DEST"
}

case "${1:-}" in
  -h|--help) sed -n '2,11p' "$0" ;;
  --uninstall)
    if is_enabled; then
      say "Remove the clock from the desktop first (right-click it → Remove this desklet),"
      say "or it will be removed the next time Cinnamon starts."
    fi
    rm -rf "$DEST"
    say "Removed $DEST. Settings remain in ~/.config/cinnamon/spices/$UUID (delete to reset)."
    ;;
  --link) install_files link; reload ;;
  --add) install_files copy; reload; add_to_desktop ;;
  "") install_files copy; reload
      say "Next: right-click the desktop → Add Desklets → FLIP Clock → Add to desktop." ;;
  *) die "Unknown option: $1 (try --help)" ;;
esac
