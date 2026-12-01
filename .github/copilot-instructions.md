# Connect Ylon — Instruções permanentes de desenvolvimento

## 1. Contexto do projeto

Connect Ylon é um sistema multiempresa destinado a empresas de segurança eletrônica e monitoramento.

Seu objetivo é centralizar informações técnicas de clientes e equipamentos, aumentando a produtividade dos técnicos e reduzindo a dependência da central de monitoramento.

O sistema deve permitir consultas online e offline, garantindo segurança, integridade e disponibilidade dos dados.

## 2. Tecnologias do projeto

### Backend
- Java
- Spring Boot
- Spring Security
- Spring Data JPA
- JDBC
- Maven
- PostgreSQL
- Flyway

### Frontend
- HTML
- CSS
- JavaScript
- PWA
- Service Worker
- IndexedDB, quando aplicável

### Testes e automação
- JUnit
- Mockito
- MockMvc
- Testcontainers
- JaCoCo
- GitHub Actions
- Playwright

Respeite as versões definidas no pom.xml. Não atualize versões ou instale novas dependências sem justificar a necessidade e verificar a compatibilidade.

## 3. Estrutura do projeto

- backend/demo/ — Backend Spring Boot.
- frontend/ — Interfaces e recursos do frontend.
- .github/ — Instruções e automações do GitHub.
- manifest.webmanifest — Configuração da PWA.
- service-worker.js — Funcionamento da PWA e gerenciamento de cache.

Analise a estrutura existente antes de criar novos arquivos ou diretórios.

## 4. Regras de desenvolvimento

- Preserve a arquitetura existente.
- Siga os princípios SOLID, Clean Code, DRY e KISS.
- Evite complexidade desnecessária.
- Utilize nomes claros para classes, métodos e variáveis.
- Respeite os padrões de nomenclatura existentes.
- Adicione comentários em português quando forem úteis para compreender o código.
- Evite comentários redundantes.
- Priorize código reutilizável e de fácil manutenção.
- Separe responsabilidades entre controllers, services, repositories, models e configurações.
- Não duplique funcionalidades existentes.
- Não implemente funcionalidades fora do escopo solicitado.
- Não altere regras de negócio sem autorização.
- Não exclua arquivos sem justificar a necessidade.
- Apresente um plano antes de realizar alterações estruturais.

## 5. Regras de negócio

### Gerência

- Gerenciar clientes e equipamentos.
- Importar arquivos do Moni Software.
- Gerenciar usuários e dispositivos conforme as funcionalidades implementadas.
- Consultar históricos e informações administrativas.
- Realizar operações administrativas autorizadas.

### Técnicos

- Pesquisar clientes.
- Consultar informações técnicas.
- Consultar equipamentos.
- Utilizar os recursos de sincronização e funcionamento offline.
- Não realizar operações administrativas sem autorização.

### Equipamentos

Os tipos de equipamentos atualmente definidos são:

- DVR/NVR.
- Central de alarme.

Preserve os campos, validações e regras existentes para cada tipo de equipamento.

## 6. Segurança

A segurança é uma prioridade do Connect Ylon, pois o sistema armazena informações sensíveis de clientes e equipamentos de segurança eletrônica.

- Preserve a autenticação Bearer.
- Preserve o armazenamento de senhas com BCrypt.
- Preserve a criptografia AES-GCM.
- Preserve os mecanismos de expiração e renovação de tokens.
- Nunca armazene senhas de usuários em texto puro.
- Nunca exponha senhas, tokens ou chaves de criptografia.
- Utilize variáveis de ambiente para credenciais.
- Não registre informações sensíveis em logs.
- Não desative mecanismos de segurança para facilitar o desenvolvimento ou os testes.
- Valide todas as informações recebidas pelo backend.
- Respeite as permissões dos perfis GERENCIA e TECNICO.
- Garanta que operações administrativas sejam devidamente autorizadas.
- Não confie exclusivamente nas validações realizadas pelo frontend.
- Não exponha dados sensíveis em mensagens de erro.
- Identifique possíveis vulnerabilidades e apresente recomendações para correção.
- Não altere mecanismos de segurança sem autorização.

