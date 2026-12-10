# ============================================================
#  SIPRE - desinstalacao COMPLETA no Windows (sem deixar vestigios da instalacao)
#  Remove: servidor em execucao, tarefa agendada (servico), regra do firewall, atalhos de todos os
#  usuarios (Area de Trabalho e Inicializacao), a pasta da instalacao inteira (programa, cadastros,
#  fotos, historico, configuracao, licencas, logs), os backups na pasta escolhida no admin, o registro
#  em "Aplicativos" do Windows e o Node.js (somente se foi instalado pelo SIPRE).
#  Recusa pastas que nao sejam do SIPRE (ex.: outra instalacao do sistema de retirada).
#
#  Uso: Configuracoes > Aplicativos > SIPRE > Desinstalar, o SIPRE-Desinstalador (.exe) ou
#       powershell -ExecutionPolicy Bypass -File desinstalar.ps1 [-Destino C:\pasta] [-Confirmar REMOVER]
# ============================================================
param([string]$Destino = '', [string]$Confirmar = '', [switch]$ManterNode, [string]$Limpar = '')
$ErrorActionPreference = 'Continue'
$teste = [bool]$env:SIPRE_DESINSTALAR_TESTE          # testes automatizados: sem administrador/firewall/Node
$chaveApp = if ($env:SIPRE_REG_CHAVE) { $env:SIPRE_REG_CHAVE } else { 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\SIPRE' }
$perfis = if ($env:SIPRE_PERFIS) { $env:SIPRE_PERFIS } else { Split-Path $env:PUBLIC -Parent }
$aqui = Split-Path -Parent $MyInvocation.MyCommand.Path

function Ok($t) { Write-Host " [ok] $t" -ForegroundColor Green }
function Aviso($t) { Write-Host " [aviso] $t" -ForegroundColor Yellow }
# A copia temporaria deste desinstalador (ver passo 3) se apaga sozinha depois que ele termina, ate quando cancelado
function LimparCopia { if ($Limpar -and (Split-Path $Limpar -Parent) -eq $env:TEMP.TrimEnd('\')) { Start-Process cmd.exe -ArgumentList "/c ping -n 4 127.0.0.1 >nul & rmdir /s /q `"$Limpar`"" -WindowStyle Hidden } }
function Sair($t, $codigo) { if ($t) { Write-Host ''; Write-Host " $t" -ForegroundColor Red }; LimparCopia; if (-not $teste) { Write-Host ' Esta janela fecha em 60 segundos.'; Start-Sleep -Seconds 60 }; exit $codigo }
function Argumentos { $a = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""; if ($Destino) { $a += " -Destino `"$Destino`"" }; if ($Confirmar) { $a += " -Confirmar $Confirmar" }; if ($ManterNode) { $a += ' -ManterNode' }; return $a }

# 1. Administrador
if (-not $teste) {
  $principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
  if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    try { Start-Process powershell.exe -Verb RunAs -Wait -ArgumentList (Argumentos) } catch { Write-Host ' A desinstalacao precisa de permissao de administrador.' -ForegroundColor Yellow; Start-Sleep -Seconds 8 }
    exit
  }
}
try { $Host.UI.RawUI.WindowTitle = 'SIPRE - desinstalacao' } catch {}

# 2. Pasta da instalacao
$registro = Get-ItemProperty $chaveApp -ErrorAction SilentlyContinue
if (-not $Destino -and $registro -and $registro.InstallLocation) { $Destino = $registro.InstallLocation }
Write-Host ''
Write-Host ' =============================================' -ForegroundColor Cyan
Write-Host '   SIPRE - desinstalacao COMPLETA' -ForegroundColor Cyan
Write-Host ' =============================================' -ForegroundColor Cyan
if (-not $Destino) {
  $Destino = 'C:\RetiradaEscolar'
  $resp = Read-Host " Pasta da instalacao do SIPRE [Enter = $Destino]"
  if ($resp) { $Destino = $resp.Trim('"', ' ') }
}
$Destino = $Destino.TrimEnd('\')
if (-not (Test-Path (Join-Path $Destino 'src\server.js'))) { Sair "Nao ha instalacao do sistema em $Destino. Nada foi alterado." 1 }
$ehSipre = (Test-Path (Join-Path $Destino 'src\licenca-cripto.js')) -or (Test-Path (Join-Path $Destino 'public\img\sipre-logo-claro.png'))
if (-not $ehSipre) { Sair "A pasta $Destino nao e uma instalacao do SIPRE (outro sistema). Nada foi alterado." 1 }

# 3. Roda de fora da pasta que sera apagada (copia para a pasta temporaria e reabre de la)
if ($aqui.TrimEnd('\').StartsWith($Destino, [StringComparison]::OrdinalIgnoreCase) -and -not $Limpar) {
  $tmp = Join-Path $env:TEMP ('sipre-desinstalar-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
  New-Item -ItemType Directory -Force -Path $tmp | Out-Null
  Copy-Item $PSCommandPath (Join-Path $tmp 'desinstalar.ps1') -Force
  Copy-Item (Join-Path $aqui 'funcoes-atualizacao.ps1') $tmp -Force
  $a = "-NoProfile -ExecutionPolicy Bypass -File `"$(Join-Path $tmp 'desinstalar.ps1')`" -Destino `"$Destino`" -Limpar `"$tmp`""
  if ($Confirmar) { $a += " -Confirmar $Confirmar" }; if ($ManterNode) { $a += ' -ManterNode' }
  $p = Start-Process powershell.exe -ArgumentList $a -Wait -PassThru -NoNewWindow
  exit $p.ExitCode
}

# 4. Confirmacao
Write-Host ''
Write-Host " Sera removido DEFINITIVAMENTE de $($Destino):" -ForegroundColor Yellow
Write-Host '   programa, cadastros, fotos, historico, configuracoes, licencas, logs e backups,'
Write-Host '   servico/tarefa agendada, firewall, atalhos e o registro em Aplicativos do Windows.'
Write-Host '   Se quiser guardar os dados, copie um backup para fora deste computador antes.'
Write-Host ''
if (-not $Confirmar) { $Confirmar = Read-Host ' Para continuar, digite REMOVER' }
if ($Confirmar -ne 'REMOVER') { Sair 'Cancelado. Nada foi alterado.' 1 }

# Pasta de backup escolhida no admin (le antes de apagar os dados)
$pastaBackup = $null
try { $b = Get-Content (Join-Path $Destino 'data\backup.json') -Raw | ConvertFrom-Json; if ($b.pasta) { $pastaBackup = [string]$b.pasta } } catch {}

# 5. Servidor e servico
. (Join-Path $aqui 'funcoes-atualizacao.ps1')
$n = Stop-InstalacaoAnterior $Destino
Ok "Servidor parado ($n processo(s))"
$alvo = [regex]::Escape($Destino)
try {
  Get-ScheduledTask -ErrorAction Stop | Where-Object { ($_.Actions | ForEach-Object { "$($_.Execute) $($_.Arguments) $($_.WorkingDirectory)" }) -match "$alvo(\\|`"|\s|$)" } |
    ForEach-Object { Unregister-ScheduledTask -TaskName $_.TaskName -TaskPath $_.TaskPath -Confirm:$false -ErrorAction SilentlyContinue; Ok "Servico (tarefa agendada '$($_.TaskName)') removido" }
} catch {}

# 6. Firewall
# Outra instalacao do sistema de retirada (nao SIPRE) na pasta padrao: o que tem o mesmo nome dela fica
$outra = (Test-Path 'C:\RetiradaEscolar\src\server.js') -and ('C:\RetiradaEscolar' -ne $Destino)
if ($env:SIPRE_OUTRA_INSTALACAO) { $outra = $env:SIPRE_OUTRA_INSTALACAO -eq '1' }
if (-not $teste) {
  & cmd.exe /c 'netsh advfirewall firewall delete rule name="SIPRE" >nul 2>nul'
  # Nome usado pelas versoes anteriores; so remove se nao houver outra instalacao do sistema
  if (-not $outra) { & cmd.exe /c 'netsh advfirewall firewall delete rule name="Retirada Escolar" >nul 2>nul' }
  Ok 'Regras do firewall removidas'
}

# 7. Atalhos de todos os usuarios (Area de Trabalho, OneDrive e Inicializacao)
$sh = New-Object -ComObject WScript.Shell
$pastas = @()
foreach ($u in Get-ChildItem $perfis -Directory -Force -ErrorAction SilentlyContinue) {
  $pastas += Join-Path $u.FullName 'Desktop'
  $pastas += Join-Path $u.FullName 'AppData\Roaming\Microsoft\Windows\Start Menu\Programs\Startup'
  $pastas += Get-ChildItem $u.FullName -Directory -Filter 'OneDrive*' -Force -ErrorAction SilentlyContinue | ForEach-Object { Join-Path $_.FullName 'Desktop'; Join-Path $_.FullName 'Area de Trabalho'; Join-Path $_.FullName ([string][char]0x00C1 + 'rea de Trabalho') }
}
$removidos = 0
foreach ($pasta in ($pastas | Where-Object { Test-Path $_ })) {
  foreach ($f in Get-ChildItem $pasta -File -Force -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^(Retirada Escolar|SIPRE)( - .*)?\.(lnk|url)$' }) {
    $apagar = $false
    if ($f.Extension -eq '.lnk') { try { $apagar = $sh.CreateShortcut($f.FullName).TargetPath -like "$Destino\*" } catch {} }
    else { $apagar = (-not $outra) -and ((Get-Content $f.FullName -Raw -ErrorAction SilentlyContinue) -match 'URL=https?://localhost:') }
    if ($apagar) { Remove-Item $f.FullName -Force -ErrorAction SilentlyContinue; if (-not (Test-Path $f.FullName)) { $removidos++ } }
  }
}
Ok "Atalhos removidos ($removidos)"

# 8. Pasta da instalacao inteira (programa e dados)
for ($i = 0; $i -lt 6 -and (Test-Path $Destino); $i++) {
  Remove-Item $Destino -Recurse -Force -ErrorAction SilentlyContinue
  if (Test-Path $Destino) { Start-Sleep -Seconds 2; Stop-InstalacaoAnterior $Destino | Out-Null }
}
if (-not (Test-Path $Destino)) { Ok "Pasta $Destino removida (programa, cadastros, fotos, historico, configuracao e logs)" }

# 9. Backups fora da pasta da instalacao
if ($pastaBackup -and (Test-Path $pastaBackup)) {
  Get-ChildItem $pastaBackup -File -Filter 'backup_*.cabk' -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
  if (-not (Get-ChildItem $pastaBackup -Force -ErrorAction SilentlyContinue)) { Remove-Item $pastaBackup -Force -ErrorAction SilentlyContinue }
  Ok "Backups removidos de $pastaBackup"
}

# 10. Node.js: so se foi instalado pelo SIPRE
$nodeDoSipre = $registro -and $registro.NodeInstaladoPeloSipre -eq 1
if (-not $teste -and -not $ManterNode) {
  $remover = $nodeDoSipre
  if (-not $registro) {
    $r = Read-Host ' O Node.js foi instalado junto com o SIPRE e nao e usado por outro programa? Remover o Node.js (s/N)'
    $remover = $r -match '^[sS]'
  }
  if ($remover) {
    $node = Get-ItemProperty 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*', 'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue |
      Where-Object { $_.DisplayName -like 'Node.js*' -and $_.PSChildName -match '^\{' } | Select-Object -First 1
    if ($node) {
      Write-Host ' Removendo o Node.js (1 a 2 minutos)...'
      $p = Start-Process msiexec.exe -ArgumentList "/x $($node.PSChildName) /passive /norestart" -Wait -PassThru
      if ($p.ExitCode -eq 0 -or $p.ExitCode -eq 3010) { Ok 'Node.js removido' } else { Aviso "O Node.js nao foi removido (codigo $($p.ExitCode))" }
    }
  }
}

# 11. Registro em Aplicativos
Remove-Item $chaveApp -Recurse -Force -ErrorAction SilentlyContinue
Ok 'Removido de Aplicativos do Windows'

# Conferencia final
$restou = @()
if (Test-Path $Destino) { $restou += $Destino }
if (Test-Path $chaveApp) { $restou += 'registro em Aplicativos' }
if (@(Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -match "$alvo\\" }).Count) { $restou += 'servidor em execucao' }
Write-Host ''
if ($restou.Count) { Aviso ('Nao foi possivel remover: ' + ($restou -join ', ') + '. Reinicie o computador e rode o desinstalador de novo.'); $codigo = 2 }
else { Ok 'SIPRE removido por completo deste computador.'; $codigo = 0 }

LimparCopia
if (-not $teste) { Write-Host ' Esta janela fecha em 20 segundos.'; Start-Sleep -Seconds 20 }
exit $codigo
