# SIPRE — Blindagem, licenças e atualizações

Para o **fornecedor** (você). Explica como o sistema se protege na máquina do cliente, como emitir licenças e como mandar melhorias.

> Nenhuma proteção é absoluta contra quem tem acesso físico e senha de administrador. A estratégia é em camadas:
> **(1)** o sistema não funciona sem você (licença com chave pública), **(2)** a escola não é administradora da máquina,
> **(3)** o disco não é legível fora dela e **(4)** contrato e registro protegem juridicamente.

## 1. As chaves (o que nunca pode vazar)

| Chave | Onde fica | Para quê |
|---|---|---|
| **Privada** `licenca.chavePrivada` | Só no `config.json` da **sua** máquina | Assina tokens de licença e pacotes de atualização |
| **Pública** `licenca.chavePublica` | Instaladores, `config.json` da escola e `/etc/sipre/chave-publica` | Confere tokens e atualizações — **não gera nada** |

- Criada uma vez com `npm run licenca:configurar -- --chaves` (já feito na sua máquina em 05/12/2026).
- **Faça cópia segura do seu `config.json`** (cofre de senhas, pendrive criptografado). Sem a chave privada você não emite tokens nem atualizações para as escolas já instaladas; com ela vazada, qualquer um emite.
- Os instaladores (`npm run instalador:linux` / `instalador:gerar`) levam **só a chave pública**, o login/hash do licenciador e as chaves de backup — nunca a privada nem o segredo antigo.

## 2. Licenças

Formato **CA2** (Ed25519). Cada token pode ser amarrado a:

- **Código da instalação** — derivado do identificador da máquina (`/etc/machine-id`). A escola vê em *Admin → Dispositivos → Inserir token*. Copiar o banco, a pasta ou o disco para outro computador invalida as licenças amarradas.
- **Série do leitor** — o token só libera aquele aparelho (a série aparece em *Dispositivos* depois que o leitor conecta, ou no próprio leitor).

### Emitir

Na sua máquina, sem servidor:

```bash
npm run licenca:token -- --vencimento 2027-12-31 --cliente "Colégio X" --instalacao 1A2B-3C4D-5E6F-7A8B --serie OBZ0009400521
```

Ou pela tela `/licenciador` de uma instalação **sua** (com a chave privada): campos *Código da instalação* e *Série do leitor*.
A instalação da escola **não gera tokens** — o `/licenciador` lá mostra o código da instalação e serve para revogar, ver licenças, redefinir banco etc.

### Fluxo com o cliente

1. A escola abre *Inserir token* e te manda o **código da instalação** (e, se quiser amarrar, a série do leitor).
2. Você gera o token amarrado e envia.
3. A escola cola o token. Se for de outra máquina: *"Este token foi emitido para outra instalação"*.

> Troca de computador da escola: os tokens amarrados à máquina antiga deixam de valer depois de restaurar o backup na nova — emita novos para o código novo (e revogue os antigos, se quiser).
> Tokens antigos **CA1** (HMAC) só são aceitos em instalações que ainda tenham `licenca.segredo`; instalações novas não recebem o segredo.

## 3. Atualizações (mandar melhorias)

### Fluxo de uma melhoria (passo a passo)

| # | Onde | O que fazer |
|---|---|---|
| 1 | Seu PC | Alterar o código na branch **`sipre`**, rodar `npm test`, commitar e enviar (`git push origin sipre`) |
| 2 | Seu PC | `npm run atualizacao:gerar` → `dist/SIPRE-Atualizacao-<versão>-<data>.sipre` (assinado com a sua chave: só funciona gerado no seu PC) |
| 3 | Transporte | Pendrive, ou acesso remoto (seção 5) para enviar do seu navegador |
| 4 | Escola | **Admin → Diagnóstico → Atualizar sistema** → escolher o `.sipre` → aguardar ~1 min até **"Aplicada"** |
| 5 | Escola | Conferir o painel; se aparecer **"Revertida"**, a versão anterior já voltou sozinha — veja `journalctl -u sipre-atualizar` |

- Atualize **fora do horário de saída**: o painel fica ~1 minuto fora do ar (volta sozinho).
- Cadastros, fotos, histórico, licenças e configurações nunca são tocados. Faça um backup (*Executar agora*) antes, por garantia.
- Cada pacote precisa ser **mais novo** que o instalado (a data de geração conta); reenviar o mesmo pacote é recusado.
- **Reinstalar com o `.tar.gz`** só quando mudar o próprio ambiente (versão do Node.js, forma de instalar o serviço) e não der para resolver com o `pos-atualizacao.sh` abaixo. O `instalar.sh` também mantém os dados.

### Como funciona

```bash
npm run atualizacao:gerar      # → dist/SIPRE-Atualizacao-<versão>-<data>.sipre (assinado com a chave privada)
```

Na escola: **Admin → Diagnóstico → Atualizar sistema** → escolher o `.sipre`. O que acontece:

1. O servidor confere a assinatura (pacote de outra chave, alterado ou **mais velho/igual** ao instalado é recusado).
2. A unidade `sipre-atualizar` (root) confere de novo com `/etc/sipre/chave-publica`, guarda a versão atual, troca o programa e reinicia.
3. Se o servidor não responder em ~90 s, **restaura a versão anterior sozinha**. O resultado aparece no Diagnóstico.
4. `data/` (cadastros, fotos, histórico) e `config.json` nunca são tocados.

