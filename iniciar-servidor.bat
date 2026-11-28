@echo off
rem ============================================================
rem  Retirada Escolar - inicia o servidor da aplicacao
rem  Use no "Inicializar" do Windows e na Area de Trabalho.
rem  O supervisor reinicia o servidor sozinho se ele cair.
rem  Se ja estiver rodando, nao abre uma segunda copia.
rem ============================================================
chcp 65001 >nul
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js nao foi encontrado neste computador.
  echo  Instale a versao LTS em https://nodejs.org e tente de novo.
  echo.
  pause
  exit /b 1
)

if exist "data\supervisor.pid" (
  for /f %%p in (data\supervisor.pid) do (
    tasklist /FI "PID eq %%p" /FI "IMAGENAME eq node.exe" 2>nul | find "%%p" >nul && (
      echo  O servidor ja esta em execucao. Abrindo a administracao...
      start "" "http://localhost:3000/admin"
      timeout /t 3 >nul
      exit /b 0
    )
  )
)

echo  Iniciando o servidor da Retirada Escolar...
start "Retirada Escolar (servidor) - nao feche esta janela" /min node tools\supervisor.js
timeout /t 5 >nul
echo  Servidor iniciado. Logs em data\logs\servidor.log
exit /b 0
