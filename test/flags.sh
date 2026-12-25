#!/bin/sh
# Tests browser-flags.sh on made-up flags files in a throwaway folder.
here=$(cd "$(dirname "$0")/.." && pwd)
script=${1:-$here/browser-flags.sh}
T=$(mktemp -d) || exit 1
trap 'rm -rf -- "$T"' EXIT
failed=0
ok() { if eval "$2"; then echo "PASS  $1"; else echo "FAIL  $1"; failed=1; fi; }
mkdir "$T/bin"
printf '#!/bin/sh\necho "$*" >> "$NOTES"\n' > "$T/bin/omarchy-notification-send"
printf '#!/bin/sh\n' > "$T/bin/omarchy-notification-wait"
printf '#!/bin/sh\necho "dismiss $*" >> "$NOTES"\n' > "$T/bin/omarchy-notification-dismiss"
for b in chromium brave-origin; do printf '#!/bin/sh\n' > "$T/bin/$b"; done
chmod +x "$T/bin/"*
fresh() {
  H=$(mktemp -d "$T/h.XXXXXX"); C=$H/config; E=$H/share/omarchy-web-theme/extension; G=$H/plugin; NOTES=$H/notes
  mkdir -p "$C" "$E" "$G"; echo '{}' > "$E/manifest.json"; : > "$NOTES"; export NOTES
  F=$C/chromium-flags.conf
}
# Without the real Chrome, if this machine has it.
mkdir "$T/tools"; for c in sh id stat awk readlink mktemp cp mv rm grep sleep cat; do ln -s "$(command -v $c)" "$T/tools/$c"; done
add() { e=$(PATH="$T/bin:$T/tools" sh "$script" add "$E" "$C" 2>&1); rc=$?; }
remove() { e=$(PATH="$T/bin:$T/tools:$T/jq" WEB_THEME_WAIT=0 sh "$script" remove "$E" "$C" "$G" 2>&1); rc=$?; }
conf() { printf '%s\n' '# my flags' '--ozone-platform=wayland' "$1" '--no-default-browser-check'; }

mkdir "$T/jq"; ln -s "$(command -v jq)" "$T/jq/jq"
fresh; conf '--load-extension=/a/one,/a/two' > "$F"; cp "$F" "$H/before"; cp "$F" "$C/brave-origin-flags.conf"; add
ok "added to the end of the line, nothing else changed" '[ $rc = 0 ] && conf "--load-extension=/a/one,/a/two,$E" | cmp -s - "$F" && cmp -s "$F" "$C/brave-origin-flags.conf"'
ok "one notification, naming the browsers" '[ "$(cat "$NOTES")" = "Web Theme is installed To see it, close all Chromium and Brave Origin windows, web apps too, then open the browser again." ]'
ok "no flags file is made for browsers that aren't installed" '[ $(ls "$C" | wc -l) = 2 ]'
i=$(stat -c %i "$F"); add
ok "second run changes nothing and stays quiet" '[ "$i" = "$(stat -c %i "$F")" ] && [ $(wc -l < "$NOTES") = 1 ]'
remove; ok "kept while the plugin is installed" 'grep -Fq "$E" "$F"'
rmdir "$G"; remove
ok "removing the plugin restores the files" 'cmp -s "$H/before" "$F" && cmp -s "$H/before" "$C/brave-origin-flags.conf" && [ ! -e "${E%/*}/.browsers" ]'
mkdir "$G"; add
listed() { printf '#!/bin/sh\ncat "%s"\n' "$T/list" > "$T/bin/omarchy-shell"; chmod +x "$T/bin/omarchy-shell"; echo "[{\"id\":\"${G##*/}\",\"enabled\":$1}]" > "$T/list"; }
listed true; remove; ok "kept while the plugin is on" 'grep -Fq "$E" "$F"'
listed false; remove; ok "turning the plugin off takes it out" 'cmp -s "$H/before" "$F"'
rm "$T/bin/omarchy-shell"
add; ok "installing again adds it again" 'grep -Fq "$E" "$F"'
cp "$H/before" "$F"; add; ok "taken out by the user: stays out" 'cmp -s "$H/before" "$F"'
conf '--load-extension=/a/one' > "$C/brave-flags.conf"; add
ok "a browser added later is picked up" 'grep -Fq "$E" "$C/brave-flags.conf" && cmp -s "$H/before" "$F"'