Mudanças que exigem root (unidade systemd nova, pacote do sistema): crie `instalador/linux/pos-atualizacao.sh` — vai no pacote e roda como root depois da troca. Apague-o depois de distribuir a versão que precisava dele.

Por acesso remoto (seção 5) você pode mandar o `.sipre` e aplicar pelo navegador da escola, sem ir até lá. Logs: `journalctl -u sipre-atualizar`.

## 4. A máquina da escola

### O instalador já faz

- Programa em `/opt/sipre` legível **só pelo serviço** (`root:sipre`, 750/640): o usuário da tela não lista nem lê o código, os dados ou o `config.json`.
- Atalhos e scripts da tela em `/usr/local/lib/sipre` (o único pedaço que a tela precisa ler).
- Backups em `/srv/sipre-backup`, grupo `sipre-backup` **só leitura** (para copiar ao pendrive; são criptografados).
- Pergunta se deve **tirar o sudo do usuário da tela** — só deixa se existir outra conta administradora.

### Você faz (uma vez, antes de entregar)

1. **Conta administradora sua:** `sudo adduser suporte && sudo usermod -aG sudo suporte` (senha forte, não entregue). Rode o instalador de novo e responda **S** para tirar o sudo do usuário da escola.
2. **BIOS/UEFI** (tecla `Del` ou `F2` ao ligar; menus de BIOS AMI "Aptio", comuns em mini PCs):
   - **Senha de administrador/supervisor** da BIOS (Security → Administrator Password).
   - *(Opcional)* **Ligar sozinho quando a energia volta:** Chipset → PCH-IO Configuration → **State After G3 = S0 State** (ou *Restore on AC Power Loss = Power On*). Não é necessário para o painel abrir ao ligar pelo botão.
   - **Boot:** só o disco interno; desative boot por USB/rede (Boot → Boot Option Priorities, *USB Boot* = Disabled) e o menu de boot (F7/F11) se houver opção.
   - **Secure Boot** ligado (o Ubuntu é assinado).
3. **GRUB com senha** (impede entrar em "modo de recuperação" como root pelo menu de inicialização):
   ```bash
   grub-mkpasswd-pbkdf2                       # digite a senha; copie o hash "grub.pbkdf2.sha512..."
   sudo tee -a /etc/grub.d/40_custom <<'EOF'
   set superusers="suporte"
   password_pbkdf2 suporte grub.pbkdf2.sha512.COLE_O_HASH_AQUI
   EOF
   sudo sed -i 's/^CLASS="--class gnu-linux --class gnu --class os"/CLASS="--class gnu-linux --class gnu --class os --unrestricted"/' /etc/grub.d/10_linux
   sudo update-grub
   ```
   O `--unrestricted` deixa a máquina **ligar sozinha** normalmente; a senha só é pedida para editar o boot ou escolher recuperação. Teste com `sudo reboot` antes de entregar.
4. **Disco criptografado (opcional, recomendado):** só na **instalação do Ubuntu** (não dá para ligar depois sem reinstalar). No Ubuntu 24.04: *Recursos avançados → Usar LVM e criptografia* (pede senha a cada boot) ou *criptografia baseada em hardware/TPM* (liga sozinho, exige chip TPM 2.0 e Secure Boot). Confira se há TPM: `ls /dev/tpm*`. Sem TPM, a senha a cada boot quebra o "ligar sozinho após queda de energia" — nesse caso prefira BIOS + GRUB com senha.
5. **Chassi:** lacre/etiqueta de garantia nos parafusos e, se possível, cadeado no gabinete.

## 5. Acesso remoto para suporte (Tailscale)

Rede privada só sua, sem abrir portas no roteador da escola (precisa de internet na escola):

```bash
curl -fsSL https://tailscale.com/install.sh | sh       # na máquina da escola (conta administradora)
sudo tailscale up --ssh                                # autorize no seu painel do Tailscale
```

- Na sua conta Tailscale, deixe só os **seus** dispositivos; desative *key expiry* para essa máquina.
- Entre com `ssh suporte@<nome-tailscale>` ou abra `http://<ip-tailscale>:3000/admin` para enviar o `.sipre`.
- SSH só por chave: em `/etc/ssh/sshd_config`, `PasswordAuthentication no` (se usar o OpenSSH em vez do `tailscale --ssh`).

## 6. Proteção jurídica

- **Registro do programa no INPI** (programa de computador): rápido, barato, prova autoria e data.
- **Contrato de licença de uso** com cada cliente: licença não exclusiva e intransferível, proibição de cópia, engenharia reversa, cessão e acesso ao código; propriedade intelectual sua; multa; foro.
- Guarde o histórico do git (commits com data) como prova de autoria.

## 7. Conferência antes de entregar

- [ ] `config.json` da sua máquina com cópia segura (chave privada)
- [ ] Instalador gerado **depois** de `npm run licenca:configurar -- --chaves`; na escola, Diagnóstico mostra "Chave pública Ed25519 (só confere tokens)"
- [ ] Usuário da escola sem sudo; conta administradora sua com senha forte
- [ ] BIOS com senha e boot só pelo disco
- [ ] Ligar pelo botão: serviço no ar e painel aberto no Firefox sozinho
- [ ] GRUB com senha (a máquina ainda liga sozinha)
- [ ] Tokens amarrados ao código da instalação (e à série do leitor)
- [ ] Teste de atualização: `npm run atualizacao:gerar` → enviar no Diagnóstico → "Aplicada"
- [ ] Tailscale autorizado (se houver internet) e testado
