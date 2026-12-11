@echo off
setlocal
cd /d "%~dp0"

set "PORT=8799"
set "PYCMD="
where py >nul 2>nul
if not errorlevel 1 set "PYCMD=py -3"
if not defined PYCMD (
  where python >nul 2>nul
  if not errorlevel 1 set "PYCMD=python"
)
if not defined PYCMD (
  echo [错误] 没有找到 Python 3，请先安装 Python 3。
  pause
  exit /b 1
)

echo 正在启动本地服务器（端口 %PORT%）……
start "毫不收敛的极限 - 服务器（关闭即停止游戏）" cmd /k %PYCMD% -m http.server %PORT% --bind 127.0.0.1
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:%PORT%/"
echo.
echo 游戏地址：http://127.0.0.1:%PORT%/
echo 请保留名为「毫不收敛的极限 - 服务器」的黑色窗口，玩完关掉它即可。
echo.
pause
