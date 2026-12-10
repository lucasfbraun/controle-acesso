# ============================================================
#  Funcoes usadas pelo instalar-retirada.ps1 ao ATUALIZAR uma instalacao existente.
#  Ficam separadas para poderem ser testadas sem rodar o instalador inteiro.
# ============================================================

# Para TODO servidor desta pasta, nao so o do data\supervisor.pid: um Node antigo que siga rodando
# (iniciado por outro atalho, como servico, ou com o supervisor.pid desatualizado) continuaria
# servindo a versao anterior mesmo com os arquivos novos copiados.
function Stop-InstalacaoAnterior([string]$Destino) {
  $Destino = $Destino.TrimEnd('\')
  $parados = 0
  $pidArq = Join-Path $Destino 'data\supervisor.pid'
  if (Test-Path $pidArq) {
    $p = ((Get-Content $pidArq -Raw) -replace '\D', '')
    if ($p) { & cmd.exe /c "taskkill /PID $p /T /F >nul 2>nul"; if ($LASTEXITCODE -eq 0) { $parados++ } }
    Remove-Item $pidArq -Force -ErrorAction SilentlyContinue
  }
  $alvo = [regex]::Escape($Destino)
  # Servico do Windows (tarefa agendada) desta pasta: para, senao o Agendador religa a versao antiga
  try {
    Get-ScheduledTask -ErrorAction Stop | Where-Object {
      ($_.Actions | ForEach-Object { "$($_.Execute) $($_.Arguments) $($_.WorkingDirectory)" }) -match "$alvo(\\|`"|\s|$)"
    } | ForEach-Object { Stop-ScheduledTask -TaskName $_.TaskName -TaskPath $_.TaskPath -ErrorAction SilentlyContinue }
  } catch {}
  for ($volta = 0; $volta -lt 5; $volta++) {
    $procs = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue)
    $daqui = @($procs | Where-Object { $_.CommandLine -match "$alvo\\(src|tools)\\" })
    if (-not $daqui.Count) { break }
    $pais = @($daqui | ForEach-Object { $pp = $_.ParentProcessId; $procs | Where-Object { $_.ProcessId -eq $pp -and $_.CommandLine -match 'supervisor\.js' } })
    foreach ($p in ($pais + $daqui)) { if ($p) { & cmd.exe /c "taskkill /PID $($p.ProcessId) /T /F >nul 2>nul"; $parados++ } }
    Start-Sleep -Seconds 2
  }
  return $parados
}

# Confere se o servidor que responde na porta da instalacao e a versao recem-copiada (arquivo BUILD).
# Retorna @{ ok; esperado; rodando; porta }.
function Test-VersaoEmExecucao([string]$Destino, [int]$Segundos = 60) {
  $porta = 3000
  try { $c = Get-Content (Join-Path $Destino 'config.json') -Raw | ConvertFrom-Json; if ($c.servidor.porta) { $porta = [int]$c.servidor.porta } } catch {}
  if ($env:PORTA) { $porta = [int]$env:PORTA }
  $esperado = $null
  try { $b = Get-Content (Join-Path $Destino 'BUILD') -Raw | ConvertFrom-Json; $esperado = "$($b.versao)|$($b.build)" } catch {}
  $rodando = $null
  $fim = (Get-Date).AddSeconds($Segundos)
  while ((Get-Date) -lt $fim) {
    try {
      $r = Invoke-WebRequest "http://127.0.0.1:$porta/api/identidade" -UseBasicParsing -TimeoutSec 3
      $rodando = $r.Headers['X-Build']
      if ($esperado -and $rodando -eq $esperado) { break }
    } catch {}
    Start-Sleep -Seconds 2
  }
  return @{ ok = [bool]($esperado -and $rodando -eq $esperado); esperado = $esperado; rodando = $rodando; porta = $porta }
}