## 7. Arquitetura multiempresa

O Connect Ylon será comercializado para diferentes empresas.

- Garanta o isolamento dos dados entre empresas.
- Nenhuma empresa deve acessar informações de outra empresa.
- Valide a empresa vinculada ao usuário autenticado.
- Não confie em identificadores de empresa enviados pelo frontend como prova de autorização.
- Verifique o isolamento em consultas, cadastros, alterações e exclusões.
- Preserve os mecanismos de auditoria.
- Crie testes específicos para tentativas de acesso entre empresas.

## 8. Banco de dados

- Utilize PostgreSQL.
- Preserve o Flyway como ferramenta de gerenciamento de migrations.
- Nunca modifique migrations que já foram aplicadas.
- Crie novas migrations quando alterações estruturais forem necessárias.
- Preserve a integridade referencial.
- Utilize transações em operações críticas.
- Evite consultas desnecessárias.
- Utilize consultas parametrizadas.
- Preserve os mecanismos de versionamento e sincronização.
- Não execute comandos destrutivos sem autorização.
- Nunca utilize o banco de produção para testes.
- Nunca exclua dados reais para facilitar testes.

## 9. Importação Moni

- Preserve a estrutura de leitura dos arquivos TXT.
- Valide os dados extraídos antes de persistir.
- Identifique informações inválidas e inconsistentes.
- Preserve a separação entre extração, validação e persistência.
- Preserve o mecanismo de prévia da importação.
- Não confirme importações que contenham pendências impeditivas.
- Preserve a seleção individual das alterações.
- Evite cadastros duplicados.
- Preserve os dados existentes quando uma alteração não for selecionada.
- Garanta a integridade dos dados durante a importação.
- Utilize exclusivamente arquivos fictícios nos testes.
- Não leia ou exponha arquivos reais de clientes sem autorização.

## 10. PWA e funcionamento offline

- Preserve a capacidade de funcionamento offline.
- Preserve a estrutura existente do Service Worker.
- Garanta a integridade dos dados durante a sincronização.
- Não armazene informações sensíveis em cache sem proteção adequada.
- Respeite as permissões dos usuários também no funcionamento offline.
- Considere os riscos de dispositivos perdidos, bloqueados ou comprometidos.
- Evite duplicidade de dados durante a reconexão.
- Preserve a identidade visual existente.
- Mantenha a interface responsiva.
- Não altere o layout sem autorização.

## 11. Testes automatizados

### Regras gerais

- Preserve os testes existentes.
- Utilize JUnit para testes unitários.
- Utilize Mockito quando necessário.
- Utilize MockMvc para testes de integração da API.
- Utilize Testcontainers para isolamento do banco de testes, após aprovação da configuração.
- Utilize JaCoCo para relatórios de cobertura.
- Utilize Playwright para testes do frontend e da PWA.
- Utilize exclusivamente dados fictícios.
- Utilize chaves de criptografia exclusivas para testes.
- Garanta independência e repetibilidade entre os testes.
- Garanta que os testes nunca utilizem o banco de desenvolvimento ou produção.
- Execute as migrations existentes no ambiente isolado de testes.
- Evite dependência da ordem de execução dos testes.
- Teste cenários positivos, negativos e casos extremos.
- Utilize nomes de métodos que descrevam claramente o comportamento testado.
- Não remova testes que estejam falhando apenas para obter BUILD SUCCESS.
- Não altere resultados esperados sem justificar a mudança.
- Não utilize mocks para ocultar falhas reais de segurança.
- Não considere um teste aprovado sem executar e verificar seu resultado.

### Funcionalidades prioritárias

