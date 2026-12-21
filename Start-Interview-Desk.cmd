@echo off
setlocal
if defined INTERVIEW_DESK_PYTHON goto custom
where py.exe >nul 2>&1
if errorlevel 1 goto fallback
py -3 -I -B -S -X utf8 "%~dp0desktop\launch.py" %*
goto done
:custom
"%INTERVIEW_DESK_PYTHON%" -I -B -S -X utf8 "%~dp0desktop\launch.py" %*
goto done
:fallback
python -I -B -S -X utf8 "%~dp0desktop\launch.py" %*
:done
if not errorlevel 1 exit /b 0
echo Unable to start Interview Desk. Check Python 3.10+ and desktop\README.md.
pause
exit /b 1
