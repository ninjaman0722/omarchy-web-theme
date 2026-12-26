#!/bin/sh
# Copies the extension to where the browser loads it from, and links its
# palette to the current Omarchy theme. Run by Service.qml at shell start.
# Usage: sync-extension.sh <extension source dir> <target dir> <theme colors.toml>
#
# The browser manifest is kept as browser-manifest.json in the repository
# (the plugin marketplace allows only one manifest.json, Omarchy's own) and
# installed as manifest.json.
#
# Safety rules:
# - The target must be .../omarchy-web-theme/extension, and neither of those
#   two folders may be a symlink. Both must be private: owned by this user and
#   writable by nobody else. The folders above them must not let another
#   account swap them out either.
# - .installed is trusted only if it is private too. An installed file that
#   isn't private is replaced with a fresh copy.
# - A file is replaced or removed only if this script installed it: its
#   checksum must be in .installed (written here) or in the list of files that
#   versions before .installed existed shipped. Otherwise nothing is changed.
# - Files are written to a fresh mktemp file, then renamed into place, so a
#   browser starting at the same time never reads a half-written one.
set -u
umask 022 # what we create is writable by this user only
record=.installed
shipped_before='a38ec3c1b4af449f42d1c90c779edbb418ac74778d8d7845b9a9e222298c6c74  background.js
ef1d07cb8663671c32225589107a563b4d8365e482faebc0d7ae672500e524a7  background.js
fec70e620552296a8ce019c942fba837841c08adfbe3fb8ac9d885d800257aef  content.js
cb1838147649f7486ab927e818bca794764d29353b577549361fb8a4fb0bb5ad  content.js
bec21dbfc73a8048451dea44a2121eba0f5ebf8601500f8b2de16c4b99c9a338  content.js
d32334739f43b90d6419329f82041dc91aa339f1ef0610b945f3f9107a079a0c  manifest.json
54ca5610a51dc16f70e8bbef33305df148d09ef16929f5df48997bb1b4cf40b0  manifest.json'

die() { echo "sync-extension: $*" >&2; exit 1; }
me=$(id -u) || exit 1
# Write access granted through an ACL shows up in the group bits as well.
private() { # path: owned by us, writable by nobody else
  s=$(stat -c '%u %a' -- "$1") || return 1
  [ "${s% *}" = "$me" ] && [ $((0${s#* } & 022)) -eq 0 ]
}
safe_parents() { # path: nobody but us and root can rename what's inside
  p=$1
  while :; do
    s=$(stat -Lc '%u %a' -- "${p:-/}") || return 1
    case ${s% *} in 0|"$me") ;; *) die "${p:-/} belongs to another user" ;; esac
    # Sticky folders (/tmp) are fine: only a file's owner can rename it there.
    [ $((0${s#* } & 022)) -eq 0 ] || [ $((0${s#* } & 01000)) -ne 0 ] ||
      die "$p can be written to by other accounts; fix with: chmod go-w '$p'"
    [ -n "$p" ] || return 0
    p=${p%/*}
  done
}

[ $# -eq 3 ] || die "expected 3 arguments"
src=$(CDPATH= cd -P -- "$1" && pwd -P) || die "no extension source at $1"
dst=$2 palette=$3
case $dst in /*/omarchy-web-theme/extension) ;; *) die "unexpected target: $dst" ;; esac
[ -f "$src/browser-manifest.json" ] || die "no browser-manifest.json in $src"

# --- the folder ---
own=${dst%/extension}
mkdir -p -- "${own%/*}" || exit 1
base=$(CDPATH= cd -P -- "${own%/*}" && pwd -P) || exit 1
# As written and as resolved: they differ when a folder on the way is a symlink.
safe_parents "${own%/*}" || exit 1
safe_parents "$base" || exit 1
for d in "$own" "$dst"; do
  [ ! -L "$d" ] || die "$d is a symlink, not touching it"
  [ -d "$d" ] || mkdir -- "$d" || exit 1
  private "$d" || die "$d belongs to or can be written to by another account, so its contents can't be trusted; delete $own and restart the shell to reinstall"
done
# From here on every path is relative to the folder we are in, so swapping a
# folder for a symlink can't redirect a write.
CDPATH= cd -P -- "$dst" || exit 1
[ "$(pwd -P)" = "$base/omarchy-web-theme/extension" ] || die "$dst leads somewhere else"

# --- check everything before changing anything ---
exists() { [ -e "$1" ] || [ -L "$1" ]; }
line() { # source file, name: its line in the record
  h=$(sha256sum < "$1") && printf '%s  %s\n' "${h%% *}" "$2"
}
if exists "$record"; then
  [ -f "$record" ] && [ ! -L "$record" ] || die "$dst/$record is not a regular file"
  private "$record" || die "$dst/$record belongs to or can be written to by another account, so it can't be trusted; delete $own and restart the shell to reinstall"
  known=$(cat "./$record") || exit 1
else
  known=
fi
ours() { # name: did we install this exact file?
  [ -f "$1" ] && [ ! -L "$1" ] || return 1
  l=$(line "./$1" "$1") || return 1
  printf '%s\n%s\n' "$known" "$shipped_before" | grep -Fxq -e "$l"
}
source_of() { case $1 in manifest.json) echo "$src/browser-manifest.json" ;; *) echo "$src/$1" ;; esac; }

names=manifest.json
for f in "$src"/*.js "$src"/*.html "$src"/*.png; do
  [ -f "$f" ] || continue
  n=${f##*/}
  case $n in *[!A-Za-z0-9._-]*) die "unexpected file name: $n" ;; esac
  names="$names $n"
done
new=
for n in $names; do
  l=$(line "$(source_of "$n")" "$n") || exit 1
  new="$new$l
"
  if exists "$n" && ! ours "$n"; then
    [ -f "$n" ] && [ ! -L "$n" ] && cmp -s -- "$(source_of "$n")" "./$n" ||
      die "$dst/$n wasn't installed by this plugin (or was edited), not replacing it"
  fi
done
if exists colors.toml; then
  [ -L colors.toml ] && [ "$(readlink colors.toml)" = "$palette" ] ||
    die "$dst/colors.toml isn't this plugin's link, not replacing it"
fi

# --- install ---
tmp=
trap '[ -z "$tmp" ] || rm -f -- "$tmp"' EXIT
trap 'exit 1' HUP INT TERM
put() { # name; content on stdin
  tmp=$(mktemp ./.tmp.XXXXXXXXXX) && cat > "$tmp" && chmod 644 "$tmp" && mv -fT -- "$tmp" "./$1" && tmp=
}
if [ "$known" != "${new%?}" ]; then
  # Old and new until the copy is complete: an interrupted run can be resumed.
  printf '%s\n%s' "$known" "$new" | put "$record" || die "could not write $dst/$record"
fi
for n in $names; do
  cmp -s -- "$(source_of "$n")" "./$n" && private "./$n" && continue
  put "$n" < "$(source_of "$n")" || die "could not install $n"
done
# Files an older version installed and this one no longer ships.
for n in *.js *.html *.png; do
  case " $names " in *" $n "*) continue ;; esac
  if ours "$n"; then rm -f -- "./$n"; fi
done
[ -L colors.toml ] || ln -sT -- "$palette" colors.toml || die "could not link colors.toml"
[ "$known" = "${new%?}" ] || printf '%s' "$new" | put "$record" || die "could not write $dst/$record"
