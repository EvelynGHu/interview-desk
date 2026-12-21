#!/bin/sh
set -eu
base=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd -P)
exec "${INTERVIEW_DESK_PYTHON:-python3}" -I -B -S -X utf8 "$base/desktop/launch.py" "$@"