rm "$T/bin/brave-origin"
fresh; printf '%s' '--ozone-platform=wayland' > "$F"; add
ok "no such line, no final newline" '[ "$(cat "$F")" = "--ozone-platform=wayland
--load-extension=$E" ]'
rmdir "$G"; remove; ok "our own line goes away again" '[ "$(cat "$F")" = "--ozone-platform=wayland" ]'
fresh; : > "$F"; add; ok "empty file" '[ "$(cat "$F")" = "--load-extension=$E" ]'
fresh; conf '--load-extension=' > "$F"; add; ok "empty line" 'grep -Fxq -e "--load-extension=$E" "$F"'
fresh; conf "--load-extension=$E,/a/one" > "$F"; rmdir "$G"; remove; ok "removed from the front" 'conf "--load-extension=/a/one" | cmp -s - "$F"'
fresh; conf "--load-extension=/a/one,${E}2,$E,/a/two" > "$F"; rmdir "$G"; remove; ok "removed from the middle, similar name kept" 'conf "--load-extension=/a/one,${E}2,/a/two" | cmp -s - "$F"'
fresh; conf "--load-extension=/a/one,$E" > "$F"; add; ok "already there: not added twice, no notification" 'conf "--load-extension=/a/one,$E" | cmp -s - "$F" && [ ! -s "$NOTES" ]'
fresh; conf '#--load-extension=/a/one' > "$F"; add; ok "commented line is not used" 'grep -Fxq -e "#--load-extension=/a/one" "$F" && grep -Fxq -e "--load-extension=$E" "$F"'

for l in '--load-extension="/a/one two"' '--load-extension=/a/one --mute-audio' '--mute-audio --load-extension=/a/one' '--load-extension /a/one' '--load-extension=/a/one # mine' "--load-extension=/a/one$(printf '\r')" '--load-extension=/a/one
--load-extension=/a/two'; do
  fresh; conf "$l" > "$F"; cp "$F" "$H/before"; add
  ok "left alone, with a warning: $(printf %s "$l" | tr '\r\n' '^|')" 'cmp -s "$H/before" "$F" && [ -n "$e" ] && [ ! -s "$NOTES" ]'
done

