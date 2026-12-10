# SIPRE — Guia de instalação (Linux e Windows) e licenciamento

Passo a passo para instalar o SIPRE no computador de uma escola e liberar os leitores faciais.
Detalhes técnicos: [INSTALACAO-LINUX.md](INSTALACAO-LINUX.md) (Ubuntu), [INSTALACAO.md](INSTALACAO.md) (Windows) e [BLINDAGEM.md](BLINDAGEM.md) (chaves, proteção e atualizações).

| | **Linux (Ubuntu)** — recomendado | **Windows** |
|---|---|---|
| Arquivo a levar | `dist/SIPRE-Linux-<versão>.tar.gz` | `dist/SIPRE-Instalador-<versão>-<AAAAMMDDhhmm>.exe` (data/hora do build no nome) |
| Desinstalar (remove tudo) | `sudo bash SIPRE-1.0.0/desinstalar.sh` | Aplicativos → SIPRE → Desinstalar, ou `SIPRE-Desinstalador.exe` |
| Precisa de internet na escola | Não | Não |
| Sistema sobe ao ligar | Sim, antes de qualquer login (serviço) | Sim, ao entrar no Windows |
| Painel abre sozinho | Sim, em tela cheia no Firefox | Não (atalho na Área de Trabalho; dá para colocar na inicialização) |
| Atualização pelo navegador (`.sipre`) | Sim | Não — roda-se o instalador novo |
| Proteção do programa e dos dados | Alta (pasta fechada para o usuário da tela) | Básica |

> Os dois arquivos são gerados no **seu PC** (branch `sipre`): `npm run instalador:linux` e `npm run instalador:gerar` (renomeie o `.exe` para `SIPRE-Instalador-<versão>-<AAAAMMDDhhmm>.exe`, com a data/hora do build, e o desinstalador para `SIPRE-Desinstalador.exe`). Eles levam o seu login de licenciador: **apague-os do pendrive e da máquina depois de instalar.**

---

## 1. Antes de ir à escola

- [ ] Arquivo do instalador no pendrive (Linux ou Windows).
- [ ] Senha que você vai usar como admin inicial (a escola troca no 1º acesso).
- [ ] IP fixo para o computador e para o leitor (reserva no roteador da escola).
- [ ] Leitor facial ligado na mesma rede, com IP, usuário e senha anotados.
- [ ] Acesso ao seu PC (ou a mim) para gerar os tokens de licença na hora.

---

## 2. Instalar no Linux (Ubuntu 22.04 ou 24.04)

**2.1 Prepare o Ubuntu** — no Terminal (Ctrl+Alt+T), logado com o usuário que vai ficar na tela (ex.: `usuario`):

```bash
sudo apt update && sudo apt upgrade -y
sudo adduser suporte                 # conta de ADMINISTRADOR sua (senha forte, não entregue à escola)
sudo usermod -aG sudo suporte
```

**2.2 Copie e instale** — coloque o `.tar.gz` na pasta pessoal e rode:

```bash
tar -xzf SIPRE-Linux-1.0.0.tar.gz
sudo bash SIPRE-1.0.0/instalar.sh
```

| Pergunta do instalador | Responda |
|---|---|
| Usuário que fica logado na tela | **Enter** (o usuário atual) |
| Login automático | **S** (é o que faz o painel abrir sozinho ao ligar) |
| Tirar o sudo do usuário da tela | **S** (você administra pela conta `suporte`) |
| Fuso horário | **Enter** se mostrar `America/Sao_Paulo` |
| Senha inicial do admin | A senha combinada (mín. 6 caracteres) |

Tudo deve terminar com `[ok]` e **"SIPRE instalado"**.

**2.3 Reinicie** — menu do canto superior direito → energia → **Reiniciar** (ou `sudo systemctl reboot -i`).
Ao voltar, o Ubuntu entra sozinho e o **painel abre em tela cheia** no Firefox. Na Área de Trabalho fica o atalho **SIPRE**: uma janela só, com a administração e o painel de retirada dentro dela.

> Do painel para a administração: botão **Administração**; de volta: botão **Painel de retirada** (tela cheia). Fechar: **Alt+F4**; reabrir: atalho *SIPRE* (clique **uma vez** e aguarde; o Firefox demora uns segundos na primeira abertura).

---

## 3. Instalar no Windows (10 ou 11)

1. Copie o `SIPRE-Instalador-<versão>.exe` para o computador e dê **dois cliques**. Aceite o pedido de administrador.
2. Responda:
   - **Pasta de instalação:** Enter (padrão `C:\RetiradaEscolar`).
   - **Senha inicial do admin:** a senha combinada.
   - Licenciamento e backup já vêm no instalador (não pergunta).
3. O instalador instala o Node.js (se faltar), libera o firewall, cria os atalhos e inicia o servidor. Na Área de Trabalho ficam **Retirada Escolar - Administracao**, **Painel**, **Iniciar servidor** e **Parar servidor**.
4. **Para o painel abrir sozinho ao entrar no Windows (opcional):** tecla Windows+R → digite `shell:startup` → Enter → copie para essa pasta o atalho **Retirada Escolar - Painel** da Área de Trabalho.
5. **Para o servidor subir mesmo sem ninguém entrar no Windows (opcional):** PowerShell como Administrador, na pasta `C:\RetiradaEscolar`: `npm run servico:instalar`.

