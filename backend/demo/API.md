# API do Connect Ylon

Referência dos contratos HTTP implementados no backend. Os exemplos usam somente dados fictícios.

## Convenções

- Prefixo: `/api/v1`.
- Exceto `GET /api/health`, login e renovação, as rotas exigem `Authorization: Bearer <accessToken>`.
- A empresa é obtida da sessão autenticada; não envie `empresaId` para selecionar outro tenant.
- Perfis: `GERENCIA` e `TECNICO`. Técnicos consultam clientes e sincronizam; as rotas administrativas exigem gerência.
- JSON de erro de controller: `{"codigo": <status>, "mensagem": "..."}`. A autenticação de requisições protegidas pode responder `{"erro":"Nao autenticado"}` (401) ou `{"erro":"Acesso negado"}` (403).
- Listas de clientes, usuários e importações são ordenadas. `page` começa em zero; `size` é limitado a 100. Valores negativos de página são tratados como zero. A listagem de usuários mantém o comportamento legado sem paginação quando não há parâmetros; ao enviar `page` ou `size`, a paginação é aplicada.
- Campos de equipamento são retornados em `dados`; permanecem criptografados no banco.

## Saúde e autenticação

### `GET /api/health`

Público. Retorna estado da aplicação:

```json
{"status":"online","application":"Connect Ylon"}
```

### `POST /api/v1/auth/login`

Público. Corpo:

```json
{"empresa":"71000000000001","email":"gerente@example.invalid","senha":"Senha-Ficticia-91!"}
```

`empresa` deve conter 14 dígitos; senha deve respeitar as validações de autenticação. Em sucesso (200):

```json
{"accessToken":"<token>","refreshToken":"<token>","perfil":"GERENCIA","expiresIn":900}
```

Erros: 400 para corpo JSON ausente/malformado; 401 para credenciais ou campos de autenticação inválidos; 429 para limite de tentativas, com `Retry-After`.

### `POST /api/v1/auth/refresh`

Público. Corpo `{"refresh":"<refreshToken>"}`. Sucesso 200, com o mesmo formato do login e novos tokens. Erros: 400 se o campo estiver ausente; 401 para token inválido, expirado ou reutilizado.

### `POST /api/v1/auth/logout`

Autenticado. Sem corpo. Encerra a sessão e retorna 204.

## Clientes e equipamentos

Todas as rotas a seguir são isoladas pela empresa autenticada. GET de clientes é permitido a `GERENCIA` e `TECNICO`; gravações exigem `GERENCIA`.

### `GET /api/v1/clientes?q=&page=0&size=50`

Pesquisa por nome ou código; por padrão retorna até 50 itens por página. Técnicos recebem clientes ativos; gerência também pode consultar inativos. Sucesso 200, lista de:

```json
{"id":12,"codigo":"CLI-FICT-42","nome":"Cliente Ficticio","ativo":true,"versao":0}
```

### `GET /api/v1/clientes/{id}`

Retorna dados do cliente e equipamentos. Gerência pode consultar registros inativos; técnico recebe 404 para clientes inativos. Um identificador de outra empresa também resulta em 404.

### `POST /api/v1/clientes`

Gerência. Corpo:

```json
{"codigo":"CLI-FICT-42","nome":"Cliente Ficticio"}
```

Sucesso 201, com o cliente criado. Código e nome são obrigatórios e limitados a 50 e 150 caracteres.

```json
{"id":12,"codigo":"CLI-FICT-42","nome":"Cliente Ficticio","ativo":true,"versao":0}
```

### `PATCH /api/v1/clientes/{id}`

Gerência. Corpo:

```json
{"versao":0,"nome":"Nome atualizado"}
```

`versao` é obrigatória; `codigo` e `nome` são opcionais. Sucesso 200 com o registro atualizado. 404 se não pertencer à empresa; 409 se a versão estiver desatualizada.

### `DELETE /api/v1/clientes/{id}` e `POST /api/v1/clientes/{id}/restaurar`

Gerência. Exclusão lógica retorna 204; restauração retorna 200 com o cliente. Ambas incrementam a revisão dos dados e registram auditoria.

### `POST /api/v1/clientes/{id}/equipamentos`

Gerência. Cria equipamento em cliente ativo. Sucesso 201:

```json
{
  "tipo":"DVR_NVR",
  "sequencia":1,
  "nome":"DVR Ficticio 1",
  "dados":{"ipInterno":"192.168.10.20","mascaraSubRede":"255.255.255.0","portaHttp":8080}
}
```

Retorna o equipamento criado com `id`, `cliente_id`, `tipo`, `sequencia`, `nome`, `ativo`, `versao` e `dados`. Tipos aceitos: `DVR_NVR` e `CENTRAL_ALARME`. Os campos dentro de `dados` são específicos do tipo. Campos desconhecidos e tipos inválidos retornam 400; IP, máscara e portas inválidos retornam 422; duplicidade de sequência retorna 409.

