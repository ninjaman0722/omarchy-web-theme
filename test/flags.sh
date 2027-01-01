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
printf '#!/bin/sh\necho "dismiss $*" >> "$NOTES.gone"\n' > "$T/bin/omarchy-notification-dismiss"
day() { printf '#!/bin/sh\necho 2026-01-0%s\n' "$1" > "$T/bin/date"; chmod +x "$T/bin/date"; }; day 1
for b in chromium brave-origin; do printf '#!/bin/sh\n' > "$T/bin/$b"; done
chmod +x "$T/bin/"*
fresh() {
  H=$(mktemp -d "$T/h.XXXXXX"); C=$H/config; E=$H/share/omarchy-web-theme/extension; G=$H/plugin; NOTES=$H/notes
  mkdir -p "$C" "$E" "$G"; export HOME="$H"; echo '{}' > "$E/manifest.json"; : > "$NOTES"; export NOTES
  F=$C/chromium-flags.conf
}
# Without the real Chrome, if this machine has it.
mkdir "$T/tools"; for c in sh id stat awk readlink mktemp cp mv rm mkdir rmdir grep sleep cat jq; do ln -s "$(command -v $c)" "$T/tools/$c"; done
add() { e=$(PATH="$T/bin:$T/tools" sh "$script" add "$E" "$C" 2>&1); rc=$?; }
remove() { e=$(PATH="$T/bin:$T/tools" WEB_THEME_WAIT=0 sh "$script" remove "$E" "$C" "$G" 2>&1); rc=$?; }
conf() { printf '%s\n' '# my flags' '--ozone-platform=wayland' "$1" '--no-default-browser-check'; }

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
# awk does the editing: the user saves the file just after it has read it.
busy() { printf '#!/bin/sh\n"%s" "$@"; r=$?\n[ -e "%s" ] || { : > "%s"; echo --mine >> "%s"; }\nexit $r\n' "$T/tools/awk" "$H/saved" "$H/saved" "$F" > "$T/bin/awk"; chmod +x "$T/bin/awk"; }
fresh; conf '--load-extension=/a/one' > "$F"; busy; add
ok "saved by the user at the same moment: both changes kept" 'grep -Fxq -e --mine "$F" && grep -Fxq -e "--load-extension=/a/one,$E" "$F"'
rm "$H/saved"; rmdir "$G"; remove
ok "the same while removing" '[ "$(grep -Fxc -e --mine "$F")" = 2 ] && ! grep -Fq "$E" "$F"'
rm "$T/bin/awk"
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
ok "installed browsers without a flags file get one" '(for x in brave-flags.conf $V $U; do [ "$(cat "$C/$x")" = "--load-extension=$E" ] || exit 1; done)'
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
: > "$NOTES.gone"; remove; ok "cards stay while the plugin is installed" '[ ! -s "$NOTES.gone" ]'
rmdir "$G"; remove; ok "removing the plugin clears its cards" '[ $(grep -c "^dismiss " "$NOTES.gone") = 4 ]'

