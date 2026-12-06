#!/bin/sh
# Render the Graft cards to PNG with headless Chrome (needs Google Chrome and a network connection for the Archivo font).
# Usage: sh brand/render.sh
#   brand/banner.png  1280x640, shown at the top of README.md and used as the GitHub social preview (committed)
#   brand/out/*.png   every card at 2x for social posts (not committed; rebuild with this script)
set -e
cd "$(dirname "$0")"
mkdir -p out
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
shoot() { # id width height scale outfile
  rm -f "$5"
  # Chrome sometimes exits non-zero on teardown after writing the file, so check the file instead
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor="$4" \
    --virtual-time-budget=10000 --window-size="$2,$3" --screenshot="$5" "file://$PWD/cards.html?card=$1" >/dev/null 2>&1 || true
  [ -s "$5" ] || { echo "render failed: $5" >&2; exit 1; }
  echo "$5 $(sips -g pixelWidth -g pixelHeight "$5" | awk '/pixel/{printf $2" "}')"
}
for spec in banner:1280x640 stat-companies:900x260 stat-tests:900x260 stat-kits:900x260 portrait:1080x1350; do
  id=${spec%%:*}; size=${spec#*:}; w=${size%x*}; h=${size#*x}
  shoot "$id" "$w" "$h" 2 "out/$id@2x.png"
done
shoot banner 1280 640 1 banner.png