### `PATCH /api/v1/equipamentos/{id}`

Gerência. Corpo com versão obrigatória e campos opcionais:

```json
{"versao":0,"nome":"DVR atualizado","dados":{"portaHttp":8081}}
```

Os campos de `dados` são mesclados aos existentes. Sucesso 200; 404 para outro tenant; 409 para versão divergente; 400/422 para valores inválidos.

### `DELETE /api/v1/equipamentos/{id}` e `POST /api/v1/equipamentos/{id}/restaurar`

Gerência. Exclusão lógica retorna 204; restauração retorna 200. Ambas incrementam a versão do equipamento, a revisão da empresa e a auditoria.

## Usuários, dashboard e auditoria

Todas as rotas desta seção exigem `GERENCIA`.

### `GET /api/v1/usuarios?page=0&size=50`

Lista usuários da empresa autenticada. Sem parâmetros, retorna todos (comportamento legado). Com paginação, `page` é opcional (padrão 0) e `size` opcional (padrão 50, máximo 100). Sucesso 200; cada item contém `id`, `nome`, `email`, `perfil` e `ativo`.

### `POST /api/v1/usuarios`

Corpo:

```json
{"nome":"Tecnico Ficticio","email":"tecnico@example.invalid","perfil":"TECNICO","senha":"Senha-Ficticia-91!"}
```

Sucesso 201, retorna somente `{"id": <id>}`. Nome e email são obrigatórios; o email é normalizado para minúsculas. A senha deve ter ao menos 12 caracteres e no máximo 72 bytes UTF-8. Perfis aceitos: `GERENCIA` e `TECNICO`. Erros: 400 para dados inválidos; 409 para duplicidade.

### `PATCH /api/v1/usuarios/{id}`

Corpo parcial com `nome`, `perfil`, `ativo` e/ou `senha`. Uma senha ausente ou em branco mantém a senha atual; uma senha preenchida é validada pela política existente, gravada com BCrypt e revoga as sessões do usuário:

```json
{"nome":"Tecnico Ficticio","senha":"Nova-Senha-Ficticia-92!"}
```

Sucesso 200 sem corpo. Alterar perfil, estado ou senha revoga sessões do usuário quando necessário; editar somente o nome mantém sessões. A senha e seu hash não são incluídos na auditoria. Não é permitido alterar o próprio usuário por esta rota (409). Um usuário de outra empresa retorna 404. Senhas exigem ao menos 12 caracteres e no máximo 72 bytes UTF-8.

### `POST /api/v1/usuarios/{id}/reset-senha`

Gerência. Corpo `{"senha":"Nova-Senha-Ficticia-92!"}`. Retorna 200 sem corpo, grava hash BCrypt, revoga sessões e registra auditoria. 400 para senha inválida; 404 para outro tenant.

### `GET /api/v1/dashboard`

Gerência. Retorna contagens ativas isoladas por empresa:

```json
{
  "clientes":12,
  "equipamentos":18,
  "usuarios":3,
  "equipamentosPorTipo":{"DVR_NVR":10,"CENTRAL_ALARME":8},
  "revisao":24,
  "atualizadoEm":"2026-12-04T20:00:00.000000Z"
}
```

`atualizadoEm` pode ser `null` antes da primeira alteração de cliente/equipamento.

### `GET /api/v1/auditoria?page=0`

Gerência. Retorna até 100 eventos da própria empresa, mais recentes primeiro.
Cada item inclui `id`, `empresa_id`, `usuario_id`, `acao`, `alvo_id` e `ocorrido_em`.

## Importação Moni

Todas as rotas exigem `GERENCIA`. O backend aceita de 1 a 50 arquivos `.txt`, um cliente por arquivo, no campo multipart repetido `files`.

### `POST /api/v1/importacoes`

Sucesso 201:

```json
{
  "id":31,
  "itens":[{
    "codigo":"00042",
    "nome":"Cliente Ficticio",
    "clienteId":null,
    "equipamentos":[],
    "alteracoes":[{"id":"DVR_NVR:1:novo","anterior":null,"novo":{}}],
    "pendencias":[]
  }]
}
```

A prévia expira em uma hora e fica inválida quando a revisão de clientes/equipamentos da empresa muda. Linhas ou campos inconsistentes aparecem em `pendencias`; um item com pendências não pode ser confirmado (422).

### `GET /api/v1/importacoes?page=0&size=100`

Lista até 100 metadados das importações da empresa por página (`id`, `status`, `criado_em`, `expira_em`). `page` começa em zero; `size` padrão 100 e máximo 100. Sucesso 200.

### `GET /api/v1/importacoes/{id}`

Retorna status e prévia da empresa autenticada. 404 para outro tenant.

### `PATCH /api/v1/importacoes/{id}/itens/{codigo}`

