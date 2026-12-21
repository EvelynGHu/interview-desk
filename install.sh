#!/bin/bash
# Run from any directory. The native app discovers Python from the same locations.
set -euo pipefail
root=$(cd "$(dirname "$0")" && pwd -P)
if [[ -n "${INTERVIEW_DESK_PYTHON:-}" ]]; then
    candidates=("$INTERVIEW_DESK_PYTHON")
else
    candidates=(/opt/homebrew/bin/python3 /usr/local/bin/python3
                /Library/Frameworks/Python.framework/Versions/Current/bin/python3
                "$(command -v python3 || true)" /usr/bin/python3)
fi
for python in "${candidates[@]}"; do
    if [[ "$python" = /* && -x "$python" ]] &&
        "$python" -I -B -S -c 'import fcntl, sys; sys.exit(sys.version_info < (3, 10))' 2>/dev/null; then
        export INTERVIEW_DESK_PYTHON="$python"
        exec "$python" -I -B -S "$root/tools/install.py" "$@"
    fi
done
echo "需要 Python 3.10 或更高版本。可用 INTERVIEW_DESK_PYTHON 指定 Python 可执行文件的绝对路径。" >&2
exit 1
