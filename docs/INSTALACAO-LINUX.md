# SIPRE — Instalação no Ubuntu

Para quem vai preparar o computador Ubuntu que fica na escola. Leva cerca de 20 minutos e **não precisa de internet** na escola.

## 1. O que é preciso

| Item | Detalhe |
|---|---|
| Computador | Ubuntu Desktop **22.04 ou 24.04**, 64 bits (x86_64), cabo de rede (evite Wi-Fi) |
| Usuário do Ubuntu | Um usuário comum que fica logado na tela da escola (ex.: `portaria`). Quem instala precisa de `sudo` |
| Pacote | `SIPRE-Linux-<versão>.tar.gz` (gerado com `npm run instalador:linux`) — já traz o Node.js |
| Leitor facial | Na mesma rede, com IP fixo |
| Token de licença | Um por leitor, fornecido pelo licenciador |

> Se o pacote foi gerado com licenciador embutido (`npm run instalador:configurar`), ele contém a **chave de licenciamento**: trate como senha, apague o pacote do pendrive e da máquina depois de instalar.

## 2. Antes de instalar

1. **Ao ligar o PC** (botão), o SIPRE sobe sozinho e o painel abre no Firefox — não é preciso configurar nada na BIOS para isso. *Opcional:* se quiser que a máquina ligue sozinha quando a energia voltar, ative na BIOS *Restore on AC Power Loss* → **Power On** (ou *State After G3 = S0 State*).
2. **IP fixo:** reserve um IP para o computador no roteador (DHCP reservado) ou em Configurações → Rede → (engrenagem) → IPv4 → Manual.
3. **Atualizações:** se houver internet na preparação, rode `sudo apt update && sudo apt upgrade` e reinicie.

## 3. Instalar

Copie o `.tar.gz` para a pasta pessoal (pendrive ou rede), abra o **Terminal** (Ctrl+Alt+T) **logado com o usuário da tela** e rode:

```bash
tar -xzf SIPRE-Linux-1.0.0.tar.gz
sudo bash SIPRE-1.0.0/instalar.sh
```

O instalador pergunta:

| Pergunta | Recomendado |
|---|---|
| Usuário que fica logado na tela | Enter (o usuário atual) |
| Login automático | **S** — é o que faz o painel abrir sozinho ao ligar o PC; sem ele, alguém precisa digitar a senha do Ubuntu toda vez |
| Tirar o sudo do usuário da tela | **S**, se você já criou uma conta administradora sua (veja [BLINDAGEM](BLINDAGEM.md)). Só é oferecido se existir outra conta administradora |
| Fuso horário | Enter se estiver certo (ex.: `America/Sao_Paulo`). Horários de saída e atrasos dependem dele |
| Senha inicial do admin | Mínimo 6 caracteres; a troca é exigida no 1º acesso |
| Licenciamento e senha de backup | Só se não vierem embutidos no pacote (licenciamento = login, senha e a **chave pública** `ed25519:...`) |

Ao final, **reinicie** (`sudo reboot`) e confira que tudo sobe sozinho (seção 6).

## 4. O que o instalador faz

| Item | Detalhe |
|---|---|
| Programa | `/opt/sipre` (do root, legível **só pelo serviço**: o usuário da tela não abre a pasta) com Node.js 22 próprio em `/opt/sipre/node`. Atalhos e scripts da tela em `/usr/local/lib/sipre` |
| Dados | `/opt/sipre/data` e `/opt/sipre/config.json`, acessíveis **só** pelo usuário de sistema `sipre` |
| Serviço | `sipre.service` (systemd): sobe ao ligar, mesmo antes de alguém logar; reinicia em 3 s se cair; sem privilégios, sem acesso às pastas pessoais |
| Atalho | Um só, **SIPRE**, na Área de Trabalho e no menu de aplicativos (dá para fixar na barra lateral): abre a administração já com o painel de retirada em tela cheia |
| Painel automático | Ao entrar no usuário da tela, o SIPRE abre no Firefox (perfil próprio, com som liberado e sem "restaurar sessão") com o **painel em tela cheia** (a administração também fica em tela cheia). No painel, **Administração** volta para o admin; no admin, **Painel de retirada** reabre o painel. Espera o servidor subir |
| Tela | Sem bloqueio de tela, sem desligar o monitor, sem suspender, sem balões de notificação por cima do painel |
| Máquina | Suspensão/hibernação desativadas; relógio sincronizado (NTP); portas 3000/3443 liberadas se o `ufw` estiver ativo |
| Backup | Pasta `/srv/sipre-backup` (o serviço grava; o usuário da tela, pelo grupo `sipre-backup`, só lê para copiar ao pendrive — os arquivos são criptografados) |
| Licença e atualizações | Chave pública do fornecedor em `/etc/sipre/chave-publica`; unidade `sipre-atualizar` (root) aplica pacotes `.sipre` assinados enviados em Admin → Diagnóstico |

## 5. Primeiro acesso

1. Dois cliques em **SIPRE - Administração** → entre com `admin` e a senha da instalação → crie a senha nova.
2. **Dispositivos** → *Inserir token* (a janela mostra o **código desta instalação**: envie ao fornecedor para receber os tokens) → *Novo dispositivo* (IP, usuário e senha do leitor) → *Testar conexão* → *Salvar*.
3. **Identidade visual**, **Usuários** (um por pessoa, perfil Portaria/Secretaria), **Turmas → Alunos → Responsáveis**.
4. **Backup**: ative o automático com a pasta **`/srv/sipre-backup`** e clique em *Executar agora*. Copie periodicamente essa pasta para um pendrive/HD externo (os backups só abrem com a senha de backup).
5. No **painel** (tela cheia), entre com um usuário de perfil **Portaria**. O login fica lembrado (renovado a cada uso) e o som é liberado automaticamente.

