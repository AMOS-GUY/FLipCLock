#!/usr/bin/env bash
# Install FLIP on Linux Mint / Ubuntu.
#
#   install-linux.sh                 newest GitHub release, .deb via apt (recommended)
#   install-linux.sh FILE.deb        install a downloaded .deb
#   install-linux.sh FILE.AppImage   install a downloaded AppImage for this user
#   install-linux.sh --appimage      newest release as AppImage for this user (no root)
#   install-linux.sh --uninstall     remove FLIP (both kinds)
set -euo pipefail

REPO="AMOS-GUY/FLipCLock"
BIN_DIR="$HOME/.local/bin"
APP_DIR="$HOME/.local/share/applications"
ICON_DIR="$HOME/.local/share/icons/hicolor/128x128/apps"

say() { printf '\033[1m%s\033[0m\n' "$*"; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

[ "$(uname -m)" = "x86_64" ] || die "FLIP builds are currently x86_64 only."

latest_asset() {
  local pattern="$1"
  command -v curl >/dev/null || die "curl is required (sudo apt install curl)"
  curl -fsSL "https://api.github.com/repos/$REPO/releases/latest" \
    | grep -o '"browser_download_url": *"[^"]*"' | cut -d'"' -f4 | grep -E "$pattern" | head -n1
}

download() {
  local url="$1" out
  out="$(mktemp -d)/$(basename "$url")"
  say "Downloading $(basename "$url")…"
  curl -fL --progress-bar -o "$out" "$url"
  printf '%s' "$out"
}

install_deb() {
  say "Installing $1 with apt (you may be asked for your password)…"
  sudo apt-get install -y "$(realpath "$1")"
  say "Done. Start FLIP from the menu or run: flip"
}

install_appimage() {
  local src="$1"
  if ! ldconfig -p 2>/dev/null | grep -q 'libfuse.so.2'; then
    say "AppImages need FUSE 2. Install it with one of:"
    echo "  sudo apt install libfuse2      # Mint 21 / Ubuntu 22.04"
    echo "  sudo apt install libfuse2t64   # Mint 22 / Ubuntu 24.04"
  fi
  mkdir -p "$BIN_DIR" "$APP_DIR" "$ICON_DIR"
  install -m 755 "$src" "$BIN_DIR/flip.AppImage"
  # Extract the icon from the AppImage when possible.
  ( cd "$(mktemp -d)" && "$BIN_DIR/flip.AppImage" --appimage-extract '*.png' >/dev/null 2>&1 \
      && find . -name '*.png' -size +2k | head -n1 | xargs -r -I{} cp {} "$ICON_DIR/flip.png" ) || true
  cat > "$APP_DIR/flip.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=FLIP
Comment=A beautiful flip clock and focus timer
Exec=$BIN_DIR/flip.AppImage
Icon=flip
Categories=Office;Utility;
Terminal=false
StartupWMClass=flip
EOF
  update-desktop-database "$APP_DIR" >/dev/null 2>&1 || true
  say "Installed to $BIN_DIR/flip.AppImage with a menu entry."
}

uninstall() {
  if dpkg -s flip >/dev/null 2>&1; then sudo apt-get remove -y flip; fi
  rm -f "$BIN_DIR/flip.AppImage" "$APP_DIR/flip.desktop" "$ICON_DIR/flip.png"
  say "FLIP removed. Your data is kept in ~/.local/share/app.flipclock.desktop (delete it to reset)."
}

case "${1:-}" in
  --uninstall) uninstall ;;
  --appimage)
    url="$(latest_asset '\.AppImage$')" || true
    [ -n "${url:-}" ] || die "No AppImage found in the latest release of $REPO."
    install_appimage "$(download "$url")" ;;
  *.deb) [ -f "$1" ] || die "File not found: $1"; install_deb "$1" ;;
  *.AppImage) [ -f "$1" ] || die "File not found: $1"; install_appimage "$1" ;;
  "")
    url="$(latest_asset '_amd64\.deb$')" || true
    [ -n "${url:-}" ] || die "No .deb found in the latest release of $REPO. Download one from the Actions artifacts and pass it as an argument."
    install_deb "$(download "$url")" ;;
  -h|--help) sed -n '2,9p' "$0" ;;
  *) die "Unknown argument: $1 (try --help)" ;;
esac
