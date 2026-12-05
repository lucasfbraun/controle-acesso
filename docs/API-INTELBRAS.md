# Notas da API Intelbras (linha de faciais) usadas no projeto

Resumo prático dos PDFs em `docs/intelbras/`, com o que foi **validado no SS 3531 MF Lite** (fw `3.002.00IB000.0.R, build 2025-06-18`).

## Autenticação
HTTP **Digest** (MD5, `qop=auth`). Toda requisição recebe 401 com o desafio e é repetida com `Authorization`. O leitor responde com `Connection: close`. Validado.

## Endpoints usados
| Uso | Requisição | Validado |
|---|---|---|
| Modelo | `GET /cgi-bin/magicBox.cgi?action=getDeviceType` → `type=SS 3531 MF Lite` | Sim |
| Firmware | `GET /cgi-bin/magicBox.cgi?action=getSoftwareVersion` | Sim |
| Número de série | `GET /cgi-bin/magicBox.cgi?action=getSerialNo` → `sn=OBZ0009400521` | Sim |
| Ler hora | `GET /cgi-bin/global.cgi?action=getCurrentTime` → `result=2026-11-28 13:49:13` | Sim |
| Definir hora | `GET /cgi-bin/global.cgi?action=setCurrentTime&time=yyyy-MM-dd%20HH:mm:ss` | Sim |
| Modo do equipamento | `GET /cgi-bin/configManager.cgi?action=getConfig&name=Intelbras_ModeCfg` → `DeviceMode=0` (StandAlone) | Sim |
| Cadastrar usuário | `POST /cgi-bin/AccessUser.cgi?action=insertMulti` `{UserList:[{UserID,UserName,UserType:0,Authority:2,Doors:[0],TimeSections:[255],ValidFrom,ValidTo}]}` (máx. 10) | Sim |
| Atualizar usuário | `POST /cgi-bin/AccessUser.cgi?action=updateMulti` (mesmo corpo) | — |
| Listar usuários | `GET /cgi-bin/recordFinder.cgi?action=find&name=AccessControlCard&count=N` | Sim |
| Remover usuário | `GET /cgi-bin/AccessUser.cgi?action=removeMulti&UserIDList[0]=ID` | Sim |
| Cadastrar face | `POST /cgi-bin/AccessFace.cgi?action=insertMulti` `{FaceList:[{UserID,PhotoData:["<base64>"]}]}` | Sim (rejeição) |
| Atualizar face | `POST /cgi-bin/AccessFace.cgi?action=updateMulti` | — |
| Remover face | `GET /cgi-bin/AccessFace.cgi?action=removeMulti&UserIDList[0]=ID` | Sim |
| Eventos tempo real | `GET /cgi-bin/eventManager.cgi?action=attach&codes=[All]&heartbeat=5` (stream) | Sim (heartbeat) |
| Eventos gravados | `GET /cgi-bin/recordFinder.cgi?action=find&name=AccessControlCardRec&StartTime=<utc>&EndTime=<utc>` | Sim |
| Reiniciar | `GET /cgi-bin/magicBox.cgi?action=reboot` → `OK` | Simulado |
| Reset de fábrica | `GET /cgi-bin/magicBox.cgi?action=resetSystemEx&type=0` (apaga todos os dados) / `type=1` (mantém usuários) → `OK`. Doc pede firmware mais recente | Simulado |
| Total de faces | `GET /cgi-bin/recordFinder.cgi?action=getQuerySize&name=FaceEigenValue` → `count=N` | Simulado |
| Total de usuários | `GET /cgi-bin/recordFinder.cgi?action=getQuerySize&name=AccessControlCard` → `count=N` (nome da tabela de "Listar usuários") | A validar |
| Foto do momento | `GET /cgi-bin/snapshot.cgi` → `image/jpeg` | Simulado |

Demais endpoints documentados em `docs/intelbras/` (porta, sensor, zonas de tempo, cartões, similaridade, distância/ângulo de
reconhecimento, máscara, saída de alarme, intertravamento) ainda **não são usados**. Atenção: vários exemplos em Python dos PDFs
chamam o comando errado (ex.: "Versão de Firmware" chama `reboot`) — siga sempre a URL da seção "Requisição".

### Recursos × firmware (SS 3531 MF Lite)
Intertravamento ≥ 2025-04-03 · distância máxima de reconhecimento e config. de cartões ≥ 2025-06-25 · Servidor de Eventos 2.0 ≥ 2025-06-25 ·
desativar detecção automática de face ≥ 2025-12-01 · saída de alarme ≥ 2026-02-11 · bloqueio de foto duplicada e status do relé ≥ 2026-04-16 ·
captura remota de cartão ≥ 2026-07-16. Captura remota de **face** não lista o SS 3531 MF Lite. A tela "Saúde do leitor" mostra isso por aparelho.

