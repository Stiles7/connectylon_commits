# Connect Ylon — backend

Backend do Connect Ylon em evolução para o MVP. Ainda requer homologação operacional antes de receber dados reais. Preserva Java 27, Spring Boot 4.2.0 e o histórico Flyway: V1, V2 e V3 não devem ser modificadas depois de aplicadas. Novas alterações estruturais devem usar migrations aditivas. Não use `flyway clean` ou `repair` para contornar divergências.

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

## API e integração do frontend

O prefixo é `/api/v1`; `/api/health` permanece público. A autenticação usa Bearer Token e a empresa é determinada pela sessão autenticada. A documentação completa de endpoints, perfis, parâmetros, corpos, respostas, erros e exemplos fictícios está em [API.md](./API.md).

## Testes automatizados do backend

Execute os comandos na pasta `backend/demo`, com JDK 27 e Maven Wrapper 3.9.11:

```powershell
.\mvnw.cmd test
.\mvnw.cmd -Pintegration-tests verify
```

`test` executa somente os testes unitários e não requer Docker. O perfil `integration-tests` executa os testes unitários e, nas fases Maven `integration-test` e `verify`, os testes `*IT.java` com PostgreSQL temporário `postgres:17.12-alpine3.24`. O Docker Engine precisa estar ativo. O Testcontainers usa porta dinâmica e o Spring encerra o container ao fechar o contexto de teste.

As conexões do perfil `test` são fornecidas pelo `@ServiceConnection`; se essa configuração não for carregada, a URL com domínio reservado `.invalid` falha em vez de recorrer ao PostgreSQL local. O Failsafe exclui as variáveis configuradas de banco, Flyway, bootstrap e configuração Spring do ambiente herdado do Maven e sobrescreve `DATA_KEY` no processo de testes com uma chave fictícia. Não é necessário configurar manualmente a chave. O usuário e a senha usados dentro do container também são fictícios.

### Importação
Um TXT por cliente, até 50 arquivos/clientes. Prévia dura uma hora e é invalidada por qualquer alteração de cadastro da empresa. O formato de lote único não é suportado. Marcadores DVR 1, DVR 2, Central 1 etc. são uma hipótese de implementação, a validar com arquivos reais. Linhas desconhecidas e seções repetidas ficam pendentes. IPs inválidos são detectados na comparação. Senhas com separador ` - ` exigem conferência. Corrija enviando o item completo pela rota PATCH; isso representa revisão humana. Confirme somente os itens e IDs de alteração escolhidos, exemplo fictício:

```json
{"itens":[{"codigo":"00042","alteracoes":["nome","DVR_NVR:1:portaHttp","CENTRAL_ALARME:1:novo"]}]}
```

Use exatamente os IDs retornados na prévia. Novo cliente é criado ao selecionar seu item; equipamentos novos precisam de seleção explícita. Não selecionar campos vazios nem equipamentos ausentes preserva dados. Repetir confirmação retorna status confirmado sem duplicar. Prévia cifrada é apagada ao confirmar/cancelar.

## Decisões e limitações
- JDBC parametrizado para novas tabelas, não herança JPA JOINED. Empresa original continua JPA. Dados específicos dos equipamentos e prévias ficam em JSON cifrado AES-GCM, não em tabelas separadas. Isso diverge da UML física proposta.
- Tokens Bearer são opacos e aleatórios; somente hashes são armazenados. Refresh é rotativo e senhas usam BCrypt. O rate limit usa PostgreSQL compartilhado e fingerprints HMAC; tentativas distribuídas são auditadas, sem bloqueio global de conta. MFA, OpenAPI/Swagger e retenção automatizada de auditoria continuam pendentes.
- O identificador de dispositivo é fornecido pelo cliente, não é uma identidade criptográfica do aparelho. Bloqueá-lo revoga as sessões do usuário, mas não impede que um cliente comprometido tente cadastrar outro identificador. Uma vinculação forte entre sessão e dispositivo precisa ser planejada antes de tratá-la como proteção contra furto do aparelho.
- O snapshot é completo e não incremental; IndexedDB, proteção local e sincronização offline pertencem à etapa de frontend/PWA. O frontend consulta clientes online sob demanda e não solicita o snapshot completo, que contém credenciais de equipamentos; a sincronização offline permanece pendente.
- A importação preserva o parser conservador: arquivos TXT individuais, até 50 por lote. Linhas desconhecidas, ambiguidades e dados inválidos geram pendências; alterações precisam de seleção explícita. A auditoria registra ação e alvo, não diferenças por campo.
- A criptografia AES-GCM atual não usa AAD por tenant/registro. Nenhuma alteração de formato ou chave foi feita; versionamento, AAD e migração compatível exigem planejamento e autorização próprios.
