// Instala/remove/consulta o serviço do Windows (tarefa agendada que inicia com o computador).
//
//   npm run servico:instalar   (abrir o terminal como Administrador)
//   npm run servico:status
//   npm run servico:parar | servico:iniciar
//   npm run servico:remover    (como Administrador)
//
// A tarefa roda como SYSTEM ao ligar o computador, mesmo sem ninguém logado, e executa o
// supervisor (tools/supervisor.js), que reinicia o servidor se ele cair. O Agendador também
// reinicia o supervisor a cada 1 minuto em caso de falha. Logs em data/logs/servidor.log.
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { platform } from 'node:os';

if (platform() !== 'win32') { console.error('Disponível apenas no Windows.'); process.exit(1); }
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const TAREFA = 'RetiradaEscolar';
const acao = process.argv[2];
const esc = (s) => s.replace(/'/g, "''");

const scripts = {
  instalar: `
$ErrorActionPreference = 'Stop'
$acao = New-ScheduledTaskAction -Execute '${esc(process.execPath)}' -Argument '"${esc(join(RAIZ, 'tools', 'supervisor.js'))}"' -WorkingDirectory '${esc(RAIZ)}'
$gatilho = New-ScheduledTaskTrigger -AtStartup
$conta = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$ajustes = New-ScheduledTaskSettingsSet -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName '${TAREFA}' -Description 'Painel de Retirada Escolar (servidor local)' -Action $acao -Trigger $gatilho -Principal $conta -Settings $ajustes -Force | Out-Null
Start-ScheduledTask -TaskName '${TAREFA}'
Write-Output 'Serviço instalado e iniciado. Ele vai iniciar sozinho sempre que o computador ligar.'`,
  remover: `
$ErrorActionPreference = 'Stop'
Stop-ScheduledTask -TaskName '${TAREFA}' -ErrorAction SilentlyContinue
Unregister-ScheduledTask -TaskName '${TAREFA}' -Confirm:$false
Write-Output 'Serviço removido.'`,
  iniciar: `Start-ScheduledTask -TaskName '${TAREFA}'; Write-Output 'Serviço iniciado.'`,
  parar: `Stop-ScheduledTask -TaskName '${TAREFA}'; Write-Output 'Serviço parado.'`,
  status: `
$t = Get-ScheduledTask -TaskName '${TAREFA}' -ErrorAction SilentlyContinue
if (-not $t) { Write-Output 'Serviço não instalado (use: npm run servico:instalar, como Administrador).'; exit 0 }
$i = Get-ScheduledTaskInfo -TaskName '${TAREFA}'
Write-Output ("Serviço: " + $t.State + " | última execução: " + $i.LastRunTime + " | resultado: " + $i.LastTaskResult)`,
};

if (!scripts[acao]) { console.error('Uso: node tools/servico.js instalar|remover|iniciar|parar|status'); process.exit(1); }
try {
  const saida = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '[Console]::OutputEncoding = [Text.Encoding]::UTF8; ' + scripts[acao]], { encoding: 'utf8' });
  console.log(saida.trim());
} catch (e) {
  const msg = (e.stderr || e.message || '').toString();
  if (/Acesso negado|Access is denied|0x80070005/i.test(msg)) console.error('Acesso negado: abra o terminal como Administrador e tente de novo.');
  else console.error(msg.trim());
  process.exit(1);
}