> No Windows, o painel abre no navegador padrão; pressione **F11** para tela cheia e clique em **Ativar som** na primeira vez.

---

## 4. Primeiro acesso (Linux e Windows)

1. Abra a **Administração** (atalho) → entre com `admin` e a senha inicial → **crie a senha nova** (guarde-a).
2. **Dispositivos → Inserir token** → anote o **código da instalação** (ex.: `8D3A-CB1A-82FB-EC42`) e peça o token (seção 5).
3. Cole o token → **Inserir** → **Novo dispositivo**: nome, modelo, IP, usuário e senha do leitor → **Testar conexão** → **Salvar**. O leitor deve ficar **Conectado**.
4. **Identidade visual**, **Usuários** (um por pessoa: perfis Portaria/Secretaria), **Turmas → Alunos → Responsáveis**.
5. **Backup:** ative o automático (Linux: pasta `/srv/sipre-backup`) e clique em **Executar agora**.
6. No **painel**, entre com um usuário de perfil **Portaria** (fica lembrado).
7. Teste: passe o rosto de um responsável cadastrado — ele deve aparecer na fila em até ~2 segundos, com som.

---

## 5. Licenciamento — como funciona

### A ideia

- Você tem uma **chave privada** (só no `config.json` do seu PC): ela **assina** os tokens.
- A escola tem só a **chave pública** (vai no instalador): ela **confere** se o token foi assinado por você, mas **não consegue gerar** nenhum.
- **1 token = 1 leitor**, com **data de vencimento**, preso ao **código da instalação** (aquele computador). Opcionalmente, também à **série do leitor**.

Copiar o sistema, o banco ou o disco para outro computador não adianta: o código da instalação muda e os tokens deixam de valer.

### Liberar um leitor (escola nova)

1. A escola informa o **código da instalação** (Admin → Dispositivos → Inserir token).
2. No seu PC, na branch `sipre`:
   ```bash
   npm run licenca:token -- --vencimento 2027-12-31 --cliente "Colégio X" --instalacao 8D3A-CB1A-82FB-EC42
   ```
   (opcional: `--serie <número de série do leitor>`; para 2 leitores, gere 2 tokens)
3. Envie o token (texto começando com `CA2-`) e a escola cola em **Inserir token**.

### Situações do dia a dia

| Situação | O que fazer |
|---|---|
| **Renovar** (venceu: o leitor para de mandar gente para a fila) | Gere um token novo com a nova data → a escola insere → clica **Renovar** no dispositivo |
| **Trocar o leitor** | Exclua o leitor antigo (a licença fica livre) e cadastre o novo. Se o token era preso à série antiga, gere um novo |
| **Trocar o computador** | Instale no novo, restaure o backup e gere **tokens novos** para o código novo (os antigos não valem lá) |
| **Cliente parou de pagar** | Revogue em `/licenciador` **na máquina da escola** (presencial ou acesso remoto). Como o sistema é offline, a revogação não é automática — por isso use **vencimentos curtos** |
| **Mensagem "emitido para outra instalação"** | O token foi gerado para outro código: confira o código e gere de novo |

A escola não vê datas de vencimento; você vê tudo em `/licenciador` (com o seu login de licenciador).

### Com o que se preocupar

1. **Cópia segura do seu `config.json`** (cofre de senhas + pendrive criptografado). Perder = não emite mais tokens nem atualizações para as escolas instaladas; vazar = qualquer um emite.
2. **Vencimentos curtos** (ex.: 12 meses), alinhados ao contrato e ao pagamento.
3. **Sempre usar `--instalacao`** (sem ele, o token serve em qualquer máquina com o SIPRE).
4. **Senha do licenciador** forte e só sua (ela entra no `/licenciador` de todas as escolas).
5. **Anotar os tokens emitidos** (cliente, código, vencimento) — o comando não guarda histórico.
6. Na branch `main`, **não rodar** `npm run licenca:configurar` (apaga a chave privada do `config.json`).

---

## 6. Atualizar depois (melhorias)

| | Como |
|---|---|
| **Linux** | No seu PC: `npm run atualizacao:gerar` → leve o `.sipre` (pendrive ou acesso remoto) → **Admin → Diagnóstico → Atualizar sistema** → ~1 min → **"Aplicada"**. Se a versão nova não subir, volta sozinha para a anterior |
| **Windows** | Gere o instalador novo e rode-o na máquina: ele para o servidor, troca o programa e **mantém os dados** |

Cadastros, fotos, histórico, licenças e configurações são sempre mantidos. Prefira atualizar fora do horário de saída. Passo a passo completo: [BLINDAGEM.md §3](BLINDAGEM.md#3-atualizações-mandar-melhorias).

---

## 7. Conferência final

- [ ] Ligar o computador: sistema no ar e (Linux) painel aberto sozinho em tela cheia
- [ ] Leitor **Conectado** e reconhecimento chegando à fila com som
- [ ] Senha do admin trocada; usuários individuais criados
- [ ] Backup automático ativo, com um arquivo gerado
- [ ] Linux: usuário da escola sem sudo; conta `suporte` com senha só sua
- [ ] Tokens anotados (cliente, código da instalação, vencimento)
- [ ] Instalador apagado do pendrive e da máquina
