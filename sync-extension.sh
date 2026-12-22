#!/bin/sh
# Copies the extension to where the browser loads it from, and links its
# palette to the current Omarchy theme. Run by Service.qml at shell start.
# Usage: sync-extension.sh <extension source dir> <target dir> <theme colors.toml>
#
# Only changed files are replaced, each through a temp file and a rename, so a
# browser starting at the same time never reads a half-written file. Files a
# newer version no longer ships are removed.
src=$1 dst=$2 palette=$3
mkdir -p -- "$dst" || exit 1
for f in "$src"/*.js "$src"/*.json; do
  [ -f "$f" ] || continue
  n=${f##*/}
  cmp -s -- "$f" "$dst/$n" && continue
  cp -- "$f" "$dst/.$n.tmp" && mv -f -- "$dst/.$n.tmp" "$dst/$n" || exit 1
done
for f in "$dst"/*.js "$dst"/*.json; do
  [ -f "$f" ] && [ ! -e "$src/${f##*/}" ] && rm -f -- "$f"
done
[ "$(readlink -- "$dst/colors.toml")" = "$palette" ] || ln -sfn -- "$palette" "$dst/colors.toml"
exit 0
