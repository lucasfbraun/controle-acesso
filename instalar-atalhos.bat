@echo off
rem ============================================================
rem  Retirada Escolar - cria os atalhos:
rem   - Inicializacao do Windows: inicia o servidor ao entrar no Windows
rem   - Area de Trabalho: iniciar servidor, parar servidor, abrir painel e administracao
rem  Para desfazer: apague os atalhos "Retirada Escolar" dessas pastas.
rem ============================================================
chcp 65001 >nul
cd /d "%~dp0"

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$pasta = (Resolve-Path '.').Path;" ^
  "$sh = New-Object -ComObject WScript.Shell;" ^
  "function Criar($destino, $alvo, $desc, $estilo) { $l = $sh.CreateShortcut($destino); $l.TargetPath = $alvo; $l.WorkingDirectory = $pasta; $l.Description = $desc; $l.WindowStyle = $estilo; $l.Save() }" ^
  "$inicio = [Environment]::GetFolderPath('Startup'); $mesa = [Environment]::GetFolderPath('Desktop');" ^
  "Criar (Join-Path $inicio 'Retirada Escolar - Servidor.lnk') (Join-Path $pasta 'iniciar-servidor.bat') 'Inicia o servidor da Retirada Escolar' 7;" ^
  "Criar (Join-Path $mesa 'Retirada Escolar - Iniciar servidor.lnk') (Join-Path $pasta 'iniciar-servidor.bat') 'Inicia o servidor da Retirada Escolar' 7;" ^
  "Criar (Join-Path $mesa 'Retirada Escolar - Parar servidor.lnk') (Join-Path $pasta 'parar-servidor.bat') 'Para o servidor da Retirada Escolar' 1;" ^
  "Set-Content -Path (Join-Path $mesa 'Retirada Escolar - Painel.url') -Value \"[InternetShortcut]`r`nURL=http://localhost:3000/painel.html\";" ^
  "Set-Content -Path (Join-Path $mesa 'Retirada Escolar - Administracao.url') -Value \"[InternetShortcut]`r`nURL=http://localhost:3000/admin\";" ^
  "Write-Output ('Atalhos criados em:'); Write-Output ('  Inicializacao: ' + $inicio); Write-Output ('  Area de Trabalho: ' + $mesa)"

echo.
echo  Pronto. O servidor vai iniciar sozinho sempre que voce entrar no Windows.
echo  Para iniciar sem entrar no Windows (computador ligado sem login), use o servico:
echo    npm run servico:instalar   (PowerShell como Administrador)
echo.
echo  Esta janela fecha sozinha.
timeout /t 5 /nobreak >nul
