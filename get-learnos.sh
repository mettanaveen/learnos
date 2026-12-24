#!/bin/sh
# One-file installer and updater for macOS and Linux. Save it, then run: sh get-learnos.sh
# The first time it downloads learnos into ~/learnos, then runs the launcher, which checks Node.js, installs learnos,
# puts a "learnos" launcher on your desktop and opens the app.
# Run it again to update: it replaces the program files and keeps your courses, notes, settings and keys.
# The maintainer sets REPO below to the GitHub address before publishing.
REPO="https://github.com/mettanaveen/learnos"
ZIP="${LEARNOS_ZIP:-$REPO/archive/refs/heads/main.zip}"
DEST="$HOME/learnos"

# leaves the new copy in $TMP/new
download() {
  command -v curl >/dev/null 2>&1 || { echo "curl is needed to download learnos."; return 1; }
  command -v unzip >/dev/null 2>&1 || { echo "unzip is needed to unpack learnos."; return 1; }
  TMP="$(mktemp -d)" || return 1
  curl -fsSL "$ZIP" -o "$TMP/learnos.zip" || { echo "Download failed. Check your internet connection."; rm -rf "$TMP"; return 1; }
  unzip -q "$TMP/learnos.zip" -d "$TMP/x" || { echo "Unpacking failed."; rm -rf "$TMP"; return 1; }
  mv "$TMP/x/"* "$TMP/new" || { rm -rf "$TMP"; return 1; }
}

install() {
  if [ -e "$DEST" ]; then
    echo "$DEST already exists but is not learnos. Nothing was changed."
    echo "Rename or remove that folder yourself, then run this again."
    exit 1
  fi
  echo "Downloading learnos into $DEST ..."
  download || exit 1
  mv "$TMP/new" "$DEST" || { rm -rf "$TMP"; exit 1; }
  rm -rf "$TMP"
  chmod +x "$DEST/start-mac-linux.sh" "$DEST/start-mac.command" 2>/dev/null
}

offer_update() {
  if [ -e "$DEST/.git" ]; then echo "This copy was made with git. To update it, run git pull in $DEST."; return; fi
  command -v node >/dev/null 2>&1 || return # the launcher explains how to get Node.js
  if [ -d "$DEST/.learnos-updating" ]; then
    echo "The last update was cut off. Doing it again ..."
  else
    printf 'learnos is already installed. Get the newest version now? Your courses, notes and keys stay. (y/n) '
    OK=""
    read -r OK
    case "$OK" in y|Y|yes|Yes|YES) ;; *) return ;; esac
    echo "Downloading the newest version ..."
  fi
  if ! download; then
    if [ -d "$DEST/.learnos-updating" ]; then echo "Run this again when you are online."; exit 1; fi
    echo "learnos was not updated. Starting the version you have."
    return
  fi
  node "$TMP/new/scripts/update.mjs" "$TMP/new" "$DEST"
  rm -rf "$TMP"
}

# in a function, so that the shell has read the whole file before an update can replace it
main() {
  if [ -f "$DEST/start-mac-linux.sh" ]; then offer_update; else install; fi
  exec sh "$DEST/start-mac-linux.sh"
}
main; exit
