#!/bin/zsh
# Copies new park photos into the family album on this Mac. Add --count to only count them.
set -euo pipefail
here=${0:A:h}; root=${here:h:h}
app="$here/build/Park Journal Photos.app"; tool="$app/Contents/MacOS/photo-helper"
outlines="$root/data/build/boundaries.json"
family=${FAMILY_FILE:-$root/data/family/home.sqlite}
[[ $(uname) == Darwin ]] || { print "This needs a Mac with the Photos app."; exit 1; }
[[ -f $outlines ]] || { print "Run npm run build first. It makes the park outlines."; exit 1; }
# Built only when it changed, because macOS asks for permission again after every build.
if [[ ! -x $tool || $here/main.swift -nt $tool || $here/Info.plist -nt $tool ]]; then
  mkdir -p "${tool:h}"
  swiftc -O -swift-version 5 "$here/main.swift" -o "$tool"
  cp "$here/Info.plist" "$app/Contents/Info.plist"
  codesign --force --sign - "$app" 2>/dev/null
fi
[[ ${1:-} == --build ]] && exit 0
# Opened as its own app, so the permission belongs to it and not to the whole terminal.
said=$(mktemp); trap 'kill $watch 2>/dev/null || true; rm -f "$said"' EXIT
tail -f "$said" & watch=$!
open -W --stdout "$said" --stderr "$said" "$app" --args --outlines "$outlines" --album "${family:A:h}/album" "$@"
sleep 1
