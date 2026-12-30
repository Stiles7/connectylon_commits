# Connect Ylon V6.1 — candidato (biometria/PIN e atualização automática)

Atualização incremental sobre V6.0 homologada localmente. Não modifica Java, banco, migrações ou configurações.
Faça commit local da V6.0, extraia o ZIP na raiz e preserve o mesmo endereço do Live Server e perfil de navegador.
Não limpe IndexedDB nem dados do site: a cópia existente será convertida no próprio navegador.

## Ativar e testar

1. Deixe o backend V6.0 ativo. Abra o frontend no mesmo endereço que utilizou para a V6.0.
2. Recarregue online duas vezes para o service worker instalar o shell v37.
3. Entre como técnico e desbloqueie a frase-senha antiga (uma última vez).
4. Na tela inicial clique "Usar biometria/PIN do aparelho". Confirme no diálogo nativo.
   Em uma nova instalação, o login leva à ativação, que baixa os clientes após confirmar.
   Caso o botão não apareça ou haja erro PRF, o navegador/dispositivo não oferece os recursos exigidos.
   Não apague a cópia anterior. A frase-senha permanece como alternativa.
5. Confira a quantidade de clientes e consultas pendentes.
6. Simule offline no DevTools, recarregue e clique "Desbloquear com biometria/PIN".
   O navegador deve exibir uma confirmação nativa sem pedir a senha do Connect Ylon.
7. Pesquise "clinica", abra um cliente, reative a rede e confira o envio de auditoria.
8. Com o app aberto, desbloqueado e conectado, cadastre um cliente fictício na Gerência (ou outro dispositivo/aba).
   Volte e desbloqueie se necessário: o aplicativo sincroniza na abertura/desbloqueio, reconexão e a cada
   aproximadamente 60 segundos enquanto a tela técnica estiver aberta. Confira nova revisão/quantidade.
9. Teste Sair: a autorização local deve ficar bloqueada até novo login online; dados e fila são preservados.
10. Feche o aplicativo, desconecte, reabra e teste o desbloqueio do aparelho.

## Segurança

- WebAuthn com autenticador de plataforma, verificação obrigatória do usuário e extensão PRF.
  A PRF deriva uma chave AES-256-GCM não exportável mediante HKDF; a biometria ou PIN permanece no aparelho.
  Exige suporte real a PRF, não apenas disponibilidade de biometria.
- Cadastro de credencial e desbloqueio podem gerar dois diálogos nativos na primeira ativação.
  Se o navegador não oferecer a PRF, cancelar ou houver erro, o cofre da V6.0 não é substituído durante migração.
- Sessão técnica persistente cifrada junto à cópia de dados (somente cofre WebAuthn). Ao bloquear,
  o código remove a sessão técnica do armazenamento temporário; ao desbloquear, restaura e valida online
  quando possível. Sessão revogada ou refresh expirado exige novo login.
- Usa o mesmo cache local V6.0; uma vez convertida a cópia, NÃO volte para o frontend V6.0 para acessar
  esse cofre: a frase-senha antiga não poderá mais abrir a cópia convertida.
- Mantém aviso aos 3 dias, bloqueio aos 7 dias de última validação online e 5 minutos sem atividade;
  ao ocultar a tela com cofre aberto, aplica bloqueio. Os prazos dependem do relógio local.
- O identificador da credencial e salt são metadados; o segredo PRF não é gravado. A saída com cofre
  fechado marca a cópia bloqueada no armazenamento local; não é proteção inviolável contra manipulação
  do navegador. A revogação do servidor não é imediata sem conexão.
- A renovação em segundo plano com app fechado não foi implementada; a PWA depende do navegador.
  A sessão criptografada e os dados locais podem ser perdidos se o armazenamento do navegador for
  apagado. Credenciais WebAuthn podem ser sincronizadas pelo provedor do sistema.
- Requer contexto seguro (HTTPS em produção; localhost para teste). Testar o aparelho Android/Windows
  real antes de usar senhas reais. Não é substituto de um mecanismo de armazenamento seguro nativo
  nem protege um aparelho comprometido ou código malicioso em execução.

## Testes

52 testes Node passaram, incluindo os 48 anteriores. Novos testes simulam WebAuthn/IndexedDB e usam
WebCrypto real: migração com fila, PRF indisponível, verificação do usuário, sessão cifrada, atualização,
saída e recuperação. Não foi possível validar o diálogo real do sistema operacional neste ambiente.
Execute `node --test testes/*.test.cjs` na raiz, se dispõe de Node.
