# Guia de instalação — Painel de Retirada Escolar

Para quem vai instalar o sistema no computador da escola. Leva cerca de 30 minutos.

## 1. O que é preciso

| Item | Detalhe |
|---|---|
| Computador servidor | Windows 10/11, ligado durante o horário escolar, cabo de rede (evite Wi-Fi) |
| Node.js | Versão **22.5 ou superior** (https://nodejs.org → "LTS"). Não é preciso instalar mais nada |
| Leitor facial | Modelo homologado (Admin → Dispositivos), na mesma rede do computador |
| TV da portaria | Qualquer TV com navegador ou um mini PC/stick ligado à TV |
| Token de licença | Um por leitor, fornecido pelo licenciador |

## Instalador (recomendado)

Um único arquivo traz **tudo** o que a máquina nova precisa, inclusive o Node.js — funciona sem internet.

1. Na máquina de desenvolvimento, gere o instalador: `npm run instalador:gerar`
   → `dist\RetiradaEscolar-Instalador-<versão>.exe` (cerca de 30 MB).
2. Leve o `.exe` para a máquina nova (pendrive, rede) e dê dois cliques.
3. Aceite o pedido de administrador. O instalador:
   - instala o Node.js 22 embutido, se o computador não tiver;
   - copia o sistema para `C:\RetiradaEscolar` (ou outra pasta que você indicar);
   - pergunta a senha inicial do admin, o licenciamento (login, senha e **chave do fornecedor**) e a senha de backup;
   - libera o firewall, cria os atalhos (Inicialização e Área de Trabalho) e inicia o servidor.

**Licenciador e backup já embutidos (opcional):** antes de gerar, rode na sua máquina
`npm run instalador:configurar -- <login> <senha> <chave> <senhaBackup>`.
Os dados ficam só no seu `config.json` (→ `instalador`; a senha do licenciador é guardada como hash) e o .exe gerado já configura o licenciamento e as chaves de backup, sem perguntar. Para voltar a perguntar: `npm run instalador:configurar -- --remover`.
> Um instalador assim contém a chave de licenciamento: guarde-o como uma senha, não o deixe na escola nem o publique.

**Atualizar** uma máquina Windows que já tem o sistema: rode o instalador da versão nova e informe a **mesma pasta** da instalação. Ele para todo servidor daquela pasta (inclusive um que tenha ficado rodando fora do atalho), troca os arquivos e **mantém `data\` e `config.json`** (cadastros, fotos, histórico, licenças e configurações). No final ele confere se o servidor no ar é a versão nova; se aparecer **[ATENCAO] ... NAO esta com a versao nova**, reinicie o computador. Painéis e administração abertos recarregam sozinhos. No Windows o pacote `.sipre` não é aplicado (só no Linux): use sempre o instalador.

> Os atalhos são criados para o usuário que aprovou o pedido de administrador. Instale com o mesmo usuário que vai usar o computador.
> Para os tokens de licença gerados por você valerem na escola, informe na instalação a **mesma chave de licenciamento** (`licenca.segredo` do seu `config.json`).

## Atalho: instalação em um passo

Copie a pasta do sistema para a máquina nova, instale o Node.js e dê dois cliques em **`instalar.bat`**
(de preferência com *botão direito → Executar como administrador*, para liberar o firewall). Ele:

1. confere o Node.js (22.5 ou superior);
2. cria o `config.json` e pergunta a senha inicial do admin, o licenciamento (login, senha e chave do fornecedor) e a senha de backup;
3. libera o firewall nas portas 3000 e 3443 (se executado como Administrador);
4. cria os atalhos na **Inicialização do Windows** e na **Área de Trabalho**;
5. inicia o servidor e abre a administração.

Pode ser executado de novo sem perder nada. Os arquivos `.bat` funcionam em qualquer pasta (usam caminhos relativos) e **fecham sozinhos**; o servidor fica rodando em segundo plano (logs em `data\logs\servidor.log`).

| Arquivo | Para que serve |
|---|---|
| `instalar.bat` | Instalação completa em uma máquina nova |
| `iniciar-servidor.bat` | Inicia o servidor em segundo plano, sem janela (supervisor reinicia se cair; não abre duas cópias) |
| `parar-servidor.bat` | Para o servidor |
| `instalar-atalhos.bat` | Cria os atalhos de inicialização e da área de trabalho |

As seções abaixo detalham cada etapa, para quem prefere fazer manualmente.

## 2. Rede (IP fixo)

O sistema e o leitor se encontram pelo IP, por isso os dois precisam de **IP fixo**:

1. **Leitor:** na interface web do leitor (`http://<ip-do-leitor>`), em Rede, defina IP fixo, máscara e gateway. Anote o IP.
2. **Computador:** reserve um IP no roteador (DHCP reservado) ou configure IP fixo no Windows
   (Configurações → Rede → Propriedades → Editar atribuição de IP). Anote o IP.

## 3. Copiar o sistema

Copie a pasta do sistema para o computador, por exemplo `C:\retirada-escolar`. Abra o **PowerShell** nessa pasta.

```powershell
copy config.example.json config.json
```

Edite `config.json` e troque `admin.senha` por uma senha inicial (será exigida a troca no primeiro acesso).

## 4. Configurar licenciamento, backup e HTTPS

Execute os comandos abaixo **uma vez**. Eles gravam as chaves no `config.json`, que nunca deve ser publicado.

```powershell
# Licenciamento: use a MESMA chave do fornecedor (o terceiro parâmetro é o segredo fornecido)
npm run licenca:configurar -- <login-licenciador> <senha-licenciador> <segredo>

# Backup criptografado: guarde a senha em local seguro; sem ela nenhum backup pode ser restaurado
npm run backup:configurar -- <senha-de-backup>

# HTTPS na rede (necessário para usar a webcam no cadastro a partir de outros computadores)
npm run https:configurar
```

## 5. Liberar o firewall

Execute no PowerShell **como Administrador**:

```powershell
New-NetFirewallRule -DisplayName "Retirada Escolar" -Direction Inbound -Protocol TCP -LocalPort 3000,3443 -Action Allow -Profile Private,Domain
```

## 6. Instalar como serviço (inicia com o computador)

No PowerShell **como Administrador**, na pasta do sistema:

```powershell
npm run servico:instalar
npm run servico:status
```

O serviço inicia sozinho ao ligar o computador, mesmo sem ninguém logado, e reinicia o servidor se ele cair.
Logs em `data\logs\servidor.log`. Para parar ou remover: `npm run servico:parar` / `npm run servico:remover`.

> O serviço roda como SYSTEM: pastas de rede mapeadas (ex.: `Z:\`) não ficam visíveis para ele.
> Para o backup em rede, use o caminho completo (`\\servidor\pasta`) ou um disco externo/pendrive.

## 7. Primeiro acesso

1. Abra `http://localhost:3000/admin`, entre com `admin` e a senha do `config.json` e **crie uma nova senha**.
2. **Dispositivos** → *Inserir token* → *Novo dispositivo*: nome (ex.: "Portaria principal"), modelo, IP, usuário e senha do leitor → *Testar conexão* → *Salvar*.
3. **Identidade visual**: nome da escola, logo e cores.
4. **Usuários**: crie um usuário para cada pessoa da portaria e da secretaria (perfis Portaria/Secretaria).
5. **Backup**: ative o backup automático e escolha uma pasta em **disco externo ou pasta sincronizada**. Clique em *Executar agora* e confira que o arquivo apareceu.
6. **Turmas → Alunos → Responsáveis**: cadastre e marque *Termo de consentimento (LGPD) assinado* quando houver o termo (modelo em `docs/LGPD-TERMO-CONSENTIMENTO.md`).

## 8. TV da portaria

1. No navegador da TV, abra `http://<ip-do-computador>:3000/painel.html`.
2. Entre com um usuário de perfil **Portaria**.
3. Pressione **F11** (tela cheia) e clique em **Ativar som**.
4. Configure o navegador para abrir essa página ao iniciar.

## 9. Certificado HTTPS nos outros computadores (opcional)

Para usar a webcam no cadastro a partir de outro computador sem aviso do navegador:
copie `data\https\servidor.cer` para esse computador, dê dois cliques → *Instalar certificado* →
*Máquina local* → *Colocar todos os certificados no repositório a seguir* → **Autoridades de Certificação Raiz Confiáveis**.
Depois acesse `https://<ip-do-computador>:3443/admin`. Se o IP do servidor mudar, gere o certificado de novo.

## 10. Conferência final

- [ ] `npm run servico:status` mostra o serviço em execução
- [ ] Admin → Dispositivos mostra o leitor **Conectado**
- [ ] Um responsável cadastrado aparece como **No leitor**
- [ ] Ao passar o rosto, o responsável entra na fila da TV em até ~2 segundos
- [ ] Backup automático ativo, com um arquivo na pasta escolhida
- [ ] Senha do admin trocada; usuários individuais criados
- [ ] Senha de backup e `config.json` guardados em local seguro (cópia fora do computador)

## Desinstalar

**Configurações → Aplicativos → SIPRE → Desinstalar**, ou dois cliques no `SIPRE-Desinstalador.exe` (serve também para instalações feitas por versões anteriores, que não aparecem em Aplicativos), ou `desinstalar.bat` na pasta da instalação.

A desinstalação é **completa** e pede para digitar **REMOVER**. Remove, sem deixar vestígios:

- o servidor em execução e o serviço (tarefa agendada);
- a regra do firewall;
- os atalhos de todos os usuários (Área de Trabalho e Inicialização);
- a **pasta da instalação inteira** (programa, cadastros, fotos, histórico, configuração, licenças e logs);
- os backups da pasta escolhida no admin;
- o registro em Aplicativos;
- o Node.js, **somente se foi instalado pelo SIPRE**.

O desinstalador **recusa** pastas que não sejam do SIPRE (por exemplo, outra instalação do sistema de retirada). No final ele confere e mostra **"SIPRE removido por completo deste computador"**. **Se quiser guardar os dados, copie um backup para fora do computador antes.**

## Problemas comuns

| Sintoma | O que verificar |
|---|---|
| Leitor "Desconectado" | IP, usuário e senha do leitor; cabo de rede; *Testar conexão* |
| Foto recusada | A mensagem mostra o motivo (rosto de lado, muito perto, escuro…). Use foto 3x4, rosto de frente ocupando cerca de metade da imagem |
| TV não atualiza | Indicador "Servidor" no topo; recarregue a página (F5) |
| Webcam não abre | Use `https://…:3443` ou o próprio servidor (`localhost`) |
| Horário errado nos eventos | O relógio do leitor é acertado sozinho; confira a hora do computador |

## Depois de instalar
1. Entre no admin como `admin` (a troca de senha é exigida no primeiro acesso).
2. **Dispositivos:** insira o token de licença e cadastre o leitor (IP, usuário e senha); use **Testar conexão**. Tokens podem ser gerados no `/licenciador` da própria máquina.
3. **Cadastros** (turmas, alunos, responsáveis com foto e vínculos, funcionários, usuários) — ou importe um backup `.cabk` em `/licenciador` → Importar banco de dados.
4. **Backup** automático (periodicidade e pasta, de preferência em disco externo) e **Identidade visual**.
5. **E-mail (opcional):** `/licenciador` → E-mail (SMTP) com a conta Brevo, para o "Esqueceu a senha?". O e-mail semanal que mantém a chave SMTP ativa já vem preenchido quando embutido no instalador (confira em "Manter a chave ativa"). Fica no banco: configure em cada máquina (ou venha junto num backup importado).
6. **Painel da TV:** `http://<ip-do-servidor>:3000/painel.html`, entre com um usuário e clique uma vez em "Ativar som" (fica lembrado no navegador). O botão de tema escolhe claro, escuro ou automático.
