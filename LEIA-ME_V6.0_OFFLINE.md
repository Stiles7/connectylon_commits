# Connect Ylon V6.0 — candidato de homologação offline

Base: V5.2 do pacote anterior + CadastroController V5.3 com pesquisa sem acentos.
Somente arquivos modificados ou novos. Preserve application.properties, .env, as migrações V1–V5, banco e demais arquivos.
A versão começa como candidata, não como versão de produção.

## Instalar no Windows

1. Pare o backend e o Live Server. Confirme que a tag v5.3 está no Git.
2. Crie uma branch separada na raiz: `git switch -c feature/offline-sync`.
   Se ela já existe, use `git switch feature/offline-sync`.
3. Extraia este ZIP e copie seu conteúdo para a raiz do projeto, preservando os caminhos.
   Revise `git diff --stat` e `git diff` antes de iniciar.
4. Faça backup do banco de homologação com pg_dump compatível com PostgreSQL 19.
5. Execute na raiz, em PowerShell:
   ```powershell
   cd backend\demo
   .\mvnw.cmd test
   .\mvnw.cmd spring-boot:run
   ```
   Use as mesmas variáveis de ambiente do seu backend. Flyway deve aplicar V6.
   Se falhar, pare e compartilhe o erro; não apague nem altere migrações aplicadas.
6. No outro terminal, confirme: `Invoke-RestMethod http://localhost:8080/api/health`.
7. Inicie o Live Server no endereço habitual. Com conexão, abra o técnico e recarregue a página duas vezes
   para aguardar o novo service worker. Não limpe os dados do site se já tiver consultas offline pendentes.
   A origem (protocolo, host, porta) precisa ser a mesma durante todos os testes.

## Homologação com dados fictícios

- Entre como técnico; confirme que busca por clinica e código funciona online.
- Na tela inicial clique Ativar acesso offline; crie uma frase-senha exclusiva de 12–128 caracteres.
- Confirme quantidade de clientes, revisão e última sincronização. O download inclui somente clientes ativos
  da empresa e equipamentos ativos. Use Chrome/Edge em localhost ou HTTPS.
- Com DevTools > Network, selecione Offline (ou desligue a conexão). Pesquise clinica e 99005 e abra dados.
  Confirme que a consulta pendente é exibida na tela inicial ao voltar.
- Ainda offline, recarregue a página. Desbloqueie com a frase-senha; teste uma frase incorreta e a correta.
- Volte a conexão. Se a sessão online ainda existir, a sincronização tenta enviar os registros e verificar revisão.
  Se não existir, entre online com a mesma conta, clique Desbloquear cópia offline e informe a frase-senha.
- Em Auditoria, verifique Consulta de cliente offline, nome do técnico, cliente e data de recebimento.
  O detalhe inclui o horário informado pelo dispositivo, que não é o horário oficial do servidor.
- Repita Verificar atualização: os eventos já confirmados não devem aparecer novamente.
- No modo online, altere um cliente na gerência; no app desbloqueado, verifique atualização e teste offline.
- Bloquear acesso, Sair, fechar ou ocultar a tela devem remover a cópia decifrada da interface; a cópia
  criptografada continua no navegador. A opção Apagar cópia local é irreversível e perde eventos pendentes
  (há uma confirmação). Não use em dados reais sem enviar os eventos.
- A cópia usa aviso em 3 dias, bloqueio em 7 dias da última validação online e bloqueio após 5 minutos
  sem interação (verificado a cada 30 s). A sincronização automática verifica a cada 5 minutos na tela inicial
  quando desbloqueada e conectada, e ao voltar a conexão. Não altera dados do servidor.

## Segurança e limitações

- IndexedDB contém apenas ciphertext AES-GCM, IV aleatório, salt e identificador de versão; a chave
  não exportável é derivada da frase-senha com PBKDF2-SHA256, 600.000 iterações.
- A frase-senha é diferente da senha da conta. Não há recuperação offline: esquecer exige apagar a cópia.
- Um cofre por origem/perfil de navegador; operações concorrentes detectam conflito para não perder eventos.
- O acesso só é revogável remotamente quando o aparelho volta à rede. A janela de 7 dias e o horário
  offline dependem do relógio local; não são invioláveis contra manipulação do dispositivo.
- A criptografia em repouso não protege contra malware, XSS ou um aparelho comprometido enquanto desbloqueado.
  A auditoria offline é enviada pelo cliente e não constitui prova inviolável; não usar como trilha forense.
- Os dados técnicos incluem senhas. Não use dados reais até validar HTTPS, política de revogação, backups,
  dispositivos autorizados e o armazenamento local em cada navegador.
- Cache do service worker somente shell estático; API continua com no-store.
- No browser, dados locais podem ser removidos pelo usuário/sistema, inclusive fila ainda não enviada.
- Os 48 testes JavaScript passaram (WebCrypto real em Node com IndexedDB simulado), inclusive os 44 anteriores.
  Teste Java de integração acrescentado em SincronizacaoIT, não executado neste ambiente (sem Maven/Java 27).
  Chromium estava sem executável funcional, portanto não foi possível validar a PWA real neste ambiente.
  Execute homologação manual antes de publicar.

## Testes

Na raiz com Node instalado: `node --test testes/*.test.cjs`
Backend: `cd backend\demo; .\mvnw.cmd test`. Se Docker/Testcontainers estiver configurado
conforme o projeto, execute `.\mvnw.cmd verify` para os testes de integração.

Não execute `git push` nem crie uma tag V6.0 antes de validar.
