@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1 || goto :missing
node -e "const [major,minor]=process.versions.node.split('.').map(Number);process.exit(major>22 || major===22 && minor>=13 ? 0 : 1)" || goto :missing
if not exist "node_modules\express\package.json" (
  echo Installing dependencies for the first run...
  call npm.cmd ci --omit=dev --no-fund --no-audit
  if errorlevel 1 goto :failed
)
node start.mjs
if errorlevel 1 goto :failed
exit /b 0
:missing
echo Install Node.js 24 from https://nodejs.org/ and try again.
:failed
pause
exit /b 1
