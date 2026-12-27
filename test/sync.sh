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
ok "popup and icons come along" '(for f in popup.html popup.js icon-16.png icon-128.png; do cmp -s "$S/$f" "$D/$f" || exit 1; done)'
ok "no temp files left" '[ -z "$(find "$D" -name "*tmp*")" ]'
a=$(state "$D"); run; rc=$?
ok "second run changes nothing" '[ $rc = 0 ] && [ "$a" = "$(state "$D")" ]'
echo "// v2" >> "$S/content.js"; mv "$S/background-5.js" "$S/worker.js"; run; rc=$?
ok "upgrade replaces and removes our own files" '[ $rc = 0 ] && cmp -s "$S/content.js" "$D/content.js" && [ -f "$D/worker.js" ] && [ ! -e "$D/background-5.js" ]'
echo mine > "$D/notes.txt"; echo mine > "$D/extra.js"; echo "// v3" >> "$S/content.js"; run; rc=$?
ok "unrelated files are kept" '[ $rc = 0 ] && [ -f "$D/notes.txt" ] && [ -f "$D/extra.js" ] && cmp -s "$S/content.js" "$D/content.js"'

# Killed halfway through an upgrade (at the third file put in place), and the
# next start already brings a newer version.
fresh; run; mkdir "$H/bin"
for f in content.js background-5.js browser-manifest.json; do echo >> "$S/$f"; done
printf '#!/bin/sh\necho x >> "%s"\n[ $(wc -l < "%s") -lt 3 ] || { kill -9 $PPID; exit 1; }\nexec "%s" "$@"\n' "$H/n" "$H/n" "$(command -v mv)" > "$H/bin/mv"; chmod +x "$H/bin/mv"
PATH="$H/bin:$PATH" sh "$script" "$S" "$D" "$P" >/dev/null 2>&1; killed=$?
for f in content.js background-5.js browser-manifest.json; do echo >> "$S/$f"; done; run; rc=$?
ok "interrupted upgrade is picked up by a later version" '[ $killed = 137 ] && [ $rc = 0 ] && cmp -s "$S/content.js" "$D/content.js" && cmp -s "$S/background-5.js" "$D/background-5.js" && cmp -s "$S/browser-manifest.json" "$D/manifest.json"'

for c in 1b9a361 935bb74 d857b66; do
  git -C "$here" cat-file -e $c 2>/dev/null || { echo "SKIP  upgrade from published $c (not in this clone)"; continue; }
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

# --- other accounts ---
refused() { # name: the run must fail for the permission reason and change nothing
  a=$(state "$D"); e=$(sh "$script" "$S" "$D" "$P" 2>&1); rc=$?
  ok "$1" '[ $rc != 0 ] && [ "$a" = "$(state "$D")" ] && case $e in *"another account"*|*"other accounts"*) true ;; *) false ;; esac'
}
fresh; (umask 000; mkdir -m 755 "$H/share"; run); rc=$?
ok "loose umask still installs privately" '[ $rc = 0 ] && [ -z "$(find "$H/share" ! -type l -perm /022)" ]'
for w in g+w o+w; do
  fresh; run; chmod $w "$D"; echo "// v2" >> "$S/content.js"; refused "extension folder with $w refused"
  fresh; run; chmod $w "${D%/*}"; echo "// v2" >> "$S/content.js"; refused "omarchy-web-theme folder with $w refused"
  fresh; run; chmod $w "$H/share"; echo "// v2" >> "$S/content.js"; refused "parent folder with $w refused"
  fresh; run; chmod $w "$D/.installed"; echo "// v2" >> "$S/content.js"; refused "record with $w refused"
done
fresh; mkdir -p "$D"; cp "$S/content.js" "$D/"; chmod 777 "$D"; refused "writable folder without a record refused"
fresh; mkdir -m 777 "$H/loose"; mkdir "$H/loose/real"; ln -s "$H/loose/real" "$H/share"; mkdir -p "$D"; refused "writable folder behind a symlinked parent refused"
fresh; run; chmod 666 "$D/content.js"; i=$(stat -c %i "$D/content.js"); run; rc=$?
ok "writable installed file replaced by a private copy" '[ $rc = 0 ] && cmp -s "$S/content.js" "$D/content.js" && [ "$(stat -c %a "$D/content.js")" = 644 ] && [ "$i" != "$(stat -c %i "$D/content.js")" ]'
if command -v setfacl >/dev/null && fresh && run && setfacl -m u:65534:rwx "$D" 2>/dev/null; then
  echo "// v2" >> "$S/content.js"; refused "write access through an ACL refused"
else echo "SKIP  write access through an ACL (no setfacl here)"; fi
# Files owned by someone else need root to create, so stat is made to say so.
real=$(command -v stat); mkdir "$T/bin"
printf '#!/bin/sh\nfor a; do :; done\nout=$("%s" "$@") || exit 1\n[ "${a##*/}" = "$FOREIGN" ] && out="12345 ${out#* }"\necho "$out"\n' "$real" > "$T/bin/stat"; chmod +x "$T/bin/stat"
for n in extension omarchy-web-theme .installed; do
  fresh; run; echo "// v2" >> "$S/content.js"; a=$(state "$D")
  e=$(FOREIGN=$n PATH="$T/bin:$PATH" sh "$script" "$S" "$D" "$P" 2>&1); rc=$?
  ok "$n owned by another account refused" '[ $rc != 0 ] && [ "$a" = "$(state "$D")" ] && case $e in *"another account"*) true ;; *) false ;; esac'
done

[ $failed = 0 ] && echo "all passed" || echo FAILED
exit $failed
