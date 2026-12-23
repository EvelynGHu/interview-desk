#!/bin/bash
set -eu
umask 077
cd -P "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
for python in "$(command -v python3 || true)" /Library/Frameworks/Python.framework/Versions/Current/bin/python3 /usr/bin/python3; do
  if [[ -x "$python" ]] && "$python" -I -B -S -c 'import sys; sys.exit(sys.version_info<(3,10))'; then
    exec "$python" -I -B -S install.py schedule
  fi
done
echo '需要 Python 3.10 或以上版本。请从 python.org 安装后重试。' >&2
exit 1
