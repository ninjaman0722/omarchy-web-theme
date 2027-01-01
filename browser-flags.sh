#!/bin/sh
# Adds the extension to the browsers that load extensions from a flags file, or
# takes it out again once the plugin is removed or turned off. Run by Service.qml.
# Usage: browser-flags.sh add    <extension dir> <config dir>
#        browser-flags.sh remove <extension dir> <config dir> <plugin dir>
#        browser-flags.sh chrome|chrome-switch|edge|<one of $geckos> <extension dir> <config dir>
#
# These browsers start with the flags in a file in ~/.config, and Omarchy loads
# its own extensions through the --load-extension= line there. Our folder is
# added to that line; nothing else in the file is changed. If the browser is
# installed but has no such file, one is made, and deleted again on removal.
#
# - add: once per file, noted in omarchy-web-theme/.browsers. If the user takes
#   it out again, it stays out.
# - remove: does nothing if the plugin is still there and on a few seconds later
#   (the shell also unloads plugins when it reloads or quits). It matters: a
#   browser told to load a missing folder shows an error at every start.
# - Edge turns such extensions off again unless its Developer mode is on, which
#   only the user can do. Google Chrome ignores the line, so there the extension
#   has to be loaded by hand. If one of them is the default browser (or Chrome is
#   installed and we don't know the default), one notification offers to help;
#   clicking it runs "edge" or "chrome", which shows the steps and opens the
#   browser. Neither lets other programs open its extensions page. If the
#   browser's own settings show it still isn't working on a later day, the
#   notification comes back, up to three in all.
# - Firefox, the browsers built on it, and Ladybird take the add-on from Mozilla's
#   store. For those, add tells them where firefox-host.sh is, which hands the
#   add-on the theme, in ~/.mozilla/native-messaging-hosts (remove takes it out
#   again). If one of them is the default browser, a notification opens the
#   add-on's page. Ladybird has no install button there, so it also shows how.
# - A file that isn't what we expect is left alone, with a warning.
set -u
umask 022
names='chromium brave brave-origin vivaldi helium edge' # the ones this was tested with
about() { # name: sets the flags file, command, label and desktop entry
  f=$conf/$1-flags.conf cmd=$1 desktop=$1.desktop
  case $1 in
    chromium) label=Chromium ;;
    brave) label=Brave desktop=brave-browser.desktop ;;
    brave-origin) label='Brave Origin' ;;
    vivaldi) label=Vivaldi cmd=vivaldi-stable f=$conf/vivaldi-stable.conf desktop=vivaldi-stable.desktop ;;
    helium) label=Helium cmd=helium-browser f=$conf/helium-browser-flags.conf ;;
    edge) label='Microsoft Edge' cmd=microsoft-edge-stable f=$conf/microsoft-edge-stable-flags.conf desktop=microsoft-edge.desktop ;;
  esac
}
flag='--load-extension='
addon=web-theme@ninjaman0722 host=ninjaman0722.web_theme
page=https://addons.mozilla.org/firefox/addon/web-theme-for-omarchy/
hosts=$HOME/.mozilla/native-messaging-hosts # all of these look there
geckos='firefox zen librewolf floorp waterfox firefox-developer-edition firefox-esr ladybird'
gecko() { # name: sets the command, label, desktop entry and profile folder
  cmd=$1 desktop=$1.desktop dir=$1
  case $1 in
    firefox) label=Firefox ;;
    zen) label=Zen cmd=zen-browser ;;
    librewolf) label=LibreWolf ;;
    floorp) label=Floorp ;;
    waterfox) label=Waterfox ;;
    firefox-developer-edition) label='Firefox Developer Edition' dir=firefox ;;
    firefox-esr) label='Firefox ESR' dir=firefox ;;
    ladybird) label=Ladybird desktop=org.ladybird.Ladybird.desktop ;;
    *) return 1 ;;
  esac
}

