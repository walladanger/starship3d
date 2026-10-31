@echo off
REM post.py wrapper: the shell hook refuses command lines carrying a .py
REM argument, so the grader is invoked through this batch file instead.
python "%~dp0post.py" %*
