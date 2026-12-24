@echo off
rem One-file installer and updater for Windows. Save this file anywhere (for example your desktop) and double-click it.
rem The first time it downloads learnos into your user folder, then runs the launcher, which installs Node.js if needed,
rem installs learnos, puts a "learnos" shortcut on your desktop and opens the app.
rem Run it again to update: it replaces the program files and keeps your courses, notes, settings and keys.
rem The maintainer sets REPO below to the GitHub address before publishing.
setlocal
rem Paths inside brackets stand in quotes, because a user name can contain a bracket.
set "REPO=https://github.com/mettanaveen/learnos"
if not defined LEARNOS_ZIP set "LEARNOS_ZIP=%REPO%/archive/refs/heads/main.zip"
set "DEST=%USERPROFILE%\learnos"

if exist "%DEST%\start-windows.bat" goto installed
if exist "%DEST%" (
  echo The folder "%DEST%" already exists but is not learnos. Nothing was changed.
  echo Rename or remove that folder yourself, then run this file again.
  pause
  exit /b 1
)
echo Downloading learnos into %DEST% ...
set "OUT=%DEST%"
call :download
if errorlevel 1 (
  echo Download failed. Check your internet connection, or download the ZIP from "%REPO%" yourself.
  pause
  exit /b 1
)
goto launch

:installed
if exist "%DEST%\.git" (
  echo This copy was made with git. To update it, run git pull in "%DEST%"
  goto launch
)
rem without Node.js the launcher explains how to get it
where node >nul 2>nul
if errorlevel 1 goto launch
if exist "%DEST%\.learnos-updating" (
  echo The last update was cut off. Doing it again ...
  goto update
)
echo learnos is already installed. Your courses, notes and keys stay when you update.
set "OK="
set /p "OK=Get the newest version now? (Y/N) "
if /i not "%OK%"=="Y" goto launch
echo Downloading the newest version ...
:update
set "OUT=%TEMP%\learnos-new"
if exist "%OUT%" rmdir /s /q "%OUT%"
call :download
if errorlevel 1 goto notupdated
rem One line on purpose: an update can replace this very file, and Windows reads a batch file line by line.
node "%OUT%\scripts\update.mjs" "%OUT%" "%DEST%" & rmdir /s /q "%OUT%" & call "%DEST%\start-windows.bat" & exit /b

:notupdated
if exist "%DEST%\.learnos-updating" (
  echo Download failed. Run this file again when you are online.
  pause
  exit /b 1
)
echo Download failed, so learnos was not updated. Starting the version you have.

:launch
call "%DEST%\start-windows.bat"
exit /b

:download
rem Not Expand-Archive: started from a PowerShell 7 window it failed in Windows PowerShell 5.1.
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; $z=Join-Path $env:TEMP 'learnos.zip'; $t=Join-Path $env:TEMP 'learnos-unzip'; Invoke-WebRequest -UseBasicParsing $env:LEARNOS_ZIP -OutFile $z; if (Test-Path $t) { Remove-Item $t -Recurse -Force }; Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::ExtractToDirectory($z, $t); $src=Get-ChildItem $t -Directory | Select-Object -First 1; Move-Item $src.FullName $env:OUT; Remove-Item $z, $t -Recurse -Force"
exit /b %errorlevel%
