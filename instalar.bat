@echo off
rem ============================================================
rem  Retirada Escolar - instalacao em uma maquina nova
rem  1. Confere o Node.js (22.5 ou superior)
rem  2. Cria o config.json e configura licenciamento e backup (perguntas)
rem  3. Libera o firewall (se executado como Administrador)
rem  4. Cria os atalhos (Inicializacao + Area de Trabalho)
rem  5. Inicia o servidor e abre a administracao
rem  Pode ser executado de novo: o que ja existe e mantido.
rem ============================================================
chcp 65001 >nul
cd /d "%~dp0"
echo.
echo  ===== Retirada Escolar - instalacao =====
echo.

where node >nul 2>nul
if errorlevel 1 goto sem_node
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=5)?0:1)"
if errorlevel 1 goto node_antigo
for /f %%v in ('node --version') do echo  [ok] Node.js %%v

rem ---- config.json, licenciamento e backup (perguntas feitas pelo Node)
node tools\instalar.js
if errorlevel 1 goto falhou

rem ---- Firewall (somente como Administrador)
net session >nul 2>&1
if errorlevel 1 goto sem_admin
netsh advfirewall firewall delete rule name="Retirada Escolar" >nul 2>&1
netsh advfirewall firewall add rule name="Retirada Escolar" dir=in action=allow protocol=TCP localport=3000,3443 profile=any >nul
echo  [ok] Firewall liberado nas portas 3000 e 3443.
goto atalhos
:sem_admin
echo.
echo  [aviso] Sem permissao de Administrador: o firewall nao foi configurado.
echo          Para o painel abrir em outras maquinas, execute este arquivo como Administrador
echo          (botao direito ^> Executar como administrador).

:atalhos
echo.
call "%~dp0instalar-atalhos.bat"
call "%~dp0iniciar-servidor.bat"
start "" "http://localhost:3000/admin"
echo.
echo  ===== Instalacao concluida =====
echo  Administracao: http://localhost:3000/admin  (usuario: admin)
echo  Painel na TV:  http://IP-DESTE-COMPUTADOR:3000/painel.html
echo  Guia completo: docs\INSTALACAO.md
echo.
echo  Esta janela fecha sozinha em 15 segundos.
timeout /t 15 >nul
exit /b 0

:sem_node
echo  [ERRO] Node.js nao encontrado. Instale a versao LTS em https://nodejs.org e execute este arquivo de novo.
echo  Esta janela fecha em 30 segundos.
timeout /t 30 >nul
exit /b 1
:node_antigo
echo  [ERRO] Node.js muito antigo. E necessaria a versao 22.5 ou superior.
node --version
echo  Esta janela fecha em 30 segundos.
timeout /t 30 >nul
exit /b 1
:falhou
echo  [ERRO] A configuracao nao foi concluida.
echo  Esta janela fecha em 30 segundos.
timeout /t 30 >nul
exit /b 1
