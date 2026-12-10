# ============================================================
#  Retirada Escolar - instalador (executado de dentro do .exe)
#  1. Pede permissao de administrador
#  2. Instala o Node.js embutido, se a maquina nao tiver (sem internet)
#  3. Copia o sistema para a pasta escolhida (padrao C:\RetiradaEscolar)
#     - em atualizacao: para o servidor e MANTEM data\ e config.json
#  4. Executa o instalar.bat (perguntas, firewall, atalhos e inicio do servidor)
# ============================================================
$ErrorActionPreference = 'Stop'
$aqui = Split-Path -Parent $MyInvocation.MyCommand.Path

# 1. Administrador (o .exe espera esta janela terminar antes de limpar os arquivos temporarios)
$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  try {
    Start-Process powershell.exe -Verb RunAs -Wait -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""
  } catch {
    Write-Host ''
    Write-Host ' A instalacao precisa de permissao de administrador.' -ForegroundColor Yellow
    Start-Sleep -Seconds 8
  }
  exit
}

$Host.UI.RawUI.WindowTitle = 'Retirada Escolar - instalacao'
function Titulo($t) { Write-Host ''; Write-Host " $t" -ForegroundColor Cyan }
function Ok($t) { Write-Host " [ok] $t" -ForegroundColor Green }
function Falha($t) { Write-Host ''; Write-Host " [ERRO] $t" -ForegroundColor Red; Write-Host ' Esta janela fecha em 60 segundos.'; Start-Sleep -Seconds 60; exit 1 }

Write-Host ''
Write-Host ' =============================================' -ForegroundColor Cyan
Write-Host '   Retirada Escolar - instalacao' -ForegroundColor Cyan
Write-Host ' =============================================' -ForegroundColor Cyan

# Pasta de destino
$destino = 'C:\RetiradaEscolar'
$resp = Read-Host " Pasta de instalacao [Enter = $destino]"
if ($resp) { $destino = $resp.Trim('"', ' ') }
$atualizacao = Test-Path (Join-Path $destino 'src\server.js')

# 2. Node.js
function NodeOk {
  try {
    $v = (& node --version 2>$null)
    if (-not $v) { return $false }
    $p = $v.TrimStart('v').Split('.') | ForEach-Object { [int]$_ }
    return ($p[0] -gt 22) -or ($p[0] -eq 22 -and $p[1] -ge 5)
  } catch { return $false }
}
function AtualizarPath {
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
}
Titulo 'Node.js'
if (NodeOk) {
  Ok ("Node.js " + (& node --version) + ' ja instalado')
} else {
  $msi = Get-ChildItem -Path $aqui -Filter 'node-*.msi' -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $msi) { Falha 'Node.js 22.5+ nao encontrado e o instalador nao traz o Node embutido. Instale em https://nodejs.org e execute de novo.' }
  Write-Host " Instalando $($msi.Name) (pode levar 1 a 2 minutos)..."
  $p = Start-Process msiexec.exe -ArgumentList "/i `"$($msi.FullName)`" /passive /norestart" -Wait -PassThru
  if ($p.ExitCode -ne 0 -and $p.ExitCode -ne 3010) { Falha "A instalacao do Node.js falhou (codigo $($p.ExitCode))." }
  AtualizarPath
  if (-not (NodeOk)) { Falha 'O Node.js foi instalado, mas nao ficou disponivel. Reinicie o computador e execute o instalador de novo.' }
  Ok ("Node.js " + (& node --version) + ' instalado')
}

# 3. Arquivos do sistema
Titulo ($(if ($atualizacao) { "Atualizando $destino (dados e config.json sao mantidos)" } else { "Copiando o sistema para $destino" }))
. (Join-Path $aqui 'funcoes-atualizacao.ps1')
if ($atualizacao) {
  $n = Stop-InstalacaoAnterior $destino
  Ok "Servidor anterior parado ($n processo(s) encerrado(s))"
}
New-Item -ItemType Directory -Force -Path $destino | Out-Null
try {
  Expand-Archive -Path (Join-Path $aqui 'app.zip') -DestinationPath $destino -Force
} catch { Falha "Nao foi possivel copiar os arquivos para $destino : $($_.Exception.Message)" }
Ok 'Arquivos copiados'
$embutido = Join-Path $aqui 'embutido.json'
if (Test-Path $embutido) { Copy-Item $embutido (Join-Path $destino 'embutido.json') -Force; Ok 'Licenciamento e backup embutidos neste instalador' }

# 4. Configuracao, firewall, atalhos e inicio do servidor
Titulo 'Configuracao'
Push-Location $destino
& cmd.exe /c "`"$(Join-Path $destino 'instalar.bat')`""
Pop-Location

# 5. Confere se o servidor no ar e mesmo a versao que acabou de ser copiada
Titulo 'Conferindo a versao em execucao'
$v = Test-VersaoEmExecucao $destino 60
if ($v.ok) {
  Ok "Servidor no ar com a versao nova ($($v.esperado.Split('|')[1]))."
  Write-Host ' Telas do painel e da administracao que estavam abertas recarregam sozinhas.'
  Start-Sleep -Seconds 8
} else {
  Write-Host ''
  Write-Host " [ATENCAO] O servidor da porta $($v.porta) NAO esta com a versao nova." -ForegroundColor Red
  Write-Host "   Esperada: $($v.esperado)   Em execucao: $(if ($v.rodando) { $v.rodando } else { 'nenhuma resposta' })" -ForegroundColor Red
  Write-Host '   Reinicie o computador e confira de novo. Se continuar, avise o suporte com esta tela.' -ForegroundColor Yellow
  Write-Host ' Esta janela fecha em 2 minutos.'
  Start-Sleep -Seconds 120
}
