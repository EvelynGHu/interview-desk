#!/bin/bash
# Copy only the named program assets, never a working folder or provider credentials.
set -eu
src=$(cd "$(dirname "$0")/.." && pwd -P)
dest="$1/Resources"
mkdir -p "$dest/connect/ui" "$dest/connect/vendor/segno" "$dest/scripts"
cp "$src/connect/"{service.py,cloud.py,lan.py,lan-bridge.js} "$dest/connect/"
cp "$src/connect/vendor/segno/"{__init__.py,encoder.py,consts.py,utils.py,writers.py,LICENSE} "$dest/connect/vendor/segno/"
cp "$src/mobile/ui/"{index.html,phone.js,phone.css,roster.js,field.js,field.css,library.js,appearance.css,appearance.js,format.css,format.js} "$dest/connect/ui/"
cp "$src/mobile/ui/"{library.js,roster.js,appearance.js,appearance.css,format.js,format.css} "$dest/web/"
cp "$src/app/web/"{connect.js,connect.css,envelope.js,sticky.js,sticky.css,research.js,conversation.js,conversation.css} "$dest/web/"
cp "$src/skills/interview-desk/scripts/"{desk.py,desk_lock.py,harness.py} "$dest/scripts/"
