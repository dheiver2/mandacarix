@echo off
setlocal
pushd "%~dp0"
py -3 -c "import sys; sys.exit(sys.version_info < (3,10))" >nul 2>&1
if not errorlevel 1 (
    py -3 iniciar.py %*
    goto done
)
python -c "import sys; sys.exit(sys.version_info < (3,10))" >nul 2>&1
if not errorlevel 1 (
    python iniciar.py %*
    goto done
)
start "" "Abrir.html"
:done
popd
endlocal
