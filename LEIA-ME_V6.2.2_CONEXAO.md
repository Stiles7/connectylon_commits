# Connect Ylon V6.2.2 — animação Conexão

Aplicar sobre a V6.2.1. Esta atualização substitui somente o visual de
carregamento: o ícone original azul e amarelo se separa e se encaixa.
O ciclo de 1,65 segundo se repete enquanto o sistema prepara a sessão,
sem atrasar artificialmente a abertura. O recurso é local e entra no
cache offline. Se o usuário preferir movimento reduzido, o símbolo
permanece estático. A mensagem de estado continua disponível para
leitores de tela, mas não aparece visualmente.

Nenhuma modificação no JavaScript da sessão, no cofre, na criptografia,
na biometria, no backend ou no banco de dados.

## Instalação
Extraia este ZIP na raiz de seu projeto, na branch
feature/deploy-homologacao, e confirme a substituição dos arquivos.
Não apague a cópia offline nem desinstale o aplicativo.

PowerShell:
```powershell
git status --short
node --test testes/*.test.cjs
$env:CONNECT_YLON_API_URL="https://connectyloncommits-production.up.railway.app/api/v1"
node build-homologacao.cjs
```

Esperado: 70 testes aprovados e BUILD HOMOLOGACAO OK.
Depois de conferir os resultados:
```powershell
git add frontend/pages/tecnico.html frontend/assets/technician-app.css frontend/assets/img/connect-ylon-loading.svg service-worker.js testes/referencia-visual.test.cjs LEIA-ME_V6.2.2_CONEXAO.md
git diff --cached --stat
git commit -m "style: anima simbolo na abertura V6.2.2"
git push origin feature/deploy-homologacao
```

Aguarde Ready na Vercel. Abra o PWA online para atualizar o cache.
Recarregue online e offline, confirmando que o login não pisca e que
a biometria, consulta e sincronização continuam normais. É possível
que a abertura termine antes do ciclo de animação, como desejado:
o desempenho não depende da duração da animação.

Validação: todos os 70 testes Node aprovados e os 54 recursos do cache
verificados. O SVG conserva os traços, máscaras e cores do ícone
original. A prévia visual é uma representação do ciclo completo;
a animação CSS no navegador e no Redmi ainda precisa de validação.
