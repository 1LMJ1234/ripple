@echo off
setlocal
pushd "%~dp0.." || exit /b 2
node tools\parallel-integration-run.cjs
set "rpi_rc=%errorlevel%"
popd
echo Ripple integration exit code %rpi_rc%
pause
exit /b %rpi_rc%