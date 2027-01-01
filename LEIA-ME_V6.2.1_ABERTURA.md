# Connect Ylon V6.2.1 — correção visual da abertura

Aplicar sobre a V6.2 já homologada. O formulário de login ficava visível no
HTML antes de o JavaScript recuperar a sessão. A abertura começa agora com
a logo, um indicador de carregamento e a mensagem "Preparando acesso...".
Não há tempo mínimo artificial de carregamento. Depois da verificação,
o aplicativo mostra a tela de início, login ou desbloqueio, conforme o
resultado. Se a sessão online precisar ser validada, a tela inicial aguarda
a resposta do servidor.

A correção não modifica o cofre offline, a criptografia, o WebAuthn,
a duração das sessões, a auditoria ou o backend. O cache estático passa
para v39, preservando os dados do IndexedDB.

## Instalação

1. Na raiz do Connect Ylon, confirme que a branch é feature/deploy-homologacao.
2. Extraia o ZIP nessa raiz e confirme a substituição dos arquivos.
   Não substitua o projeto inteiro. Não limpe os dados do PWA.
3. No PowerShell:

```powershell
git status --short
node --test testes/*.test.cjs
$env:CONNECT_YLON_API_URL="https://connectyloncommits-production.up.railway.app/api/v1"
node build-homologacao.cjs
```

Esperado: 69 testes aprovados e BUILD HOMOLOGACAO OK.

Após conferir:

```powershell
git add frontend/pages/tecnico.html frontend/assets/technician-app.css frontend/assets/technician-app.js service-worker.js testes/referencia-visual.test.cjs testes/sessao-reload.test.cjs LEIA-ME_V6.2.1_ABERTURA.md
git diff --cached --stat
git commit -m "fix: evita flash de login ao restaurar sessao V6.2.1"
git push origin feature/deploy-homologacao
```

Aguarde o novo deploy Ready na Vercel. Se o Railway redeployar, aguarde Online.
Nenhuma variável de ambiente precisa mudar.

## Testes no celular

1. Abra o PWA online e recarregue até a nova versão ser instalada.
2. Com a sessão ativa, recarregue online: logo/carregamento -> início,
   sem piscar o login.
3. Com o cofre aberto, ative o modo avião e recarregue imediatamente:
   logo/carregamento -> início se a concessão temporária continuar válida.
   Se ela não puder ser restaurada, deve aparecer o desbloqueio legítimo.
4. Feche o PWA sem sair da conta; reabra offline, desbloqueie e consulte.
5. Reconecte; confirme o envio da auditoria. Saia da conta e confirme
   que o novo login online continua necessário.

Não desinstale o PWA nem apague a cópia local. Uma atualização do service
worker pode invalidar uma concessão temporária em memória; nesse caso,
desbloqueie normalmente uma vez.

Validação no ambiente de desenvolvimento: 69/69 testes Node aprovados,
incluindo cinco novos cenários de inicialização; 53 caminhos estáticos
existentes. Abertura no navegador real e no Redmi ainda não validada
nesta revisão, pois não havia executável Chromium funcional neste ambiente.
O build de homologação deve ser executado no projeto do usuário: os
arquivos de deploy locais não são incluídos nem modificados neste ZIP.
