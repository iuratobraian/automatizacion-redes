@echo off
setlocal
cd /d "%~dp0"
title Karen Studio - Servidor Local

echo ====================================================
echo   Karen Studio - Servidor Local (Notebook / PC)
echo ====================================================

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] No se encontro Node.js instalado.
  echo Descargalo desde https://nodejs.org/ ^(version LTS^) y volve a abrir este archivo.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Instalando dependencias por primera vez ^(npm install^)...
  call npm install
  if errorlevel 1 (
    echo [ERROR] Fallo npm install.
    pause
    exit /b 1
  )
)

if not exist ".env.local" (
  if exist "environment.example" (
    copy "environment.example" ".env.local" >nul
    echo.
    echo [AVISO] Se creo .env.local desde environment.example.
    echo Edita .env.local y completa ADMIN_PASSWORD, ADMIN_SESSION_SECRET y PIXABAY_API_KEY
    echo ^(los mismos valores que en tu PC principal / Vercel^).
    echo.
  )
)

echo Iniciando servidor en http://localhost:5680 ...
echo   - Centro de Mando: http://localhost:5680/admin
echo   - Fabrica de Reels: http://localhost:5680/fabrica-de-reels/
echo.
node agency-bridge-server.mjs
echo.
pause