## Inativar sem remover (validade)
Para bloquear uma pessoa mantendo usuário e face no leitor, a aplicação regrava o usuário com
`ValidFrom: 2000-01-01 00:00:00` e `ValidTo: 2000-01-02 00:00:00`; para reativar, volta a `2020-01-01`/`2037-12-31`.
Validado: o leitor grava as datas (`ValidDateStart`/`ValidDateEnd` no `recordFinder ... AccessControlCard`).
O campo `IsValid` retornado vem `false` até para usuários ativos e reconhecidos — não serve como indicador.
A negação do acesso pelo leitor ao passar o rosto ainda precisa ser confirmada em campo.

## Códigos de recusa de face (FailCodes)
Tabela completa em "Parâmetros Retornados em Requisições". **Corrigido em 05/12/2026:** a tabela anterior estava deslocada
uma posição na faixa 2886860xx; agora código ↔ identificador foram alinhados pelo PDF (ex.: `faceInfoManagerErrorPhotoFormat = 288686086`).

| Código | Identificador | Significado |
|---|---|---|
| 286064900 | accessControlErrorInvalidFaceData | Dados de face inválidos (observado ao enviar imagem sem rosto) |
| 286064925 | accessControlErrorRelevantUserNotFound | Usuário não existe no leitor |
| 286064926 | accessControlErrorPhotoAlreadyExist | **Foto duplicada** (doc "Cadastro de foto duplicado"; bloqueio padrão no firmware ≥ 20260416) |
| 286064927 | accessControlErrorInvalidPhotoFormat | Formato de imagem inválido |
| 288686086 | faceInfoManagerErrorPhotoFormat | Formato de imagem inválido |
| 288686087 | faceInfoManagerErrorDetectFaceNumZero | Nenhum rosto detectado |
| 288686088 | faceInfoManagerErrorDetectFaceNumMutil | Mais de um rosto |
| 288686092 | faceInfoManagerErrorFaceFeaturesExist | Rosto já cadastrado (outra pessoa) |
| 288686093 | faceInfoManagerErrorOverAngleThreshold | Ângulo do rosto acima do limite (em campo apareceu com rosto muito perto/longe) |
| 288686094 | faceInfoManagerErrorFaceRatioOOR | Proporção do rosto fora de 1/3–2/3 |
| 288686095 / 096 | FaceOverExposure / FaceUnderExposure | Foto clara / escura demais |
| 288686100 | FaceOcclusion | Rosto com obstruções |
| 288686104 | PhotoFAFilteration | Filtrado por atributos (máscara, óculos, chapéu) |

## Foto do rosto (PhotoData)
- JPEG em Base64, **máx. 100KB**, entre 150×300 e 600×1200 px, altura ≤ 2× largura
- Recomendado ≥ 500×500, rosto até 2/3 da imagem, padrão 3x4, fundo neutro, sem óculos/boné
- A aplicação recorta para 480×640 e comprime abaixo de 95KB
- Foto sem rosto detectável → `HTTP 400 {"code":268632336,"detail":{"FailCodes":[286064900]},"message":"Batch Process Error"}`

## Stream attach (formato observado)
```
--myboundary
Content-Type: text/plain
Content-Length: 9

Heartbeat

--myboundary
Content-Type: text/plain
Content-Length:315

Code=AccessControl;action=Pulse;index=0;data={ "UserID" : "1", "Status" : 1, "Method" : 15, "ErrorCode" : 0, "UTC" : 1629721071, ... }
```
- `Status`: 1 = liberado, 0 = negado
- `Method`: 15 = face (local); tabela completa em "Parâmetros Retornados em Eventos"
- `ErrorCode`: 0 sem erro, 16 não autorizado, …

## Atenção: comportamento real do firmware 2025-06-18
O stream `attach` **envia apenas Heartbeat** — reconhecimentos faciais (AccessControl) **não chegam por ele**,
embora fiquem gravados em `AccessControlCardRec`. Por isso a aplicação consulta o `recordFinder` a cada 1,5s
(`StartTime` = último registro processado; ~0,3s por consulta). O código do stream `attach` permanece em
`src/intelbras.js`, mas **não é usado** pela aplicação. Campos observados num reconhecimento real:
`CreateTime` (epoch UTC real, igual a `CreateTimeRealUTC`), `UserID=1`, `Status=1`, `Method=15`, `ErrorCode=0`.
Rosto desconhecido: `Status=0`, `ErrorCode=16`, `UserID` vazio.

## Servidor de Envio de Eventos (push)
- 1.0: `Intelbras_ModeCfg.DeviceMode=1`; 2.0: `UploadServerList[...]` + `DeviceMode=3` (firmware ≥ 20250625)
- O servidor precisa responder **HTTP 200**; caso contrário, o leitor guarda e retransmite (OfflineRetransmission)
- Suportado em `/notification`, mas **não é o modo padrão** (o firmware atual não atende o 2.0)