Corrige um item da prévia. Corpo substitui o nome e a lista completa de equipamentos daquele item:

```json
{
  "nome":"Cliente corrigido ficticio",
  "equipamentos":[{
    "tipo":"DVR_NVR",
    "sequencia":1,
    "nome":"DVR 1",
    "dados":{"ipInterno":"192.168.10.20","portaHttp":8080}
  }]
}
```

Retorna 200 com a prévia recalculada. Alterações incluem valores novos de cliente, nome de equipamento, campos selecionados e equipamentos novos.

### `POST /api/v1/importacoes/{id}/confirmar`

Corpo seleciona itens e IDs exatos de alteração retornados pela prévia:

```json
{"itens":[{"codigo":"00042","alteracoes":["DVR_NVR:1:portaHttp","DVR_NVR:1:nome"]}]}
```

Sucesso 200 com `{"id":31,"status":"CONFIRMADA"}`. A confirmação é transacional e idempotente. Erros: 400 para seleção ausente, repetida ou desconhecida; 404 para item/empresa inexistente; 409 para prévia encerrada, expirada ou desatualizada; 422 para pendências impeditivas.

### `POST /api/v1/importacoes/{id}/cancelar`

Gerência. Encerra a prévia, apaga seu conteúdo cifrado e retorna 204. Uma prévia já encerrada retorna 409.

## Sincronização e dispositivos

### `GET /api/v1/sync/status`

`GERENCIA` ou `TECNICO`. Retorna revisão e última atualização de dados da empresa:

```json
{"revisao":24,"atualizadoEm":"2026-12-04T20:00:00.000000Z"}
```

### `GET /api/v1/sync/snapshot?dispositivo=tablet-ficticio`

`GERENCIA` ou `TECNICO`. Registra/atualiza o identificador para o usuário e retorna a revisão, data de atualização, clientes e equipamentos ativos da empresa. Um identificador bloqueado retorna 403.

Cada cliente do snapshot contém `id`, `codigo`, `nome` e `versao`; cada equipamento contém os campos do cadastro e os dados decifrados para a consulta autenticada.

### `POST /api/v1/sync/confirmar`

`GERENCIA` ou `TECNICO`. Corpo:

```json
{"revisao":24,"dispositivo":"tablet-ficticio"}
```

Retorna 200 sem corpo. A revisão armazenada no dispositivo nunca regride; revisão negativa ou superior à atual retorna 400. Dispositivo bloqueado retorna 403. A confirmação é auditada.

### `GET /api/v1/dispositivos`

Gerência. Lista dispositivos vinculados aos usuários da própria empresa.

### `PATCH /api/v1/dispositivos/{id}`

Gerência. Corpo `{"ativo":false}` bloqueia o dispositivo; `{"ativo":true}` o restaura. Retorna 200 sem corpo; campo inválido retorna 400 e ID de outro tenant retorna 404. O bloqueio revoga as sessões do usuário associado.

## Limitações relevantes

- O identificador de dispositivo é fornecido pelo cliente e não constitui identidade criptográfica do aparelho. A associação forte entre sessão e dispositivo requer decisão e implementação próprias antes de tratar o bloqueio como proteção contra um aparelho comprometido.
- A sincronização entrega snapshot completo, não deltas; IndexedDB, Service Worker e política offline pertencem às etapas de frontend/PWA.
- A auditoria registra ação e alvo, não diffs de cada campo. Retenção automatizada de auditoria ainda precisa de política.
- O parser preserva o formato conhecido; lotes de até 50 são arquivos TXT individuais, não um único TXT com vários clientes.

## Cadastro textual (V5)
- POST /api/v1/importacoes/textual, multipart files: até 50 clientes no total, cada TXT até 1 MB. Cabeçalho código de 5–6 dígitos + nome; corpo preservado. Resposta modo TEXTUAL, itens com codigo, nome, clienteId, anterior, nomeAnterior, dadosTecnicos, pendencias, alteracoes.
- POST /api/v1/importacoes/{id}/confirmar: itens selecionados com codigo e alteracoes ["registro"]. Substitui texto integralmente, transacional, com histórico cifrado. Mesmo texto e nome não geram alteração.
- GET /api/v1/clientes: propriedade textual (boolean, presença de registro, não validação de campos). GET /api/v1/clientes/{id}: dadosTecnicos (string ou null). POST/PATCH aceitam dadosTecnicos; PATCH mantém versao obrigatória. Somente Gerência administra.
- GET /api/v1/clientes/{id}/historico-textual: últimas 100 versões anteriores (metadados). GET /api/v1/clientes/{id}/historico-textual/{historico}: texto anterior. Somente Gerência da empresa.
- GET /api/v1/sync/snapshot acrescenta dadosTecnicos, sem retornar o cifrado. Não implica armazenamento offline no frontend.
