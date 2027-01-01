# Connect Ylon V6.2.4 — abertura noturna e transições

Atualização incremental para a V6.2.2 validada (ou para quem já aplicou o
candidato V6.2.3). O ZIP contém exclusivamente os arquivos alterados/novos.

## O que muda

- **PWA técnico, nova abertura:** fundo #0B1533, símbolo e letreiro originais
  em azul e amarelo, composição estática conforme a prévia aprovada.
  Após o fluxo existente resolver a sessão, a marca sobe discretamente
  e a camada de abertura dissolve em 720 ms sobre a tela legítima.
- **PWA técnico, reload:** continua usando exatamente o SVG Conexão
  de V6.2.2, em fundo claro, até a decisão de acesso.
- **Gerência:** a primeira entrada no painel por aba/login apresenta a abertura
  noturna; um recarregamento real (F5/CTRL+R) de qualquer uma das seis
  páginas do painel usa o mesmo SVG Conexão. Links internos comuns
  não reiniciam a abertura. O login continua com seu layout existente.
- O painel inicia as consultas no mesmo momento de antes, e a saída começa
  quando elas terminam. Se alguma consulta ficar pendente por mais de
  12 segundos, a camada visual do painel sai para não bloquear a interface,
  **somente se o perfil local for permitido**; as consultas seguem seu fluxo
  original. Nenhum temporizador libera a sessão técnica ou o cofre.
- Não existe duração mínima de exibição. Em conexões rápidas a animação
  pode terminar antes de completar um ciclo. Movimento reduzido é respeitado.
- O manifesto usa fundo noturno e PNGs equivalentes do símbolo do app. O Chrome/
  Android controla a splash **nativa** anterior ao HTML; sua geometria, duração
  e atualização podem variar. O letreiro completo aparece na abertura web.
  A identidade de instalação permanece a mesma.
- Cache estático v42 com 59 recursos. Nenhum dado de cliente foi adicionado
  ao cache. O SVG Conexão, o cofre, a autenticação, a API, a lógica do
  handoff no service worker e o backend são idênticos aos da V6.2.2.

## 1. Instalar e validar localmente

No PowerShell:

```powershell
cd "$HOME\OneDrive\Desktop\Connect Ylon Projeto"
git branch --show-current
git status --short
```

Confirme a branch **feature/deploy-homologacao** e que não há alterações
locais importantes nos arquivos listados abaixo. Faça backup de alterações
próprias antes de substituir. Extraia o ZIP na raiz do projeto
(não dentro de uma nova subpasta) e confirme a substituição.

```powershell
node --test testes/*.test.cjs
$env:CONNECT_YLON_API_URL="https://connectyloncommits-production.up.railway.app/api/v1"
node build-homologacao.cjs
git status --short
```

Esperado: **79 testes aprovados** e **BUILD HOMOLOGACAO OK**.
O script de build pertence ao seu projeto Windows; não está nesta cópia
de desenvolvimento, por isso o build de homologação deve ser executado aí.

## 2. Publicar só depois de validar

O comando abaixo inclui explicitamente apenas os arquivos da atualização,
sem adicionar arquivos estranhos ou segredos.

```powershell
git add -- LEIA-ME_V6.2.4_ABERTURA_TRANSICAO.md frontend/assets/audit-page.js frontend/assets/clients-page.js frontend/assets/css/startup.css frontend/assets/dashboard-page.js frontend/assets/img/connect-ylon-night-192.png frontend/assets/img/connect-ylon-night-512.png frontend/assets/img/connect-ylon-opening.svg frontend/assets/login.js frontend/assets/manage-clients.js frontend/assets/startup.js frontend/assets/technician-app.js frontend/assets/text-client-page.js frontend/assets/users-page.js frontend/index.html frontend/pages/auditoria.html frontend/pages/cliente.html frontend/pages/dados-cliente.html frontend/pages/gerencia.html frontend/pages/tecnico.html frontend/pages/usuario.html manifest.webmanifest service-worker.js testes/abertura-transicao.test.cjs testes/referencia-visual.test.cjs testes/sessao-reload.test.cjs
git diff --cached --stat
git commit -m "style: abertura e transicoes Connect Ylon V6.2.4"
git push origin feature/deploy-homologacao
```

## 3. Testes reais após Ready na Vercel

1. **Gerência:** abra o painel numa nova aba, faça login, confira a abertura
   noturna e a saída para o dashboard. Pressione F5 no Dashboard, Clientes,
   Gerenciar cadastros, Auditoria, Usuários e Dados do cliente. Confirme
   as correntes animadas e que a página continua na rota correta.
2. Navegue entre páginas pelo menu: não deve haver abertura completa
   repetida em cada clique. Saia e entre novamente. Confira os perfis.
3. **Redmi/PWA:** abra online para que o novo cache seja instalado. Feche
   o app sem clicar em Sair e abra novamente pelo ícone. Confira a abertura
   noturna e a transição. Recarregue online: deve aparecer Conexão, sem
   piscar o login quando a sessão está válida.
4. Teste o modo avião com a cópia offline desbloqueada: consulte um cliente,
   recarregue e confirme que o acesso temporário continua válido pelas
   mesmas regras anteriores. Bloqueie ou saia explicitamente e confirme
   que o app exige o desbloqueio/login quando apropriado. Volte online
   e sincronize a fila.
5. Se o Chrome ainda apresentar a splash nativa anterior, mantenha o app
   online e aguarde a atualização do manifesto/WebAPK. **Não limpe os
   dados, não apague o cofre e não desinstale o PWA** só para atualizar a aparência.

## Validação efetuada

79/79 testes Node aprovados; todos os 59 recursos estáticos presentes;
SVG e PNGs validados; sintaxe JavaScript verificada. A validação visual
final precisa ser feita no Chrome/Redmi e no painel publicado: os vídeos
aprovados eram prévias, não uma captura de execução do PWA instalado.
