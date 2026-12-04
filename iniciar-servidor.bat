@echo off
rem Enciende el servidor local de Pedal Libre: http://localhost:3000
cd /d "%~dp0server"

where node >nul 2>nul
if errorlevel 1 (
  echo No se encontro Node.js. Instalalo con:  winget install OpenJS.NodeJS.LTS
  pause
  exit /b 1
)

if not exist node_modules (
  echo Instalando dependencias por primera vez...
  call npm install || (pause & exit /b 1)
)

rem Abre el navegador cuando el servidor ya este escuchando
start "" /b cmd /c "timeout /t 3 >nul & start http://localhost:3000"
call npm start
pause
