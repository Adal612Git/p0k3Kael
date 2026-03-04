@echo off
setlocal
title Pokemon Mega Kael - Local Runner

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js no esta instalado.
  echo Instala Node.js LTS desde: https://nodejs.org/
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] npm no esta disponible en PATH.
  pause
  exit /b 1
)

echo.
echo [1/3] Instalando dependencias...
call npm install
if errorlevel 1 (
  echo [ERROR] Fallo npm install.
  pause
  exit /b 1
)

echo.
echo [2/3] Generando mapas...
call npm run gen-maps
if errorlevel 1 (
  echo [ERROR] Fallo npm run gen-maps.
  pause
  exit /b 1
)

echo.
echo [3/3] Iniciando juego en modo desarrollo...
echo Abre http://localhost:5173 en tu navegador si no se abre solo.
call npm run dev

endlocal
