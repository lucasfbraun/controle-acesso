// Pacote de instalação para Ubuntu (instalador/linux): conferências estáticas dos scripts.
// A instalação completa foi validada num Ubuntu 22.04 com systemd (WSL) — ver CRONOGRAMA, rodada 31.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const ler = (p) => readFileSync(join(RAIZ, p), 'utf8');

test('[F55] instalador Linux: serviço systemd, atalhos, painel automático e permissões', () => {
  const inst = ler('instalador/linux/instalar.sh');
  // Serviço: sobe com a máquina, reinicia se cair, sem root e protegido
  for (const s of ['WantedBy=multi-user.target', 'Restart=always', 'User=$CONTA', 'NoNewPrivileges=true', 'ProtectSystem=full', 'ProtectHome=true', 'systemctl enable']) {
    assert.ok(inst.includes(s), `unit/instalação deve conter ${s}`);
  }
  assert.match(inst, /UMask=0027/, 'backups legíveis pelo grupo (cópia para pendrive), dados protegidos pela pasta 700');
  assert.match(inst, /chmod 700 "\$DESTINO\/data"; chmod 600 "\$DESTINO\/config\.json"/, 'dados e config só do serviço');
  // Atualização mantém dados: só as pastas de programa são apagadas
  assert.match(inst, /for d in src public tools docs linux node; do rm -rf/);
  assert.ok(!/rm -rf[^\n]*\/data/.test(inst), 'nunca apaga data/');
  // Tela: dois atalhos, autostart do painel e login automático opcional
  assert.match(inst, /SIPRE - Administração/); assert.match(inst, /SIPRE - Painel de Retirada/);
  assert.match(inst, /\.config\/autostart/); assert.match(inst, /AutomaticLoginEnable=true/);
  assert.match(inst, /systemctl mask sleep\.target/);
  // Todas as perguntas antes de alterar a máquina
  assert.ok(inst.indexOf('perguntar "Ativar login') < inst.indexOf('useradd'), 'perguntas antes das alterações');

  const painel = ler('instalador/linux/abrir-painel.sh');
  assert.match(painel, /--kiosk/); assert.match(painel, /--new-instance --profile/, 'perfil separado do navegador do admin');
  assert.match(painel, /snap\/firefox\/common/, 'perfil acessível ao Firefox Snap');
  assert.match(painel, /media\.autoplay\.default", 0/, 'som liberado');
  assert.match(painel, /resume_from_crash", false/, 'sem "restaurar sessão" após queda de energia');
  assert.match(painel, /idle-delay 0/, 'tela não apaga');

  // Scripts com LF: o .gitattributes e o gerador garantem (CRLF quebra o bash)
  assert.match(ler('.gitattributes'), /\*\.sh text eol=lf/);
  assert.match(ler('tools/gerar-instalador-linux.js'), /replace\(\/\\r\\n\/g, '\\n'\)/);
  assert.match(ler('src/diagnostico.js'), /'is-active', 'sipre'/, 'diagnóstico reconhece o serviço systemd');
});
