#!/bin/sh
# Tests sync-extension.sh in a throwaway folder: it must install and upgrade,
# and never touch anything it didn't install. Usage: sh test/sync.sh [script]
here=$(cd "$(dirname "$0")/.." && pwd)
script=${1:-$here/sync-extension.sh}
T=$(mktemp -d) || exit 1
trap 'rm -rf -- "$T"' EXIT
failed=0
ok() { if eval "$2"; then echo "PASS  $1"; else echo "FAIL  $1"; failed=1; fi; }
fresh() { # new empty home, and a copy of the extension to install from
  H=$(mktemp -d "$T/home.XXXXXX"); S=$H/src; D=$H/share/omarchy-web-theme/extension; P=$H/colors.toml
  cp -r "$here/extension" "$S"; echo palette > "$P"
}
run() { sh "$script" "$S" "$D" "$P" >/dev/null 2>&1; }
state() { (cd "$1" && find . -printf '%p %y %l %i %T@\n' | sort; find . -type f -exec sha256sum {} + | sort) }

fresh; run; rc=$?
ok "fresh install" '[ $rc = 0 ] && cmp -s "$S/content.js" "$D/content.js" && cmp -s "$S/browser-manifest.json" "$D/manifest.json" && [ "$(cat "$D/colors.toml")" = palette ]'
ok "no temp files left" '[ -z "$(find "$D" -name "*tmp*")" ]'
a=$(state "$D"); run; rc=$?
ok "second run changes nothing" '[ $rc = 0 ] && [ "$a" = "$(state "$D")" ]'
echo "// v2" >> "$S/content.js"; mv "$S/background.js" "$S/worker.js"; run; rc=$?
ok "upgrade replaces and removes our own files" '[ $rc = 0 ] && cmp -s "$S/content.js" "$D/content.js" && [ -f "$D/worker.js" ] && [ ! -e "$D/background.js" ]'
echo mine > "$D/notes.txt"; echo mine > "$D/extra.js"; echo "// v3" >> "$S/content.js"; run; rc=$?
ok "unrelated files are kept" '[ $rc = 0 ] && [ -f "$D/notes.txt" ] && [ -f "$D/extra.js" ] && cmp -s "$S/content.js" "$D/content.js"'

for c in 1b9a361 935bb74 d857b66; do
  git -C "$here" cat-file -e $c 2>/dev/null || continue # shallow clone
  fresh; mkdir -p "$D"
  for f in content.js background.js; do git -C "$here" show $c:extension/$f > "$D/$f"; done
  git -C "$here" show $c:extension/browser-manifest.json > "$D/manifest.json" 2>/dev/null || git -C "$here" show $c:extension/manifest.json > "$D/manifest.json"
  ln -s "$P" "$D/colors.toml"; run; rc=$?
  ok "upgrade from published $c" '[ $rc = 0 ] && cmp -s "$S/content.js" "$D/content.js" && cmp -s "$S/browser-manifest.json" "$D/manifest.json"'
done

fresh; mkdir -p "$D"; echo mine > "$D/content.js"; a=$(state "$D"); run; rc=$?
ok "a file we didn't install stops everything" '[ $rc != 0 ] && [ "$a" = "$(state "$D")" ]'
fresh; mkdir -p "$D"; echo mine > "$D/colors.toml"; a=$(state "$D"); run; rc=$?
ok "existing colors.toml is kept" '[ $rc != 0 ] && [ "$a" = "$(state "$D")" ]'
fresh; mkdir -p "$D"; echo mine > "$H/victim"; ln -s "$H/victim" "$D/content.js"; run; rc=$?
ok "symlinked file is not followed or replaced" '[ $rc != 0 ] && [ "$(cat "$H/victim")" = mine ] && [ -L "$D/content.js" ]'
fresh; mkdir -p "$D"; echo mine > "$H/victim"; for n in content.js background.js manifest.json; do ln -s "$H/victim" "$D/.$n.tmp"; done; run; rc=$?
ok "planted temp-file links are not written through" '[ $rc = 0 ] && [ "$(cat "$H/victim")" = mine ]'
fresh; mkdir -p "$H/other" "${D%/*}"; echo mine > "$H/other/keep.js"; ln -s "$H/other" "$D"; a=$(state "$H/other"); run; rc=$?
ok "symlinked extension folder refused" '[ $rc != 0 ] && [ "$a" = "$(state "$H/other")" ]'
fresh; mkdir -p "$H/other/extension" "$H/share"; echo mine > "$H/other/extension/keep.js"; ln -s "$H/other" "$H/share/omarchy-web-theme"; a=$(state "$H/other"); run; rc=$?
ok "symlinked parent folder refused" '[ $rc != 0 ] && [ "$a" = "$(state "$H/other")" ]'
fresh; D=$H/Documents; mkdir "$D"; echo mine > "$D/a.js"; a=$(state "$D"); run; rc=$?
ok "any other target refused" '[ $rc != 0 ] && [ "$a" = "$(state "$D")" ]'
fresh; mkdir -p "$D"; echo mine > "$H/victim"; ln -s "$H/victim" "$D/.installed"; run; rc=$?
ok "symlinked record refused" '[ $rc != 0 ] && [ "$(cat "$H/victim")" = mine ]'
fresh; rm "$S/browser-manifest.json"; run; rc=$?
ok "missing source changes nothing" '[ $rc != 0 ] && [ ! -e "$D" ]'

[ $failed = 0 ] && echo "all passed" || echo FAILED
exit $failed