warn() { echo "browser-flags: $*" >&2; }
die() { warn "$*"; exit 1; }
me=$(id -u) || exit 1
private() { # path: owned by us, writable by nobody else
  s=$(stat -c '%u %a' -- "$1") || return 1
  [ "${s% *}" = "$me" ] && [ $((0${s#* } & 022)) -eq 0 ]
}

tmp=
trap '[ -z "$tmp" ] || rm -f -- "$tmp"' EXIT
trap 'exit 1' HUP INT TERM

# Prints the file with $ext added to or taken out of its --load-extension line.
# Exit status: 0 changed, 3 nothing to do, 4 not a file we understand.
edited() { # mode, file
  MODE=$1 EXT=$ext FLAG=$flag awk '
    BEGIN { mode = ENVIRON["MODE"]; ext = ENVIRON["EXT"]; flag = ENVIRON["FLAG"] }
    { line[NR] = $0 }
    /^[[:space:]]*#/ { next }
    index($0, "--load-extension") { n++; at = NR }
    END {
      if (n > 1) exit 4
      if (n == 0) {
        if (mode == "remove") exit 3
        line[++NR] = flag ext
      } else {
        old = line[at]
        # One flag, no quotes, spaces or comments: both launchers read it alike.
        if (index(old, flag) != 1 || old ~ /[[:space:]"\047\\#]/) exit 4
        count = split(substr(old, length(flag) + 1), dir, ",")
        kept = ""; found = 0
        for (i = 1; i <= count; i++) {
          if (dir[i] == ext) { found = 1; continue }
          kept = kept (i > 1 && kept != "" ? "," : "") dir[i]
        }
        if (mode == "add") {
          if (found) exit 3
          line[at] = old (count && old != flag ? "," : "") ext
        } else {
          if (!found) exit 3
          line[at] = flag kept
          if (kept == "") drop = at
        }
      }
      for (i = 1; i <= NR; i++) if (i != drop) print line[i]
    }' "$2"
}

change() { # mode, file. Status: 0 changed, 3 nothing to do, 1 left alone
  # Dotfile managers keep these as symlinks: change the file, keep the link.
  file=$(readlink -e -- "$2") && [ -f "$file" ] && private "$file" && private "${file%/*}" ||
    { warn "$2 or its folder isn't private to this account, leaving it alone"; return 1; }
  tmp=$(mktemp "${file%/*}/.web-theme.XXXXXXXXXX") && cp -p -- "$file" "$tmp" || return 1
  was=$(cat -- "$file"; echo .)
  edited "$1" "$file" > "$tmp"; r=$?
  if [ $r -eq 0 ]; then
    # Saved by someone else in the meantime: start over from their version.
    if [ "$(cat -- "$file"; echo .)" != "$was" ]; then rm -f -- "$tmp"; tmp=; change "$1" "$2"; return; fi
    mv -fT -- "$tmp" "$file" || return 1
    tmp=
    return 0
  fi
  rm -f -- "$tmp"; tmp=
  [ $r -eq 3 ] && return 3
  warn "$2 has a --load-extension line this script doesn't understand, leaving it alone"
  return 1
}

noted() { [ -e "$record" ] && grep -Fxq -e "$1" -- "$record"; }
note() { echo "$1" >> "$record" || die "could not write $record"; }
notify() { # headline, text, more options
  # Sent only once, so not before the shell can show it (it may just be starting).
  omarchy-notification-wait 30
  omarchy-notification-send "$@" || warn "$1: $2"
}

# Ours: a file with our name in it, that only we can write to.
our_host() { [ -f "$1" ] && [ ! -L "$1" ] && private "$1" && [ "$(jq -r .name -- "$1" 2>/dev/null)" = "$host" ]; }
add_host() {
  to=$hosts/$host.json script=$(readlink -e -- "${0%/*}/firefox-host.sh") && [ -x "$script" ] || { warn "firefox-host.sh is missing or can't be run"; return 1; }
  for d in "$HOME/.mozilla" "$hosts"; do
    [ -e "$d" ] || [ -L "$d" ] || { mkdir -m 700 -- "$d" && note "made $d"; }
    [ -d "$d" ] && private "$(readlink -e -- "$d")" || { warn "$d isn't a folder private to this account, leaving it alone"; return 1; }
  done
  if [ -e "$to" ] || [ -L "$to" ]; then our_host "$to" || { warn "$to isn't ours, leaving it alone"; return 1; }; fi
  want=$(jq -n --arg n "$host" --arg p "$script" --arg a "$addon" \
    '{ name: $n, description: "Hands Web Theme for Omarchy the current theme", path: $p, type: "stdio", allowed_extensions: [$a] }') || return 1
  [ ! -e "$to" ] || [ "$(cat -- "$to")" != "$want" ] || return 0
  tmp=$(mktemp "$hosts/.web-theme.XXXXXXXXXX") && printf '%s\n' "$want" > "$tmp" && mv -fT -- "$tmp" "$to" || return 1
  tmp=
}
remove_host() {
  ! our_host "$hosts/$host.json" || rm -f -- "$hosts/$host.json"
  for d in "$hosts" "$HOME/.mozilla"; do ! noted "made $d" || rmdir -- "$d" 2>/dev/null; done # only if empty
}
# Whether a profile of the browser last passed to gecko has the add-on. Prints on or missing.
gecko_state() {
  for p in "$HOME"/.mozilla/"$dir"/*/ "$conf"/mozilla/"$dir"/*/ "$HOME/.$dir"/*/ "$conf/$dir"/*/ "$conf/$dir/$dir"/*/; do
    if [ -e "${p}extensions/$addon.xpi" ]; then echo on; return; fi
  done
  if [ "$cmd" = ladybird ]; then
    for p in "${XDG_DATA_HOME:-$HOME/.local/share}"/Ladybird/Profiles/*/Extensions/InstalledExtensions.json; do
      if jq -e --arg id "$addon" 'any(.extensionsV2[]; .id == $id and (.removed | not))' "$p" >/dev/null 2>&1; then echo on; return; fi
    done
  fi
  echo missing
}

add() {
  own=${ext%/extension}
  record=$own/.browsers
  # sync-extension.sh has just checked the folders above.
  [ -f "$ext/manifest.json" ] && [ ! -L "$own" ] && private "$own" || die "the extension isn't installed at $ext"
  if [ -e "$record" ] || [ -L "$record" ]; then
    [ -f "$record" ] && [ ! -L "$record" ] && private "$record" || die "$record isn't a private file"
  fi
  restart= only=
  default=$(omarchy-cmd-default-browser 2>/dev/null)
  for n in $names; do
    about "$n"
    [ "$default" != "$desktop" ] || only=$label
    if noted "$n"; then continue; fi
    if [ ! -e "$f" ]; then
      command -v "$cmd" >/dev/null && [ ! -L "$f" ] && private "$conf" || continue
      note "$n made"
      (set -C; : > "$f") || continue
    fi
    change add "$f"; r=$?
    [ $r -ne 1 ] || continue
    note "$n"
    if [ $r -eq 0 ] && command -v "$cmd" >/dev/null; then restart="$restart${restart:+, }$label"; fi
  done
  # Firefox and the like. The add-on asks for the theme, nothing has to be restarted.
  for n in $geckos; do
    gecko "$n"
    command -v "$cmd" >/dev/null || continue
    add_host || break
    [ "$default" != "$desktop" ] || { only=$label; restart=; }
    if [ "$(gecko_state)" = on ]; then
      noted "$n loaded" || note "$n loaded"
    # Not if it was there before: then the user removed it.
    elif [ "$default" = "$desktop" ] && ! noted "$n loaded"; then
      remind "$n" "$n" "$label" "$label needs one add-on. Click to open its page."
    fi
  done
  # One card, about the browser that's used. Without a default we know, all.
  case $default in google-chrome.desktop|microsoft-edge.desktop) restart= ;; esac
  case ", $restart, " in *", ${only:-?}, "*) restart=$only ;; esac
  case $restart in *', '*) restart="${restart%, *} and ${restart##*, }" ;; esac
  [ -z "$restart" ] || notify "Web Theme is installed" "To see it, close all $restart windows, web apps too, then open the browser again."
  # Chrome: it's the default, or the default isn't one of the above.
  if [ "$default" = microsoft-edge.desktop ]; then
    ! noted edge || offer edge microsoft-edge 'Microsoft Edge' 'Edge needs one switch turned on. Click to start.'
  elif [ -z "$only" ] && command -v google-chrome-stable >/dev/null; then
    offer chrome google-chrome 'Google Chrome' 'Chrome needs a few steps by hand. Click to start.'
  fi
  # Later starts: is it still not working there?
  about edge
  if noted edge && command -v "$cmd" >/dev/null && grep -Fq -e "$ext" -- "$f" 2>/dev/null &&
    [ "$(state microsoft-edge)" = off ]; then
    remind edge microsoft-edge 'Microsoft Edge' "It's off until Developer mode is on. Click to start."
  fi
  command -v google-chrome-stable >/dev/null || return 0
  case $(state google-chrome) in
    on) noted 'google-chrome loaded' || note 'google-chrome loaded' ;;
    off) remind chrome-switch google-chrome 'Google Chrome' "It's off until Developer mode is on. Click to start." ;;
    # Not if it was there before: then the user removed it.
    missing) [ "$default" != google-chrome.desktop ] || noted 'google-chrome loaded' ||
      remind chrome google-chrome 'Google Chrome' 'Chrome needs a few steps by hand. Click to start.' ;;
  esac
}

