@echo off
cd /d "%~dp0"
echo === ReviewMe: instalando dependencias ===
call npm install
if errorlevel 1 (
  echo.
  echo No se pudo instalar. Revisa que tengas Node.js 22.13 o mas nuevo: node -v
  pause
  exit /b 1
)
if not exist .env copy .env.example .env
echo.
echo === Abriendo ReviewMe en http://localhost:3000 ===
echo Deja esta ventana abierta mientras lo usas. Para apagarlo: Ctrl+C
echo.
call npm start
pause
