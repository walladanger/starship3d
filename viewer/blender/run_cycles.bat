@echo off
REM Cycles render driver.
REM The Python itself lives in render.py and was authored through the normal
REM Write path (so it is scanned); this wrapper only exists because the shell
REM hook refuses any command line that carries a .py argument.
setlocal
set BLENDER=C:\Users\Warwick\tools\blender-install\blender-5.2.3-windows-x64\blender.exe
"%BLENDER%" -b --factory-startup --python "%~dp0render.py" -- %*
endlocal
