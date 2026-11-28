@echo off
rem ============================================================
rem  Retirada Escolar - inicia o servidor da aplicacao
rem  Use no "Inicializar" do Windows e na Area de Trabalho.
rem  O servidor roda em segundo plano (sem janela), pelo supervisor,
rem  que o reinicia se ele cair. Nao abre uma segunda copia.
rem  Esta janela fecha sozinha.
rem ============================================================
chcp 65001 >nul
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js nao foi encontrado neste computador.
  echo  Instale a versao LTS em https://nodejs.org e tente de novo.
  echo  Esta janela fecha em 30 segundos.
  timeout /t 30 >nul
  exit /b 1
)

if exist "data\supervisor.pid" (
  for /f %%p in (data\supervisor.pid) do (
    tasklist /FI "PID eq %%p" /FI "IMAGENAME eq node.exe" 2>nul | find "%%p" >nul && (
      echo  O servidor ja esta em execucao. Abrindo a administracao...
      start "" "http://localhost:3000/admin"
      timeout /t 2 /nobreak >nul
      exit /b 0
    )
  )
)

echo  Iniciando o servidor da Retirada Escolar em segundo plano...
powershell -NoProfile -WindowStyle Hidden -Command "Start-Process -FilePath 'node' -ArgumentList 'tools\supervisor.js' -WorkingDirectory (Get-Location).Path -WindowStyle Hidden"
echo  Servidor iniciado. Logs em data\logs\servidor.log
timeout /t 3 /nobreak >nul
exit /b 0
