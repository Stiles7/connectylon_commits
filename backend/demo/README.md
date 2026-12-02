# Connect Ylon V1 — backend candidato

Código inicial implementado, **não homologado**. Não usar com dados reais antes dos testes. Preserva Java 27, Spring Boot 4.2.0, pacote original e migration V1 byte a byte. V2 cria as demais tabelas. Não executar se outra V2 já estiver aplicada. Não usar `flyway clean` ou `repair` para contornar divergências.

## Instalação no Windows (PowerShell)
1. Faça backup do PostgreSQL e renomeie a pasta backend atual para backend_backup. Preferencialmente teste em uma cópia do banco. Extraia o ZIP na raiz do projeto, ao lado de frontend.
2. Entre em `backend/demo`. Verifique `java -version` (JDK 27) e `./mvnw.cmd -v`.
3. Configure as variáveis na mesma janela. Não publique as senhas ou chave.

```powershell
$env:DB_USERNAME = Read-Host 'Usuário PostgreSQL'
$env:DB_PASSWORD = Read-Host 'Senha PostgreSQL'
$env:DB_URL = 'jdbc:postgresql://localhost:5432/connectylon'
# Gerar UMA VEZ e guardar em local seguro. Reutilizar em todas as execuções.
$b = New-Object byte[] 32
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($b)
$env:DATA_KEY = [Convert]::ToBase64String($b)
# Na próxima execução, carregar a mesma DATA_KEY, não gerar outra.
```

A chave é necessária para recuperar os dados cifrados; sua perda torna os registros inacessíveis. Para o primeiro gerente, use o CNPJ de uma empresa ativa já existente em `empresas` (14 dígitos). Se necessário, crie a empresa administrativamente no PostgreSQL após a migration V1. Não existe cadastro público de empresas.

```powershell
$env:BOOTSTRAP_CNPJ = Read-Host 'CNPJ da empresa existente'
$env:BOOTSTRAP_EMAIL = Read-Host 'Email do gerente'
$env:BOOTSTRAP_PASSWORD = Read-Host 'Senha inicial (mínimo 12 caracteres)'
.\mvnw.cmd clean test
.\mvnw.cmd spring-boot:run
```

Após criar o gerente, remova as três variáveis BOOTSTRAP da próxima execução. O bootstrap não redefine usuário existente. Use HTTPS fora do ambiente local. `CORS_ORIGINS` aceita origens separadas por vírgula, padrão localhost/127.0.0.1 porta 5500.

## API
Prefixo `/api/v1`; `/api/health` permanece público. Login POST `/auth/login` com `{ "empresa":"CNPJ de 14 dígitos", "email":"...", "senha":"..." }`. Resposta accessToken, refreshToken, perfil, expiresIn. Envie `Authorization: Bearer <accessToken>`. Refresh POST `/auth/refresh` com `{"refresh":"..."}`. Logout POST `/auth/logout`.

## Testes automatizados do backend

Execute os comandos na pasta `backend/demo`, com JDK 27 e Maven Wrapper 3.9.11:

```powershell
.\mvnw.cmd test
.\mvnw.cmd -Pintegration-tests verify
```

`test` executa somente os testes unitários e não requer Docker. O perfil `integration-tests` executa os testes unitários e, nas fases Maven `integration-test` e `verify`, os testes `*IT.java` com PostgreSQL temporário `postgres:17.12-alpine3.24`. O Docker Engine precisa estar ativo. O Testcontainers usa porta dinâmica e o Spring encerra o container ao fechar o contexto de teste.

As conexões do perfil `test` são fornecidas pelo `@ServiceConnection`; se essa configuração não for carregada, a URL com domínio reservado `.invalid` falha em vez de recorrer ao PostgreSQL local. O Failsafe exclui as variáveis configuradas de banco, Flyway, bootstrap e configuração Spring do ambiente herdado do Maven e sobrescreve `DATA_KEY` no processo de testes com uma chave fictícia. Não é necessário configurar manualmente a chave. O usuário e a senha usados dentro do container também são fictícios.

