@echo off
REM Assemble the recorded animation frames into an mp4.
REM   tools\mkvideo.bat <frameDir> <fps> <out.mp4>
REM ffmpeg comes bundled with the imageio-ffmpeg pip package.
setlocal
for /f "delims=" %%i in ('python -c "import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())"') do set "FF=%%i"
"%FF%" -y -framerate %2 -i "%~1\f%%05d.png" -c:v libx264 -preset medium -crf 18 -pix_fmt yuv420p -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" "%~3"
endlocal