fresh; mkdir "$H/dots"; conf '--load-extension=/a/one' > "$H/dots/c"; chmod 600 "$H/dots/c"; ln -s "$H/dots/c" "$F"; add
ok "symlinked file: link and mode kept" '[ -L "$F" ] && grep -Fq "$E" "$H/dots/c" && [ "$(stat -c %a "$H/dots/c")" = 600 ]'
fresh; conf '--load-extension=/a/one' > "$F"; chmod 666 "$F"; cp "$F" "$H/before"; add
ok "file others can write to is left alone" 'cmp -s "$H/before" "$F" && [ -n "$e" ]'
fresh; conf '--load-extension=/a/one' > "$F"; echo mine > "$H/victim"; ln -s "$H/victim" "${E%/*}/.browsers"; add
ok "symlinked record refused" '[ $rc != 0 ] && [ "$(cat "$H/victim")" = mine ]'
fresh; conf '--load-extension=/a/one' > "$F"; rm "$E/manifest.json"; cp "$F" "$H/before"; add
ok "nothing added without an installed extension" '[ $rc != 0 ] && cmp -s "$H/before" "$F"'
fresh; mkdir -p "$H/sp ace/omarchy-web-theme"; mv "$E" "$H/sp ace/omarchy-web-theme/"; E="$H/sp ace/omarchy-web-theme/extension"; conf '--load-extension=/a/one' > "$F"; cp "$F" "$H/before"; add
ok "folder name a flags file can't hold" '[ $rc != 0 ] && cmp -s "$H/before" "$F"'
printf '#!/bin/sh\n' > "$T/bin/google-chrome-stable"; chmod +x "$T/bin/google-chrome-stable"
mv "$T/bin/chromium" "$T/chromium"; fresh; add; add; mv "$T/chromium" "$T/bin/chromium"
ok "only Chrome: one notification that opens the steps" '[ $rc = 0 ] && [ "$(cat "$NOTES")" = "Web Theme in Google Chrome Chrome needs a few steps by hand. Click to start. --sticky --exec sh $script chrome $E $C" ]'
printf '#!/bin/sh\ncat > "%s"\n' "$T/clip" > "$T/bin/wl-copy"; printf '#!/bin/sh\necho "$*" > "%s"\n' "$T/opened" > "$T/bin/google-chrome-stable"; chmod +x "$T/bin/wl-copy"; : > "$NOTES"
PATH="$T/bin:$T/tools" sh "$script" chrome "$E" "$C"
ok "clicking it copies the folder, shows the steps and opens Chrome" '[ "$(cat "$T/clip")" = "$E" ] && grep -q "chrome://extensions" "$NOTES" && grep -q -e --sticky "$NOTES" && [ -e "$T/opened" ]'
fresh; conf '--load-extension=/a/one' > "$F"; cp "$F" "$C/chrome-flags.conf"; cp "$F" "$H/before"; add
ok "Chrome and Chromium: a notification each, Chrome's file untouched" '[ $(wc -l < "$NOTES") = 2 ] && grep -Fq "close all Chromium windows" "$NOTES" && cmp -s "$H/before" "$C/chrome-flags.conf"'
cp "$T/bin/chromium" "$T/bin/brave-origin"
isdefault() { printf '#!/bin/sh\necho %s\n' "$1" > "$T/bin/omarchy-cmd-default-browser"; chmod +x "$T/bin/omarchy-cmd-default-browser"; }
two() { fresh; conf '--load-extension=/a/one' > "$F"; cp "$F" "$C/brave-origin-flags.conf"; }
two; isdefault google-chrome.desktop; add
ok "Chrome is the default: only its card, the others are still set up" '[ $(wc -l < "$NOTES") = 1 ] && grep -Fq "Google Chrome" "$NOTES" && grep -Fq "$E" "$F"'
two; isdefault brave-origin.desktop; add
ok "Brave Origin is the default: only its card" '[ $(wc -l < "$NOTES") = 1 ] && grep -Fq "close all Brave Origin windows" "$NOTES" && grep -Fq "$E" "$F"'
isdefault google-chrome.desktop; add; add
ok "Chrome becomes the default later: its card then, once" '[ $(wc -l < "$NOTES") = 2 ] && grep -Fq "Google Chrome" "$NOTES"'
two; isdefault firefox.desktop; add
ok "another default: a card for each" '[ $(wc -l < "$NOTES") = 2 ] && grep -Fq "close all Chromium and Brave Origin windows" "$NOTES"'
two; isdefault google-chrome-beta.desktop; add
ok "a Chrome we can't open is the default: the others still get their card" 'grep -Fq "close all Chromium and Brave Origin windows" "$NOTES"'
rm "$T/bin/omarchy-cmd-default-browser" "$T/bin/google-chrome-stable"
for b in brave vivaldi-stable helium-browser; do printf '#!/bin/sh\n' > "$T/bin/$b"; chmod +x "$T/bin/$b"; done
V=vivaldi-stable.conf; U=helium-browser-flags.conf
fresh; conf '--load-extension=/a/one' > "$F"; cp "$F" "$C/brave-origin-flags.conf"; add
ok "installed browsers without a flags file get one" 'for x in brave-flags.conf $V $U; do [ "$(cat "$C/$x")" = "--load-extension=$E" ] || exit 1; done'
ok "one notification names them all" '[ "$(cat "$NOTES")" = "Web Theme is installed To see it, close all Chromium, Brave, Brave Origin, Vivaldi and Helium windows, web apps too, then open the browser again." ]'
echo --mute-audio >> "$C/$U"; rmdir "$G"; remove
ok "removing deletes the files we made, unless something was added" '[ ! -e "$C/brave-flags.conf" ] && [ ! -e "$C/$V" ] && [ "$(cat "$C/$U")" = --mute-audio ] && [ -e "$F" ]'
fresh; conf '--load-extension=/a/one' > "$C/$V"; cp "$C/$V" "$H/before"; : > "$C/$U"; add
ok "existing Vivaldi and Helium files are used" 'grep -Fxq -e "--load-extension=/a/one,$E" "$C/$V" && grep -Fq "$E" "$C/$U"'
rm "$C/brave-flags.conf"; add; ok "a file we made and the user deleted stays away" '[ ! -e "$C/brave-flags.conf" ]'
rmdir "$G"; remove; ok "the user's own files stay, even an empty one" 'cmp -s "$H/before" "$C/$V" && [ -e "$C/$U" ]'
fresh; ln -s "$H/nowhere" "$C/$V"; add; ok "a dangling link is left alone" '[ ! -e "$H/nowhere" ] && [ -L "$C/$V" ]'
fresh; isdefault vivaldi-stable.desktop; add; ok "Vivaldi is the default: only its card" '[ $(wc -l < "$NOTES") = 1 ] && grep -Fq "close all Vivaldi windows" "$NOTES"'
fresh; isdefault helium.desktop; add; ok "Helium is the default: only its card" 'grep -Fq "close all Helium windows" "$NOTES"'
printf '#!/bin/sh\necho "$*" > "%s"\n' "$T/opened" > "$T/bin/microsoft-edge-stable"; chmod +x "$T/bin/microsoft-edge-stable"
fresh; isdefault microsoft-edge.desktop; add; add
ok "Edge gets a flags file" '[ "$(cat "$C/microsoft-edge-stable-flags.conf")" = "--load-extension=$E" ]'
ok "Edge is the default: only its card, once" '[ "$(cat "$NOTES")" = "Web Theme in Microsoft Edge Edge needs one switch turned on. Click to start. --sticky --exec sh $script edge $E $C" ]'
rm -f "$T/opened"; : > "$NOTES"
PATH="$T/bin:$T/tools" sh "$script" edge "$E" "$C"
ok "clicking it helps with Edge" 'grep -q "edge://extensions" "$NOTES" && [ -e "$T/opened" ]'
: > "$NOTES"; remove; ok "cards stay while the plugin is installed" '[ ! -s "$NOTES" ]'
rmdir "$G"; remove; ok "removing the plugin clears its cards" '[ $(grep -c "^dismiss " "$NOTES") = 4 ]'
ok "no temp files left" '[ -z "$(find "$T" -name ".web-theme.*")" ]'

[ $failed = 0 ] && echo "all passed" || echo FAILED
exit $failed
