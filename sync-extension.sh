#!/bin/sh
# Copies the extension to where the browser loads it from, and links its
# palette to the current Omarchy theme. Run by Service.qml at shell start.
# Usage: sync-extension.sh <extension source dir> <target dir> <theme colors.toml>
#
# The browser manifest is kept as browser-manifest.json in the repository
# (the plugin marketplace allows only one manifest.json, Omarchy's own) and
# installed as manifest.json.
#
# Only changed files are replaced, each through a temp file and a rename, so a
# browser starting at the same time never reads a half-written file. Anything
# else in the target (files an older version shipped) is removed.
src=$1 dst=$2 palette=$3
mkdir -p -- "$dst" || exit 1
install_file() { # source file, name in the target
  cmp -s -- "$1" "$dst/$2" && return 0
  cp -- "$1" "$dst/.$2.tmp" && mv -f -- "$dst/.$2.tmp" "$dst/$2"
}
install_file "$src/browser-manifest.json" manifest.json || exit 1
for f in "$src"/*.js; do
  [ -f "$f" ] || continue
  install_file "$f" "${f##*/}" || exit 1
done
for f in "$dst"/*; do
  n=${f##*/}
  case $n in manifest.json|colors.toml) continue ;; esac
  case $n in *.js) [ -e "$src/$n" ] && continue ;; esac
  [ -f "$f" ] && [ ! -L "$f" ] && rm -f -- "$f"
done
[ "$(readlink -- "$dst/colors.toml")" = "$palette" ] || ln -sfn -- "$palette" "$dst/colors.toml"
exit 0