| Método | Rota | Corpo / parâmetros |
|---|---|---|
| GET | /clientes | q, page, size |
| GET | /clientes/{id} | cliente e equipamentos |
| POST | /clientes | codigo, nome |
| PATCH | /clientes/{id} | versao, codigo e/ou nome |
| DELETE | /clientes/{id} | desativar |
| POST | /clientes/{id}/restaurar | — |
| POST | /clientes/{id}/equipamentos | tipo, sequencia, nome, dados |
| PATCH | /equipamentos/{id} | versao, nome e/ou dados |
| DELETE | /equipamentos/{id} | — |
| POST | /equipamentos/{id}/restaurar | — |
| GET/POST | /usuarios | POST: nome,email,perfil,senha |
| PATCH | /usuarios/{id} | nome,perfil,ativo (opcionais) |
| POST | /usuarios/{id}/reset-senha | senha |
| GET | /dashboard | contagens |
| GET | /auditoria | page |
| GET | /dispositivos | — |
| PATCH | /dispositivos/{id} | ativo |
| POST | /importacoes | multipart, campo files repetido |
| GET | /importacoes | histórico |
| GET | /importacoes/{id} | prévia |
| PATCH | /importacoes/{id}/itens/{codigo} | nome,equipamentos (item corrigido completo) |
| POST | /importacoes/{id}/confirmar | itens selecionados |
| POST | /importacoes/{id}/cancelar | — |
| GET | /sync/status | revisão |
| GET | /sync/snapshot | dispositivo (identificador local) |
| POST | /sync/confirmar | revisao,dispositivo |

Técnico só consulta clientes e sincroniza; demais rotas administrativas exigem GERENCIA. Os campos de equipamentos ficam em `dados`, por exemplo `{"tipo":"DVR_NVR","sequencia":1,"nome":"DVR 1","dados":{"ipInterno":"192.168.1.10","portaServidor":8000}}`.

### Importação
Um TXT por cliente, até 50 arquivos/clientes. Prévia dura uma hora e é invalidada por qualquer alteração de cadastro da empresa. O formato de lote único não é suportado. Marcadores DVR 1, DVR 2, Central 1 etc. são uma hipótese de implementação, a validar com arquivos reais. Linhas desconhecidas e seções repetidas ficam pendentes. IPs inválidos são detectados na comparação. Senhas com separador ` - ` exigem conferência. Corrija enviando o item completo pela rota PATCH; isso representa revisão humana. Confirme somente os itens e IDs de alteração escolhidos, exemplo fictício:

```json
{"itens":[{"codigo":"00042","alteracoes":["nome","DVR_NVR:1:portaHttp","CENTRAL_ALARME:1:novo"]}]}
```

Use exatamente os IDs retornados na prévia. Novo cliente é criado ao selecionar seu item; equipamentos novos precisam de seleção explícita. Não selecionar campos vazios nem equipamentos ausentes preserva dados. Repetir confirmação retorna status confirmado sem duplicar. Prévia cifrada é apagada ao confirmar/cancelar.

## Decisões e limitações
- JDBC parametrizado para novas tabelas, não herança JPA JOINED. Empresa original continua JPA. Dados específicos dos equipamentos e prévias ficam em JSON cifrado AES-GCM, não em tabelas separadas. Isso diverge da UML física proposta.
- Tokens Bearer opacos aleatórios, hash SHA-256 no banco, refresh rotativo; não JWT. BCrypt para senhas. Não há rate limit, MFA, OpenAPI/Swagger nem política de retenção automatizada. Não homologado para produção.
- Bloqueio de dispositivo verifica identificador informado no snapshot e confirmação, revoga sessões do usuário; não é identidade criptográfica de dispositivo e pode ser contornado com novo identificador. Necessita vinculação de sessão/dispositivo antes de produção.
- API snapshot não implementa IndexedDB, PIN, biometria, expiração offline ou auditoria offline; são tarefas do frontend. O login JS original ainda é simulado e requer integração, incluindo campo empresa. Não substitua frontend.
- Contrato de importação usa código e IDs de alteração textuais, não IDs numéricos do PDF. Histórico mantém metadados, não detalhes da prévia após encerramento. Auditoria registra ação e alvo, não diferenças por campo. Timestamps e demais campos do modelo físico não estão todos implementados.
- Teste isolado do parser executado com Java 21 sobre o exemplo fornecido: código e dois equipamentos identificados. Maven não pôde baixar sua distribuição neste ambiente, portanto compilação integral, testes JUnit, migrations, isolamento e testes HTTP ainda não foram executados. Valide localmente antes de substituir em uso real.