# Whether a browser has the extension, from its profiles' settings (only read).
# Prints on (in any profile), off (Developer mode is off), missing, or nothing
# if that can't be told.
state() { # the browser's folder in ~/.config
  set -- "$conf/$1"/*/Preferences
  [ -f "$1" ] || return 0
  jq -rn --arg ext "$ext" '
    [inputs.extensions | if any(.settings[]?; .path? == $ext) then .ui.developer_mode == true else null end]
    | if any(.[]; . == true) then "on" elif any(.[]; . == false) then "off" else "missing" end' "$@" 2>/dev/null
}

offer() { # mode, name in the record, browser, text
  if noted "$2"; then return; fi
  note "$2"
  [ "$(state "$2")" = on ] || remind "$@" # not if it already works there
}
remind() { # the same. Once a day at most, and three times in all
  if noted "$2 reminded $(date +%F)" || [ "$(grep -c "^$2 reminded " -- "$record")" -ge 3 ]; then return; fi
  note "$2 reminded $(date +%F)"
  omarchy-notification-dismiss "Web Theme in $3" # the last one, if it's still there
  notify "Web Theme in $3" "$4" --sticky --exec sh "$0" "$1" "$ext" "$conf"
}

# A card shows two lines.
chrome() {
  printf %s "$ext" | wl-copy || die "could not copy $ext"
  notify "Folder copied. Now, in Chrome:" "1. chrome://extensions, Developer mode on
2. Load unpacked, Ctrl+L, paste, Enter" --sticky
  exec google-chrome-stable --new-window
}
chrome_switch() { # it's loaded, but Developer mode is off
  notify "Web Theme, now in Chrome:" "1. chrome://extensions, Developer mode on
2. Reload open tabs" --sticky
  exec google-chrome-stable --new-window
}
edge() {
  notify "Web Theme, now in Edge:" "1. edge://extensions, Developer mode on
2. Close all Edge windows, open it again" --sticky
  exec microsoft-edge-stable --new-window
}

gecko_page() { # name
  gecko "$1" || die "unknown mode: $1"
  [ "$1" != ladybird ] || notify "Web Theme, now in Ladybird:" "1. Click \"Download file\" on this page
2. about:extensions, install that file" --sticky
  exec "$cmd" "$page"
}

remove() {
  sleep "${WEB_THEME_WAIT:-5}"
  # Also if it's only turned off: removing it later runs nothing of ours.
  if [ -e "$plugin" ]; then
    omarchy-shell shell listPlugins 2>/dev/null |
      jq -e --arg id "${plugin##*/}" 'any(.[]; .id == $id and .enabled == false)' >/dev/null 2>&1 || return 0
  fi
  own=${ext%/extension}
  record=$own/.browsers
  for n in $names; do
    about "$n"
    [ -e "$f" ] || continue
    change remove "$f"
    # Made by us and nothing added since.
    if [ ! -L "$f" ] && [ ! -s "$f" ] && noted "$n made"; then rm -f -- "$f"; fi
  done
  remove_host
  # A later install starts over.
  [ -L "$own" ] || rm -f -- "$own/.browsers"
  # These stay on screen until they're clicked.
  for n in 'Web Theme in ' 'Web Theme is installed' 'Folder copied. Now, in ' 'Web Theme, now in '; do omarchy-notification-dismiss "$n"; done
}

# Read to the end before doing anything: the plugin folder, this file included,
# is deleted while "remove" waits.
main() {
  [ $# -ge 3 ] || die "expected at least 3 arguments"
  ext=$2 conf=$3 plugin=${4:-}
  case $ext in /*/omarchy-web-theme/extension) ;; *) die "unexpected extension folder: $ext" ;; esac
  case $ext in *[!A-Za-z0-9._/-]*) die "$ext has characters a flags file can't hold; load the extension by hand" ;; esac
  case $1 in
    add) add ;;
    chrome) chrome ;;
    chrome-switch) chrome_switch ;;
    edge) edge ;;
    remove) [ -n "$plugin" ] || die "no plugin folder given"; remove ;;
    *) gecko_page "$1" ;;
  esac
}
main "$@"; exit
