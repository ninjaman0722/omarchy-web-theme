#!/bin/sh
# Makes the package to upload to addons.mozilla.org. Usage: firefox-pack.sh <out.zip>
set -eu
out=$(realpath -m -- "$1") dir=$(mktemp -d)
trap 'rm -rf -- "$dir"' EXIT
cd -- "$(dirname -- "$0")/extension"
cp -- *.js *.html *.png "$dir"
# What differs from the Chromium version: how its worker starts, and where the
# theme comes from. 153 is the first Firefox that lets add-ons add style sheets.
jq '.background = { scripts: ["\(.content_scripts[0].js[0])", .background.service_worker] }
  | .permissions = .permissions - ["scripting"] + ["nativeMessaging"] | del(.host_permissions)
  | .action.default_area = "navbar"
  | .browser_specific_settings.gecko = { id: "web-theme@ninjaman0722", strict_min_version: "153.0",
      data_collection_permissions: { required: ["none"] } }' browser-manifest.json > "$dir/manifest.json"
rm -f -- "$out"
cd -- "$dir" && zip -qr "$out" .