## 6. Conferência final (depois de `sudo reboot`)

- [ ] A máquina entra sozinha no usuário da tela e o **painel abre em tela cheia**, já logado
- [ ] O atalho **SIPRE** está na Área de Trabalho e abre com dois cliques
- [ ] No painel, **Administração** abre o admin; no admin, **Painel de retirada** volta para o painel em tela cheia
- [ ] `systemctl status sipre` mostra **active (running)**
- [ ] Admin → Diagnóstico → "Início automático": **Serviço systemd "sipre": ativo**
- [ ] Admin → Dispositivos mostra o leitor **Conectado** e, ao passar o rosto, o responsável entra na fila com som
- [ ] Desligar o PC e ligar pelo botão: serviço no ar e painel aberto no Firefox, sem digitar nada
- [ ] Backup automático gravando em `/srv/sipre-backup`
- [ ] Senha de backup e licenciamento guardados fora da máquina; pacote `.tar.gz` apagado da máquina e do pendrive

## 7. Uso no dia a dia

| Situação | O que fazer |
|---|---|
| Ir do painel para a administração | Botão **Administração** no topo do painel |
| Voltar para o painel | Botão **Painel de retirada** no topo da administração (abre em tela cheia) |
| Sair / voltar à tela cheia | **Esc** ou **F11** saem; o próximo clique na tela volta à tela cheia (ou use o botão ao lado do tema, no topo do admin) |
| Fechar o SIPRE | **Alt+F4** (para abrir de novo: atalho *SIPRE*) |
| Ver se o serviço está rodando | `systemctl status sipre` |
| Ver os logs | `journalctl -u sipre -f` (últimas linhas: `journalctl -u sipre -n 100`) |
| Reiniciar o serviço | `sudo systemctl restart sipre` |
| Acessar de outro computador | `http://<ip-da-maquina>:3000/admin` |

## 8. Atualizar para uma versão nova

**Pelo navegador (recomendado):** o fornecedor gera um pacote assinado (`npm run atualizacao:gerar` → `SIPRE-Atualizacao-<versão>-<data>.sipre`). Em **Admin → Diagnóstico → Atualizar sistema**, escolha o arquivo. O sistema só aceita pacotes assinados pelo fornecedor e mais novos que o instalado, fica fora do ar por cerca de 1 minuto e, se não voltar, **restaura a versão anterior sozinho**. O resultado aparece no próprio Diagnóstico.

**Reinstalando:** rode de novo `sudo bash SIPRE-<versão>/instalar.sh` (necessário só quando o instalador mudar). O serviço é parado, o programa trocado e **`data/` e `config.json` são mantidos**.

Nos dois casos, cadastros, fotos, histórico, licenças e configurações são mantidos. Faça um backup (*Executar agora*) antes.

## 9. Desinstalar

Na pasta extraída do pacote (pendrive) ou na máquina instalada:

```bash
sudo bash SIPRE-1.0.0/desinstalar.sh        # do pacote extraído
sudo bash /opt/sipre/linux/desinstalar.sh   # ou o que está instalado
```

A desinstalação é **completa** e pede para digitar **REMOVER**. Ela apaga, sem deixar vestígios:

- programa, cadastros, fotos, histórico, configurações e licenças (`/opt/sipre`);
- os backups (`/srv/sipre-backup` e a pasta escolhida no admin);
- os serviços, a chave pública (`/etc/sipre`) e os scripts da tela (`/usr/local/lib/sipre`);
- de cada usuário: atalhos, início automático, perfil do navegador do painel e os ajustes de tela feitos pelo painel (descanso, bloqueio, notificações), que voltam ao padrão;
- o login automático (volta o arquivo de antes da instalação), o bloqueio de suspensão/hibernação e as regras do firewall do SIPRE;
- o usuário e os grupos de sistema `sipre` e `sipre-backup`.

No final ele confere e mostra **"SIPRE removido por completo desta máquina"**. Não são desfeitos o fuso horário/NTP nem o sudo retirado do usuário da tela (devolva com `sudo usermod -aG sudo <usuário>` se quiser). **Se quiser guardar os dados, copie um backup para fora da máquina antes.**

## 10. Problemas comuns

| Sintoma | Causa provável / solução |
|---|---|
| Painel não abriu após ligar | Login automático desativado (Configurações → Usuários → Login automático) ou o Firefox foi removido. Abra pelo atalho |
| Atalho abre como texto / "não confiável" | Botão direito no atalho → **Permitir iniciar** (o painel faz isso sozinho no próximo login) |
| Painel sem som | Clique em *Ativar som* uma vez; confira o volume e a saída de áudio (HDMI) do Ubuntu |
| "Sem comunicação com o leitor" | Cabo/IP do leitor; a máquina e o leitor precisam estar na mesma rede |
| Serviço parando | `journalctl -u sipre -n 100` mostra o erro (ex.: porta 3000 ocupada, `config.json` inválido) |
| Horários de atraso errados | Fuso: `timedatectl` e, se preciso, `sudo timedatectl set-timezone America/Sao_Paulo` + `sudo systemctl restart sipre` |