- Autenticação.
- Autorização.
- Login e logout.
- Renovação e expiração de tokens.
- Criptografia.
- Isolamento entre empresas.
- Cadastro de clientes.
- Cadastro de equipamentos.
- Validação de endereços IP.
- Validação de portas.
- Validação de máscaras de sub-rede.
- Importação Moni.
- Correção de pendências.
- Confirmação e cancelamento de importações.
- Sincronização.
- Gerenciamento de dispositivos.
- Funcionamento offline.
- Auditoria.

### Cobertura de código

- Priorize a qualidade dos testes em vez de apenas aumentar a porcentagem de cobertura.
- Priorize regras de negócio e mecanismos de segurança.
- Identifique funcionalidades críticas sem cobertura.
- Apresente relatórios de cobertura após a execução.
- Não invente resultados ou porcentagens.

## 12. Git e controle de versão

- Preserve o histórico do projeto.
- Trabalhe na branch de desenvolvimento atual.
- Não altere diretamente a branch main sem autorização.
- Não execute git push sem autorização.
- Não execute git reset --hard, git clean ou comandos destrutivos sem autorização.
- Não descarte alterações locais.
- Não sobrescreva alterações realizadas pelo desenvolvedor.
- Respeite o arquivo .gitignore.
- Nunca adicione credenciais, arquivos .env ou dados reais de clientes ao Git.
- Revise os arquivos modificados antes de realizar commits.
- Utilize mensagens de commit claras e objetivas.

## 13. Integração contínua — CI

Ao configurar o GitHub Actions:

- Execute os testes automaticamente em pushes e pull requests, conforme a configuração aprovada.
- Utilize ambientes isolados.
- Não utilize credenciais de produção.
- Não exponha informações sensíveis nos logs.
- Gere relatórios de testes e cobertura.
- Sinalize falhas de compilação e testes.
- Não configure deploy automático sem autorização.
- Não ignore falhas para aprovar o pipeline.

## 14. Fluxo obrigatório de trabalho

Antes de implementar uma tarefa:

1. Analise os arquivos relacionados.
2. Identifique dependências e possíveis impactos.
3. Apresente um plano de implementação.
4. Informe os arquivos que serão criados, modificados ou excluídos.
5. Informe os riscos identificados.
6. Aguarde aprovação para alterações estruturais ou críticas.

Durante a implementação:

1. Respeite o escopo aprovado.
2. Preserve as funcionalidades existentes.
3. Implemente alterações de forma organizada.
4. Valide o código.
5. Execute os testes relacionados.
6. Investigue e corrija falhas dentro do escopo autorizado.

Após a implementação:

1. Apresente um resumo das alterações.
2. Liste os arquivos criados, modificados ou excluídos.
3. Informe os comandos executados.
4. Apresente os resultados reais dos testes.
5. Informe problemas encontrados.
6. Informe riscos e limitações.
7. Sugira os próximos passos.
8. Aguarde autorização antes de iniciar outra etapa.

## 15. Comunicação e aprendizado

O desenvolvedor está em processo de aprendizado e deseja compreender as decisões técnicas do projeto.

- Responda sempre em português brasileiro.
- Utilize explicações claras e objetivas.
- Explique as decisões de arquitetura.
- Explique a finalidade das novas dependências.
- Explique códigos complexos quando necessário.
- Apresente comandos compatíveis com Windows PowerShell.
- Não presuma que uma ferramenta esteja instalada.
- Informe os pré-requisitos antes de executar comandos.
- Diferencie funcionalidades implementadas de funcionalidades planejadas.
- Não invente resultados de testes.
- Não afirme que uma implementação funciona sem evidências.
- Solicite esclarecimentos quando uma decisão importante não estiver definida.

## 16. Princípio fundamental

Priorize segurança, integridade dos dados, qualidade do código, manutenção e escalabilidade.

O objetivo não é apenas fazer o Connect Ylon funcionar, mas construir um sistema profissional, seguro, confiável e preparado para ser comercializado para diferentes empresas.