# Reminders: what the browsers' profiles say. on, off or none; then Developer mode.
prefs() { # browser folder, profile, ours|none, developer mode
  mkdir -p "$C/$1/$2"; p=/some/other/extension; [ "$3" != ours ] || p=$E
  echo "{\"extensions\":{\"settings\":{\"aaaa\":{\"path\":\"$p\"},\"bbbb\":{}}$4}}" > "$C/$1/$2/Preferences"
}
on=',"ui":{"developer_mode":true}' off=',"ui":{"developer_mode":false}'
cards() { [ "$(wc -l < "$NOTES")" = "$1" ]; }
fresh; day 1; isdefault microsoft-edge.desktop; add; prefs microsoft-edge Default ours ''; add
ok "Edge: no second card on the same day" 'cards 1'
day 2; add; add; ok "Edge without Developer mode: a reminder the next day, once" 'cards 2 && tail -n 1 "$NOTES" | grep -Fq "off until Developer mode is on. Click to start. --sticky --exec sh $script edge $E $C"'
for d in 3 4 5; do day $d; add; done; ok "three cards at most" 'cards 3'
fresh; day 1; isdefault chromium.desktop; add; : > "$NOTES"; prefs microsoft-edge Default ours "$off"; add
ok "Edge isn't the default but switched it off: a reminder" 'cards 1 && grep -Fq "Microsoft Edge" "$NOTES"'
day 2; prefs microsoft-edge 'Profile 1' ours "$on"; add; ok "Edge: quiet once it works in a profile" 'cards 1'
rm -r "$C/microsoft-edge/Profile 1"; : > "$C/microsoft-edge-stable-flags.conf"; add; ok "Edge: quiet if the user took it out of the flags file" 'cards 1'
fresh; day 1; add; : > "$NOTES"; mkdir -p "$C/microsoft-edge/Default"; echo '{"ext' > "$C/microsoft-edge/Default/Preferences"; add
ok "unreadable settings: quiet" '[ $rc = 0 ] && [ -z "$e" ] && cards 0'
cp "$T/bin/microsoft-edge-stable" "$T/bin/google-chrome-stable"
fresh; day 1; isdefault google-chrome.desktop; add; prefs google-chrome Default none "$off"; day 2; add
ok "Chrome is the default, never loaded: a reminder with all the steps" 'cards 2 && tail -n 1 "$NOTES" | grep -Fq "sh $script chrome $E"'
prefs google-chrome Default ours "$on"; day 3; add; ok "Chrome: quiet once it works" 'cards 2'
prefs google-chrome Default none "$on"; day 4; add; ok "Chrome: quiet if the user removed it" 'cards 2'
prefs google-chrome Default ours "$off"; cp "$C/google-chrome/Default/Preferences" "$H/before"; add
ok "Chrome's Developer mode was turned off: a reminder about that" 'cards 3 && tail -n 1 "$NOTES" | grep -Fq "sh $script chrome-switch $E"'
ok "the browser's settings are only read" 'cmp -s "$H/before" "$C/google-chrome/Default/Preferences"'
for b in google-chrome microsoft-edge; do fresh; day 1; isdefault $b.desktop; prefs $b Default ours "$on"; add; ok "$b already works when the plugin is turned on: no card" 'cards 0'; done
fresh; day 1; isdefault chromium.desktop; add; : > "$NOTES"; prefs google-chrome Default none "$on"; day 2; add
ok "Chrome isn't the default and never had it: quiet" 'cards 0'
rm -f "$T/opened"; PATH="$T/bin:$T/tools" sh "$script" chrome-switch "$E" "$C"
ok "clicking it helps with Chrome's switch" 'grep -q "chrome://extensions" "$NOTES" && [ -e "$T/opened" ]'
ok "no temp files left" '[ -z "$(find "$T" -name ".web-theme.*")" ]'

