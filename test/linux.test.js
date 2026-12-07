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
  // Blindagem: código legível só pelo serviço; usuário da tela fora do grupo do serviço; backup em grupo próprio só leitura
  assert.match(inst, /chown -R root:"\$CONTA" "\$DESTINO"/); assert.match(inst, /-type d -exec chmod 750/); assert.match(inst, /-type f -exec chmod 640/);
  assert.match(inst, /gpasswd -d "\$USUARIO_TELA" "\$CONTA"/); assert.match(inst, /chmod 2750 "\$BACKUP"/);
  assert.ok(!/usermod -aG "\$CONTA" "\$USUARIO_TELA"/.test(inst), 'usuário da tela nunca entra no grupo do serviço');
  assert.match(inst, /\/usr\/local\/lib\/sipre/, 'atalhos fora do /opt/sipre');
  assert.match(inst, /gpasswd -d "\$USUARIO_TELA" sudo/); assert.match(inst, /não existe outra conta administradora/, 'nunca tira o último administrador');
  // Atualizações: aplicador root com a chave pública em /etc (fora do alcance do serviço)
  assert.match(inst, /\/etc\/sipre\/chave-publica/); assert.match(inst, /PathExists=\$DESTINO\/data\/atualizacao\/pendente\.sipre/);
  assert.match(inst, /aplicar-atualizacao\.js/);
  // Atualização mantém dados: só as pastas de programa são apagadas
  assert.match(inst, /for d in src public tools docs linux node \.nova \.anterior; do rm -rf/);
  assert.ok(!/rm -rf[^\n]*\/data/.test(inst), 'nunca apaga data/');
  // Tela: um atalho só ("SIPRE": admin com o painel dentro), autostart e login automático opcional
  assert.ok(inst.includes('atalho x "SIPRE" "$TELA/abrir-painel.sh"')); assert.ok(!inst.includes('atalho x "SIPRE - Administração"'), 'sem o 2º atalho');
  assert.ok(inst.includes('rm -f "$MESA/sipre-admin.desktop"'), 'remove o atalho antigo');
  assert.match(inst, /\.config\/autostart/); assert.match(inst, /AutomaticLoginEnable=true/);
  assert.match(inst, /systemctl mask sleep\.target/);
  // Todas as perguntas antes de alterar a máquina
  assert.ok(inst.indexOf('perguntar "Ativar login') < inst.indexOf('useradd'), 'perguntas antes das alterações');

  const painel = ler('instalador/linux/abrir-painel.sh');
  assert.ok(painel.includes('admin?painel=1&cheia=1'), 'abre a administração já no painel, em tela cheia');
  assert.ok(!/--kiosk/.test(painel), 'janela normal (o admin precisa imprimir/baixar); o painel entra em tela cheia sozinho');
  assert.match(painel, /allow-trusted-requests-only", false/, 'tela cheia sem clique');
  assert.match(painel, /--new-instance --profile/, 'perfil próprio do SIPRE');
  assert.ok(painel.includes('rm -f "$MESA/sipre-admin.desktop"'), 'migra instalações com dois atalhos');
  assert.match(ler('instalador/linux/abrir-admin.sh'), /abrir-painel\.sh/, 'atalho antigo abre a mesma janela');
  assert.match(painel, /snap\/firefox\/common/, 'perfil acessível ao Firefox Snap');
  assert.match(painel, /media\.autoplay\.default", 0/, 'som liberado');
  assert.match(painel, /resume_from_crash", false/, 'sem "restaurar sessão" após queda de energia');
  assert.match(painel, /idle-delay 0/, 'tela não apaga');
  assert.ok(!/\/opt\/sipre/.test(painel), 'o painel não depende de ler /opt/sipre');
  assert.match(painel, /flock -n 9/, 'uma abertura por vez (autostart + clique não abrem dois Firefox)');
  assert.match(painel, /rm -f "\$PERFIL\/lock" "\$PERFIL\/\.parentlock"/, 'trava antiga do perfil removida');

  // Scripts com LF: o .gitattributes e o gerador garantem (CRLF quebra o bash)
  assert.match(ler('.gitattributes'), /\*\.sh text eol=lf/);
  assert.match(ler('tools/gerar-instalador-linux.js'), /replace\(\/\\r\\n\/g, '\\n'\)/);
  assert.match(ler('src/diagnostico.js'), /'is-active', 'sipre'/, 'diagnóstico reconhece o serviço systemd');
});
