# Connect Ylon V6.2 — candidata para homologação

Pacote incremental baseado nos arquivos da V6.1. Substitua somente os arquivos incluídos neste ZIP. Nada é alterado no backend, no banco, na chave `DATA_KEY`, no manifesto, na configuração da Vercel ou no script `build-homologacao.cjs` já criado na sua branch. Não é necessário importar banco nem apagar dados locais.

## Alterações

- **Recarregar online:** com sessão técnica válida, o painel técnico abre para consultas online sem forçar o formulário da frase-senha se a cópia offline estiver fechada. Nesse caso, o painel informa que a cópia está bloqueada e disponibiliza o botão de desbloqueio para continuar a sincronização e liberar consultas offline. A primeira configuração do cofre ainda requer autorização.
- **Recarregar offline:** quando o cofre está aberto e válido, a página pode repassar uma `CryptoKey` AES-GCM não exportável ao service worker em RAM. Uma capacidade aleatória descartável fica em `sessionStorage`. A recuperação é feita apenas em navegação do tipo `reload`, por até 15 segundos, limitada pelo prazo de inatividade, com a versão exata do registro cifrado e uso único. A antiga página apaga sua referência à chave. Se o worker foi encerrado, a mensagem não chegou antes do recarregamento, a versão do registro mudou, havia sincronização em andamento, a aba foi fechada, a autorização expirou ou o navegador não oferece o mecanismo, o desbloqueio normal continua necessário. Não há garantia de recuperação silenciosa em todos os navegadores/PWAs.
- **Segundo plano:** tolerância de 10 segundos para alternar rapidamente entre telas, ocultando as informações da interface enquanto estiver em segundo plano. Bloqueio local depois desse prazo, aos 5 minutos de inatividade, ao bloquear manualmente ou ao sair. Os prazos dependem do navegador e do relógio do dispositivo; eventos do navegador podem ser suspensos em segundo plano. Uma cópia vencida ou bloqueada não pode ser restaurada pelo mecanismo temporário. A volta pelo cache de navegação também requer desbloqueio quando o cofre foi bloqueado.
- **Biometria/PIN:** cadastro WebAuthn agora pede credencial descobrível (`residentKey: required`), configuração utilizada por provedores de passkeys em Android. Uma sondagem negativa do autenticador não oculta a tentativa explícita se as APIs WebAuthn estiverem presentes. O diálogo de migração inicia antes da requisição de identidade ao servidor; a troca do cofre continua exigindo confirmação dessa identidade. Um resultado ausente de PRF durante o cadastro só é aceito se uma afirmação real devolver uma PRF de 32 bytes, com a credencial correspondente e a flag de verificação do usuário. Autenticador explicitamente cross-platform é recusado. Se o campo de attachment estiver ausente, a seleção de plataforma solicitada ao navegador no cadastro permanece obrigatória, juntamente com as demais verificações. Mensagens de falha de autorização/compatibilidade são mais claras. Se a migração falhar, a frase-senha anterior e a fila permanecem disponíveis. As passkeys descobríveis podem ser sincronizadas pelo provedor; não são uma garantia de chave ligada ao hardware. Não foi possível testar a compatibilidade PRF no Redmi Note 13 ou o diálogo nativo de Android; a mudança é uma candidata para teste, não garantia de suporte.

A frase-senha, os dados dos clientes e a chave de descriptografia não são gravados em texto puro pelo novo fluxo. O worker não grava chaves em nenhum armazenamento persistente. O token descartável de handoff não é uma chave e não funciona sem a referência em RAM do worker. Ainda existe o risco normal de código malicioso executado na mesma origem, de navegador/dispositivo comprometido ou de estados restaurados pelo navegador. A V6.2 não é um cofre nativo Android. Não utilize dados reais durante a homologação.

## Instalação no Windows

1. Na raiz do projeto, confira a branch e o estado do Git. Preserve a tag v6.1 e o commit atual como ponto de retorno.
   ```powershell
   cd "$HOME\OneDrive\Desktop\Connect Ylon Projeto"
   git branch --show-current
   git status --short
   git log -1 --oneline
   ```
   Use `feature/deploy-homologacao` para atualizar o ambiente de testes. Se houver alterações locais nos mesmos arquivos, compare antes de substituí-los. Não faça merge para `main`.
2. Extraia o conteúdo do ZIP diretamente na raiz, mantendo os subdiretórios `frontend/assets` e `testes`, e substitua os arquivos correspondentes. Não substitua o projeto inteiro nem apague arquivos não incluídos.
3. Rode os testes (Node):
   ```powershell
   node --test testes/*.test.cjs
   ```
   Esperado: 64 aprovados, 0 falhas, se a base for a V6.1 com os testes anteriores.
4. Teste o build específico de homologação sem editar `api-config.js`:
   ```powershell
   $env:CONNECT_YLON_API_URL = "https://connectyloncommits-production.up.railway.app/api/v1"
   node build-homologacao.cjs
   ```
   Esperado: `BUILD HOMOLOGACAO OK`. A Vercel usa a variável configurada no próprio projeto; mantenha o domínio e o CORS já definidos na Railway.