# Firefox and Zen: the program that hands the add-on the theme, and the add-on's page.
rm -f "$T/bin/"*-stable; M=.mozilla/native-messaging-hosts J=$M/ninjaman0722.web_theme.json
for b in firefox zen-browser; do printf '#!/bin/sh\necho "%s $*" > "%s"\n' $b "$T/opened" > "$T/bin/$b"; chmod +x "$T/bin/$b"; done
fresh; day 1; isdefault firefox.desktop; add; add
ok "Firefox: told where the program is" '[ "$(jq -r .path "$H/$J")" = "$here/firefox-host.sh" ] && [ "$(jq -c .allowed_extensions "$H/$J")" = "[\"web-theme@ninjaman0722\"]" ]'
ok "Firefox is the default: one card, for the add-on's page" 'cards 1 && grep -Fq "Web Theme in Firefox Firefox needs one add-on. Click to open its page. --sticky --exec sh $script firefox $E" "$NOTES"'
rm -f "$T/opened"; PATH="$T/bin:$T/tools" sh "$script" firefox "$E" "$C"
ok "clicking it opens the page" 'grep -Fxq "firefox https://addons.mozilla.org/firefox/addon/web-theme-for-omarchy/" "$T/opened"'
day 2; add; ok "still not there the next day: a reminder" 'cards 2'
mkdir -p "$C/mozilla/firefox/a.default/extensions"; : > "$C/mozilla/firefox/a.default/extensions/web-theme@ninjaman0722.xpi"; day 3; add; ok "quiet once it's there" 'cards 2'
rm -r "$C/mozilla"; day 4; add; ok "quiet if the user removed it" 'cards 2'
rmdir "$G"; remove; ok "removed again, with the folders made for it" '[ ! -e "$H/.mozilla" ]'
fresh; isdefault zen.desktop; add; ok "Zen: its own card" 'cards 1 && grep -Fq "sh $script zen $E" "$NOTES"'
fresh; isdefault chromium.desktop; mkdir -p "$H/$M"; echo '{}' > "$H/$M/other.json"; add
ok "Firefox isn't the default: set up, without a card" '[ -e "$H/$J" ] && ! grep -Fq Firefox "$NOTES"'
rmdir "$G"; remove; ok "someone else's program there is kept" '[ ! -e "$H/$J" ] && [ -e "$H/$M/other.json" ]'
fresh; mkdir -p "$H/$M"; echo '{"name":"x"}' > "$H/$J"; add; ok "a file there that isn't ours is left alone" '[ "$(cat "$H/$J")" = "{\"name\":\"x\"}" ] && [ -n "$e" ]'
rmdir "$G"; remove; ok "also on removal" '[ -e "$H/$J" ]'
fresh; mkdir -p "$H/$M"; chmod 777 "$H/$M"; add; ok "a folder others can write to is left alone" '[ ! -e "$H/$J" ] && [ -n "$e" ]'
# The browsers built on Firefox, and Ladybird, each as the only one of its kind.
rm "$T/bin/firefox" "$T/bin/zen-browser"
only() { # command, desktop entry, label, where its profile keeps the add-on
  cmd=$1 label=$3
  printf '#!/bin/sh\necho "%s $*" > "%s"\n' "$1" "$T/opened" > "$T/bin/$1"; chmod +x "$T/bin/$1"
  fresh; day 1; isdefault "$2"; add
  ok "$3: told where the program is, one card" '[ -e "$H/$J" ] && cards 1 && grep -Fq "Web Theme in $label $label needs one add-on" "$NOTES"'
  rm -f "$T/opened"; PATH="$T/bin:$T/tools" sh "$script" "$1" "$E" "$C"
  ok "$3: clicking it opens the page" 'grep -Fxq "$cmd https://addons.mozilla.org/firefox/addon/web-theme-for-omarchy/" "$T/opened"'
  : > "$NOTES"; mkdir -p "$H/$4/extensions"; : > "$H/$4/extensions/web-theme@ninjaman0722.xpi"; day 2; add; ok "$3: quiet once it's there" '[ ! -s "$NOTES" ]'
  rmdir "$G"; remove; ok "$3: removed again" '[ ! -e "$H/$J" ]'; rm "$T/bin/$1"
}
only librewolf librewolf.desktop LibreWolf config/librewolf/librewolf/a.default-release
only floorp floorp.desktop Floorp config/floorp/a.default-default
only waterfox waterfox.desktop Waterfox .waterfox/a.default-release
only firefox-developer-edition firefox-developer-edition.desktop 'Firefox Developer Edition' config/mozilla/firefox/a.dev-edition-default
only firefox-esr firefox-esr.desktop 'Firefox ESR' config/mozilla/firefox/a.default-esr
printf '#!/bin/sh\necho "ladybird $*" > "%s"\n' "$T/opened" > "$T/bin/ladybird"; chmod +x "$T/bin/ladybird"
fresh; day 1; isdefault org.ladybird.Ladybird.desktop; add; ok "Ladybird: told where the program is, one card" '[ -e "$H/$J" ] && cards 1'
PATH="$T/bin:$T/tools" sh "$script" ladybird "$E" "$C"; ok "Ladybird: clicking it shows the steps and opens the page" 'grep -q about:extensions "$NOTES" && grep -Fq "ladybird https://addons" "$T/opened"'
L=$H/.local/share/Ladybird/Profiles/default/Extensions; mkdir -p "$L"; : > "$NOTES"
echo '{"extensionsV2":[{"id":"web-theme@ninjaman0722","removed":true}]}' > "$L/InstalledExtensions.json"; day 2; add; ok "Ladybird: an add-on that was removed doesn't count" 'cards 1'
echo '{"extensionsV2":[{"id":"web-theme@ninjaman0722","removed":false}]}' > "$L/InstalledExtensions.json"; day 3; : > "$NOTES"; add; ok "Ladybird: quiet once it's there" '[ ! -s "$NOTES" ]'
PATH="$T/bin:$T/tools" sh "$script" nonsense "$E" "$C" 2>/dev/null; ok "an unknown mode is refused" '[ $? != 0 ]'
rm "$T/bin/ladybird"; fresh; add; ok "without Firefox, no folder is made" '[ ! -e "$H/.mozilla" ]'
mkdir -p "$H/.local/state/omarchy/current/theme"; P=$H/.local/state/omarchy/current/theme/colors.toml; cp "$here/test/nord.toml" "$P"
printf '\001\000\000\0000' | sh "$here/firefox-host.sh" > "$H/answer"
ok "the program answers with the theme, and its length" '[ "$(tail -c +5 "$H/answer" | jq -j .; echo .)" = "$(cat "$P"; echo .)" ] && [ $(od -An -tu4 -N4 "$H/answer") = $(($(wc -c < "$H/answer") - 4)) ]'
rm "$P"; printf '\001\000\000\0000' | sh "$here/firefox-host.sh" > "$H/answer" 2>/dev/null; ok "and with nothing if there is no theme" '[ ! -s "$H/answer" ]'

[ $failed = 0 ] && echo "all passed" || echo FAILED
exit $failed
