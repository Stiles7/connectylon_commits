# Connect Ylon

Sistema web para gerenciamento de clientes, equipamentos, usuários e importações Moni, com uma interface de consulta para técnicos. O frontend usa HTML, CSS e JavaScript puro e consome a API Spring Boot descrita em [backend/demo/API.md](./backend/demo/API.md).

## Pré-requisitos

- JDK 27 para iniciar o backend; as versões do projeto estão fixadas no Maven Wrapper e no `pom.xml`.
- Python instalado (`py`) ou uma extensão de servidor estático do VS Code para servir o frontend.
- PostgreSQL de desenvolvimento somente para executar o backend local. Testes de integração automatizados usam o PostgreSQL temporário do Testcontainers; não configure o banco de desenvolvimento para os testes.
- Docker Engine ativo para os testes integrados.

## Iniciar localmente

### Backend

Configure as variáveis de ambiente conforme [backend/demo/README.md](./backend/demo/README.md). Não use credenciais ou chaves de produção em desenvolvimento. Na pasta `backend/demo`, inicie:

```powershell
.\mvnw.cmd spring-boot:run
```

O backend local usa a porta `8080` por padrão. O usuário inicial deve ser criado pelo mecanismo de provisionamento descrito no README do backend; não há cadastro público de empresas.

### Frontend

Na raiz do repositório, inicie um servidor estático:

```powershell
py -m http.server 5500
```

Abra `http://localhost:5500/frontend/pages/login.html` para a gerência ou `http://localhost:5500/frontend/pages/tecnico.html` para a interface técnica. Após autenticação, o dashboard fica em `http://localhost:5500/frontend/index.html`.

O CORS padrão do backend aceita `http://localhost:5500` e `http://127.0.0.1:5500`. Para outra origem, configure `CORS_ORIGINS` no backend com a origem exata do servidor frontend. Não use `file://`.

## URL da API

A configuração central está em [frontend/assets/api-config.js](./frontend/assets/api-config.js). O padrão é `http://localhost:8080/api/v1`. Para outro ambiente, defina `window.CONNECT_YLON_API_URL` antes de carregar `api-config.js` ou ajuste o valor padrão nesse arquivo. Use HTTPS fora do ambiente local e não inclua usuário, senha ou token na URL.

## Integração e autenticação

- [frontend/assets/api.js](./frontend/assets/api.js) centraliza as chamadas HTTP, Bearer, erros por status e renovação após 401. Requisições usam `cache: no-store` e não enviam cookies.
- [frontend/assets/auth.js](./frontend/assets/auth.js) integra login, logout, renovação de sessão e restrição visual por perfil. Os tokens ficam em `sessionStorage` (escopo da aba) e não em `localStorage`; ainda são acessíveis a JavaScript e não protegem contra XSS. A autorização efetiva permanece no backend.
- [frontend/assets/ui.js](./frontend/assets/ui.js) centraliza mensagens genéricas, escape de HTML, datas e estado de carregamento.
- A autenticação usa CNPJ, e-mail e senha, conforme o contrato atual. Os perfis reconhecidos são `GERENCIA` e `TECNICO`.
- As credenciais de equipamentos são mascaradas por padrão nas telas que as exibem. Elas podem permanecer temporariamente na memória da página durante a consulta, mas não são gravadas em armazenamento do navegador nem registradas em logs.

## Telas integradas

| Tela | Fluxos e endpoints principais |
| --- | --- |
| Login | `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout` |
| Dashboard | `GET /dashboard`, `GET /importacoes` |
| Clientes | `GET /clientes`, `GET /clientes/{id}`, CRUD lógico de clientes e equipamentos |
| Gerenciar cadastros | Prévia multipart, correções, seleção individual, confirmação/cancelamento e histórico de importações |
| Usuários | Listagem paginada, cadastro, edição de nome/perfil, ativação/desativação, redefinição administrativa e dispositivos |
| Auditoria | `GET /auditoria`, com filtros locais limitados à página obtida do backend |
| App técnico | Busca online, detalhe sob demanda e consulta de revisão/status |

Perfis, parâmetros, corpos, respostas, status e erros estão documentados em [API.md](./backend/demo/API.md). A empresa é sempre determinada pela sessão autenticada; a interface não envia um identificador de empresa para selecionar outro tenant.

## PWA, cache e dados offline

O manifesto e o Service Worker mantêm o app shell estático. O Service Worker não armazena respostas da API, dados de clientes, credenciais ou tokens. Nesta etapa não há IndexedDB, snapshot offline nem sincronização em segundo plano. A interface técnica consulta clientes online sob demanda; sem conexão, os dados não ficam disponíveis. O endpoint de snapshot não é chamado pelo frontend porque retorna os dados de todos os equipamentos da empresa.

## Validação

Na raiz, a sintaxe dos scripts JavaScript pode ser verificada com:

```powershell
Get-ChildItem -Path frontend\assets -Filter *.js -Recurse | ForEach-Object {
    node --check $_.FullName
    if ($LASTEXITCODE -ne 0) { exit 1 }
}
```

Na pasta `backend/demo`, os testes são:

```powershell
.\mvnw.cmd test
.\mvnw.cmd -Pintegration-tests verify
```

O primeiro comando executa os testes unitários; o segundo também inicia os testes de integração no PostgreSQL temporário do Testcontainers. Para validar fluxos visuais e a comunicação real, use um ambiente local descartável com dados fictícios. Não use o banco de desenvolvimento como banco de testes.

## Limitações conhecidas

- Tokens em `sessionStorage` são acessíveis a JavaScript. Uma sessão persistida em cookie `HttpOnly` exigiria mudança coordenada no contrato/backend e não foi introduzida.
- Não existe endpoint de recuperação por e-mail; a redefinição administrativa de senha é imediata e revoga sessões.
- A API não oferece total de registros para paginação de clientes, nomes de usuário na auditoria ou filtros server-side da auditoria. As telas mostram identificadores disponíveis e limitam filtros ao conjunto carregado.
- A gestão de usuários não pode alterar e-mail pela API existente.
- O gerenciamento de dispositivos existe na tela administrativa; identidade criptográfica do aparelho e proteção contra cópia do identificador continuam limitações do backend.
- O frontend ainda não tem suíte automatizada própria. A automação de navegador/Playwright permanece para a etapa de qualidade.
