@echo off
rem ============================================================
rem  Retirada Escolar - para o servidor (supervisor e servidor)
rem  Esta janela fecha sozinha.
rem ============================================================
chcp 65001 >nul
cd /d "%~dp0"

if not exist "data\supervisor.pid" (
  echo  O servidor nao esta em execucao por este atalho.
  echo  Se foi instalado como servico, use: npm run servico:parar
  timeout /t 4 /nobreak >nul
  exit /b 0
)

for /f %%p in (data\supervisor.pid) do (
  taskkill /PID %%p /T /F >nul 2>nul && echo  Servidor parado. || echo  O servidor ja estava parado.
)
del "data\supervisor.pid" >nul 2>nul
timeout /t 3 /nobreak >nul
exit /b 0
