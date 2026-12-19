#!/bin/sh
cd "$(dirname "$0")" || exit 1
if command -v python3 >/dev/null 2>&1 && python3 -c 'import sys; sys.exit(sys.version_info < (3,10))' 2>/dev/null; then
    exec python3 iniciar.py "$@"
fi
exec xdg-open "$PWD/Abrir.html"
