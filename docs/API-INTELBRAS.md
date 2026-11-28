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

## Inativar sem remover (validade)
Para bloquear uma pessoa mantendo usuário e face no leitor, a aplicação regrava o usuário com
`ValidFrom: 2000-01-01 00:00:00` e `ValidTo: 2000-01-02 00:00:00`; para reativar, volta a `2020-01-01`/`2037-12-31`.
Validado: o leitor grava as datas (`ValidDateStart`/`ValidDateEnd` no `recordFinder ... AccessControlCard`).
O campo `IsValid` retornado vem `false` até para usuários ativos e reconhecidos — não serve como indicador.
A negação do acesso pelo leitor ao passar o rosto ainda precisa ser confirmada em campo.

## Códigos de recusa de face (FailCodes)
Tabela completa em "Parâmetros Retornados em Requisições". Os mais comuns no cadastro de foto:

| Código | Significado |
|---|---|
| 288686086 | Nenhum rosto detectado |
| 288686087 | Mais de um rosto |
| 288686091 | Rosto já cadastrado para outra pessoa |
| 288686092 | Rosto fora do ângulo (não frontal) |
| 288686093 | Proporção do rosto fora do limite (muito perto/longe) — observado em campo |
| 288686094 / 288686095 | Foto clara / escura demais |
| 288686099 | Rosto coberto (óculos, boné, máscara) |
| 286064900 | Imagem inválida — observado ao enviar imagem sem rosto |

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