5. Se os testes e o build passarem, faça o commit dos arquivos explicitamente:
   ```powershell
   git add frontend/assets/offline-vault.js frontend/assets/technician-app.js frontend/assets/technician-app.css service-worker.js testes/offline-vault.test.cjs testes/referencia-visual.test.cjs testes/sessao-reload.test.cjs LEIA-ME_V6.2_SESSAO.md
   git diff --cached --stat
   git commit -m "fix: melhora sessao offline e compatibilidade WebAuthn V6.2"
   git push origin feature/deploy-homologacao
   ```
   Não use `git add .` para evitar incluir arquivos não rastreados. Aguarde a Vercel ficar Ready na branch correta; o backend continua usando seu banco e suas variáveis. Dependendo da configuração de gatilhos, a Railway pode reimplantar o backend sem mudanças de código.

## Teste no Redmi Note 13

Use somente a empresa, usuário e cliente fictícios definidos para a homologação. Mantenha a origem `https://connectylon-homologacao.vercel.app` e o PWA instalado. Não limpe o cache ou IndexedDB: isso perderia consultas ainda não sincronizadas. A Vercel altera a versão de cache no build. Abra online e atualize duas vezes para que o novo service worker seja carregado. Na primeira abertura após a troca, o cofre pode pedir a frase-senha uma vez.

1. Online: entre como técnico, desbloqueie a cópia e pesquise `99001`. Recarregue imediatamente sem sair. Se a entrega temporária for concluída, a cópia deve continuar aberta. Se não for, uma sessão online ainda válida permite consultar o servidor sem a frase-senha; é preciso desbloquear manualmente para retomar a sincronização do cofre.
2. Offline: com a cópia aberta e sincronizada, ative modo avião e desative Wi-Fi. Volte rapidamente ao app e, se o bloqueio de segundo plano tiver ocorrido, desbloqueie manualmente. Pesquise e abra `99001`. Recarregue imediatamente. Observe se continua desbloqueado; se o worker não estiver disponível, use `Desbloquear acesso offline`. Anote se o cliente e as consultas pendentes foram preservados.
3. Teste o bloqueio explícito: toque em `Bloquear acesso`. Recarregue e confirme que a autorização é exigida. Em outro teste, deixe o aparelho sem interação por cinco minutos ou mude de app por mais de dez segundos, retorne e confirme bloqueio. Não clique em `Sair` até conferir o envio da fila offline.
4. Reconecte; se a sessão online não existir, faça login e desbloqueie. Confira o envio das consultas pendentes e a auditoria `Consulta de cliente offline` no painel da gerência. Cadastre um segundo cliente fictício no computador, aguarde até cerca de 60 segundos com o app desbloqueado, aberto e online e confira se chegou ao Redmi.
5. Biometria/PIN: com a cópia de frase-senha desbloqueada e conectado, toque em `Usar biometria/PIN do aparelho`. Verifique se o Chrome e o gerenciador de chaves de acesso estão atualizados, se o aparelho tem bloqueio de tela e se o diálogo nativo aparece. Confirme no próprio aparelho, sem fornecer a digital/PIN a um formulário do app. A PRF precisa funcionar realmente; um autenticador sem PRF será recusado. Se falhar, anote a mensagem, modelo exato/versão do Android e Chrome. Não apague a cópia local. Se funcionar, faça teste offline fechando e reabrindo o app para validar que a credencial também consegue devolver PRF sem rede. Se o provedor deixar de funcionar offline após a migração, não haverá frase-senha para a cópia convertida (comportamento da V6.1); volte online e confirme o envio da fila antes de recriar qualquer cópia. Não apague cópias com consultas pendentes.
6. Por último, confirme que `Sair` bloqueia o cofre até novo acesso online e que os endpoints administrativos continuam recusando o técnico.

## Verificação desta entrega

Foram aprovados 64 testes Node (52 anteriores e 12 verificações adicionais), usando WebCrypto real, IndexedDB/WebAuthn/DOM/service worker simulados. Cobertura adicional: handoff de uso único, expiração/revogação, versão concorrente, navegação nova, saída, restrição de página do worker, persistência da fila, PRF real obrigatória, sessão online sem prompt, ocultação e bloqueio. Verificação sintática JavaScript e lista de 53 recursos estáticos sem arquivos faltantes na base. O Chromium de execução local não estava disponível; não houve ensaio ponta a ponta em navegador real nem no Android. O teste no seu aparelho é o critério de homologação. Não publique como versão final sem conferir esses resultados.

Referências técnicas: MDN — Web Authentication extensions (`prf`), MDN — ServiceWorkerGlobalScope (ciclo de vida), Google Developers — Implement passkeys with form autofill (credenciais descobríveis de plataforma).
