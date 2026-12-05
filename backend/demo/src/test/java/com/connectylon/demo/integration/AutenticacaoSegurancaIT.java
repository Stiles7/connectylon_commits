package com.connectylon.demo.integration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import com.connectylon.demo.integration.support.DadosSegurancaFicticios;
import com.connectylon.demo.integration.support.DadosSegurancaFicticios.Empresa;
import com.connectylon.demo.integration.support.PostgreSqlTestContainerConfiguration;
import com.connectylon.demo.security.Seguranca;
import com.connectylon.demo.service.Json;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(PostgreSqlTestContainerConfiguration.class)
class AutenticacaoSegurancaIT {

    private static final String SENHA_FICTICIA = "Senha-Ficticia-92!";
    private static final String LOGIN = "/api/v1/auth/login";
    private static final String REFRESH = "/api/v1/auth/refresh";
    private static final String STATUS_SYNC = "/api/v1/sync/status";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JdbcTemplate db;

    @Autowired
    private org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder encoder;

    private DadosSegurancaFicticios dados;

    @BeforeEach
    void prepararFixture() {
        dados = new DadosSegurancaFicticios(db, encoder);
    }

    @AfterEach
    void limparFixture() {
        dados.limpar();
    }

    @Test
    void deveAutenticarEArmazenarSomenteHashesDosTokens() throws Exception {
        Usuario gerente = criarUsuario("empresa-login", "GERENCIA", true);
        Tokens tokens = autenticar(gerente);

        assertTrue(tokens.access().matches("[A-Za-z0-9_-]{43}"), "Access Token deve ser opaco e URL-safe");
        assertTrue(tokens.refresh().matches("[A-Za-z0-9_-]{43}"), "Refresh Token deve ser opaco e URL-safe");
        assertFalse(tokens.access().equals(tokens.refresh()), "Access e Refresh Tokens devem ser distintos");
        assertEquals(200, statusGet(STATUS_SYNC, tokens.access()), "Access Token válido deve autorizar a requisição");

        String resposta = tokens.resultado().getResponse().getContentAsString();
        assertFalse(resposta.contains("senha_hash"), "A resposta não deve expor hashes de senha");
        assertFalse(resposta.contains("token_hash"), "A resposta não deve expor hashes de token");
        assertFalse(resposta.contains(gerente.senha()), "A resposta não deve expor a senha");
        assertFalse(resposta.contains(gerente.email()), "A resposta não deve expor o email");

        List<String> hashesAccess = db.queryForList(
                "SELECT token_hash FROM sessoes WHERE usuario_id=?",
                String.class,
                gerente.id());
        List<String> hashesRefresh = db.queryForList(
                "SELECT refresh_hash FROM sessoes WHERE usuario_id=?",
                String.class,
                gerente.id());
        assertTrue(hashesAccess.contains(Seguranca.hash(tokens.access())), "O access token deve ser armazenado por hash");
        assertTrue(hashesRefresh.contains(Seguranca.hash(tokens.refresh())), "O refresh token deve ser armazenado por hash");
        assertFalse(hashesAccess.contains(tokens.access()), "O access token em texto puro não deve ser persistido");
        assertFalse(hashesRefresh.contains(tokens.refresh()), "O refresh token em texto puro não deve ser persistido");
    }

    @Test
    void deveRejeitarSenhaIncorretaEUsuarioInexistenteComRespostaGenerica() throws Exception {
        Usuario usuario = criarUsuario("empresa-credencial", "GERENCIA", true);
        Map<String, String> senhaIncorreta = Map.of(
                "empresa", usuario.empresa().cnpj(),
                "email", usuario.email(),
                "senha", "Outra-Senha-Ficticia-93!");
        Map<String, String> usuarioInexistente = Map.of(
                "empresa", usuario.empresa().cnpj(),
                "email", dados.novoEmail("inexistente"),
                "senha", SENHA_FICTICIA);

        MvcResult senhaIncorretaResult = performPost(LOGIN, senhaIncorreta, null);
        MvcResult usuarioInexistenteResult = performPost(LOGIN, usuarioInexistente, null);

        assertEquals(401, status(senhaIncorretaResult), "Senha incorreta deve ser rejeitada");
        assertEquals(401, status(usuarioInexistenteResult), "Usuário inexistente deve ser rejeitado");
        assertTrue(
                senhaIncorretaResult.getResponse().getContentAsString()
                        .equals(usuarioInexistenteResult.getResponse().getContentAsString()),
                "Falhas de credencial devem ter resposta uniforme");
        assertFalse(
                senhaIncorretaResult.getResponse().getContentAsString().contains(usuario.senha()),
                "A resposta de erro não deve expor a senha");
        assertFalse(
                senhaIncorretaResult.getResponse().getContentAsString().contains(usuario.email()),
                "A resposta de erro não deve expor o email");
    }

    @Test
    void deveLimitarTentativasDoMesmoParSemBloquearUsuarioEmOutroEndereco() throws Exception {
        Usuario usuario = criarUsuario("empresa-rate-limit", "GERENCIA", true);
        Map<String, String> senhaIncorreta = Map.of(
                "empresa", usuario.empresa().cnpj(),
                "email", usuario.email(),
                "senha", "Outra-Senha-Ficticia-93!");

        for (int tentativa = 0; tentativa < 5; tentativa++) {
            assertEquals(
                    401,
                    status(performPostFrom(LOGIN, senhaIncorreta, null, "198.51.100.41")),
                    "As tentativas iniciais devem preservar a resposta genérica de autenticação");
        }

        MvcResult bloqueada = performPostFrom(LOGIN, senhaIncorreta, null, "198.51.100.41");
        assertEquals(429, status(bloqueada), "Tentativas excessivas do mesmo par devem ser limitadas");
        assertTrue(
                bloqueada.getResponse().getHeader("Retry-After") != null,
                "Resposta 429 deve informar o período de recuperação");

        MvcResult enderecoAlternativo = performPostFrom(LOGIN, credenciais(usuario), null, "198.51.100.42");
        assertEquals(
                200,
                status(enderecoAlternativo),
                "Limitar um par origem/conta não deve bloquear globalmente a conta legítima");

        Long eventosLimitados = db.queryForObject(
                "SELECT count(*) FROM auth_eventos WHERE empresa_id=? AND usuario_id=? AND evento='RATE_LIMIT_PAR'",
                Long.class,
                usuario.empresa().id(),
                usuario.id());
        assertEquals(1L, eventosLimitados, "O evento de limitação deve ser auditado uma vez");
    }

    @Test
    void deveAuditarTentativasDistribuidasSemBloquearGlobalmenteAConta() throws Exception {
        Usuario usuario = criarUsuario("empresa-tentativas-distribuidas", "GERENCIA", true);
        Map<String, String> senhaIncorreta = Map.of(
                "empresa", usuario.empresa().cnpj(),
                "email", usuario.email(),
                "senha", "Outra-Senha-Ficticia-93!");

        for (int tentativa = 0; tentativa < 21; tentativa++) {
            assertEquals(
                    401,
                    status(performPostFrom(
                            LOGIN,
                            senhaIncorreta,
                            null,
                            "198.51.100." + (60 + tentativa))),
                    "Tentativa distribuída deve manter resposta genérica");
        }

        assertEquals(
                1L,
                db.queryForObject(
                        "SELECT count(*) FROM auth_eventos WHERE empresa_id=? AND usuario_id=? AND evento='TENTATIVAS_DISTRIBUIDAS'",
                        Long.class,
                        usuario.empresa().id(),
                        usuario.id()),
                "O limiar de tentativa distribuída deve gerar somente um evento");
        MvcResult acessoLegitimo = performPostFrom(
                LOGIN,
                credenciais(usuario),
                null,
                "198.51.100.90");
        assertEquals(200, status(acessoLegitimo), "Tentativas distribuídas não devem bloquear globalmente a conta");
    }

    @Test
    void deveAuditarAutenticacaoRefreshReplayELogoutSemGuardarCredenciais() throws Exception {
        Usuario usuario = criarUsuario("empresa-auditoria-auth", "GERENCIA", true);
        Map<String, String> senhaIncorreta = Map.of(
                "empresa", usuario.empresa().cnpj(),
                "email", usuario.email(),
                "senha", "Outra-Senha-Ficticia-93!");
        assertEquals(401, status(performPost(LOGIN, senhaIncorreta, null)));

        Tokens tokens = autenticar(usuario);
        Tokens renovados = tokens(performPost(REFRESH, Map.of("refresh", tokens.refresh()), null));
        assertEquals(401, status(performPost(REFRESH, Map.of("refresh", tokens.refresh()), null)));
        assertEquals(204, status(performPost("/api/v1/auth/logout", Map.of(), renovados.access())));

        List<String> eventos = db.queryForList(
                "SELECT evento FROM auth_eventos WHERE empresa_id=? AND usuario_id=? ORDER BY id",
                String.class,
                usuario.empresa().id(),
                usuario.id());
        assertTrue(eventos.contains("LOGIN_INVALIDO"));
        assertTrue(eventos.contains("LOGIN_SUCESSO"));
        assertTrue(eventos.contains("REFRESH_SUCESSO"));
        assertTrue(eventos.contains("REFRESH_REUTILIZADO"));
        assertTrue(eventos.contains("LOGOUT"));

        List<String> colunas = db.queryForList(
                "SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='auth_eventos'",
                String.class);
        assertFalse(colunas.contains("senha"), "Auditoria não deve ter coluna de senha");
        assertFalse(colunas.contains("token"), "Auditoria não deve ter coluna de token");
        assertFalse(colunas.contains("email"), "Auditoria não deve armazenar email");
        assertFalse(colunas.contains("ip"), "Auditoria não deve armazenar IP em claro");
    }

    @Test
    void deveVincularAutenticacaoAoCnpjInformado() throws Exception {
        Empresa empresaA = dados.criarEmpresa("tenant-a");
        Empresa empresaB = dados.criarEmpresa("tenant-b");
        String email = dados.novoEmail("usuario-tenant-b");
        long usuarioB = dados.criarUsuario(
                empresaB,
                "Usuario B ficticio",
                email,
                SENHA_FICTICIA,
                "TECNICO",
                true);
        Usuario usuario = new Usuario(empresaB, usuarioB, email, SENHA_FICTICIA, "TECNICO");

        MvcResult cnpjIncorreto = performPost(LOGIN, Map.of(
                "empresa", empresaA.cnpj(),
                "email", usuario.email(),
                "senha", usuario.senha()), null);

        assertEquals(401, status(cnpjIncorreto), "CNPJ de outra empresa não deve autenticar o usuário");
        assertEquals(
                200,
                statusGet(STATUS_SYNC, autenticar(usuario).access()),
                "CNPJ vinculado ao usuário deve autenticar");
        assertEquals(
                empresaB.id(),
                db.queryForObject("SELECT empresa_id FROM usuarios WHERE id=?", Long.class, usuario.id()),
                "O usuário deve permanecer associado à empresa fictícia correta");
    }

    @Test
    void deveRejeitarUsuarioInativo() throws Exception {
        Usuario usuario = criarUsuario("empresa-usuario-inativo", "GERENCIA", false);

        assertEquals(401, status(performPost(LOGIN, credenciais(usuario), null)), "Usuário inativo não deve autenticar");
    }

    @Test
    void deveRejeitarEmpresaInativa() throws Exception {
        Usuario usuario = criarUsuario("empresa-inativa", "GERENCIA", true);
        db.update("UPDATE empresas SET ativo=false WHERE id=?", usuario.empresa().id());

        assertEquals(401, status(performPost(LOGIN, credenciais(usuario), null)), "Empresa inativa não deve autenticar");
    }

    @Test
    void deveRejeitarCamposObrigatoriosAusentesSemExporDados() throws Exception {
        Usuario usuario = criarUsuario("empresa-campos-ausentes", "GERENCIA", true);
        List<Map<String, String>> corpos = List.of(
                Map.of("email", usuario.email(), "senha", usuario.senha()),
                Map.of("empresa", usuario.empresa().cnpj(), "senha", usuario.senha()),
                Map.of("empresa", usuario.empresa().cnpj(), "email", usuario.email()));

        for (Map<String, String> corpo : corpos) {
            MvcResult resultado = performPost(LOGIN, corpo, null);
            assertEquals(401, status(resultado), "Campo de login ausente deve ser rejeitado");
            assertFalse(
                    resultado.getResponse().getContentAsString().contains(usuario.senha()),
                    "A resposta de erro não deve expor a senha");
        }

        assertEquals(400, status(performPost(LOGIN, null, null)), "Corpo de login ausente deve ser rejeitado");
    }

    @Test
    void deveRejeitarRequisicaoProtegidaSemAutenticacao() throws Exception {
        assertEquals(401, statusGet(STATUS_SYNC, null), "Rota protegida deve exigir autenticação");
    }

    @Test
    void deveRejeitarAccessTokenInvalidoEAdulterado() throws Exception {
        Usuario usuario = criarUsuario("empresa-access-invalido", "GERENCIA", true);
        Tokens tokens = autenticar(usuario);

        assertEquals(401, statusGet(STATUS_SYNC, "token-invalido-ficticio"), "Token inválido deve ser rejeitado");
        assertEquals(401, statusGet(STATUS_SYNC, adulterar(tokens.access())), "Token adulterado deve ser rejeitado");
    }

    @Test
    void deveRejeitarAccessTokenExpiradoSemAguardarTempoReal() throws Exception {
        Usuario usuario = criarUsuario("empresa-access-expirado", "GERENCIA", true);
        Tokens tokens = autenticar(usuario);
        db.update(
                "UPDATE sessoes SET expira_em=now()-interval '1 hour' WHERE token_hash=?",
                Seguranca.hash(tokens.access()));

        assertEquals(401, statusGet(STATUS_SYNC, tokens.access()), "Access Token expirado deve ser rejeitado");
    }

    @Test
    void deveRotacionarRefreshTokenERejeitarSuaReutilizacao() throws Exception {
        Usuario usuario = criarUsuario("empresa-refresh-rotacao", "GERENCIA", true);
        Tokens original = autenticar(usuario);
        MvcResult renovacao = performPost(REFRESH, Map.of("refresh", original.refresh()), null);

        assertEquals(200, status(renovacao), "Refresh Token válido deve ser aceito");
        Tokens renovados = tokens(renovacao);
        assertFalse(renovados.refresh().equals(original.refresh()), "A renovação deve emitir novo Refresh Token");
        assertEquals(200, statusGet(STATUS_SYNC, renovados.access()), "Novo Access Token deve ser válido");
        assertEquals(
                401,
                status(performPost(REFRESH, Map.of("refresh", original.refresh()), null)),
                "Refresh Token já utilizado não deve ser aceito");
        assertEquals(1, quantidadeSessoes(usuario.id()), "Deve permanecer somente a sessão rotacionada");
    }

    @Test
    void deveRejeitarRefreshTokenInvalidoExpiradoOuAusente() throws Exception {
        Usuario usuario = criarUsuario("empresa-refresh-invalido", "GERENCIA", true);
        Tokens tokens = autenticar(usuario);

        assertEquals(
                401,
                status(performPost(REFRESH, Map.of("refresh", "refresh-invalido-ficticio"), null)),
                "Refresh Token inválido deve ser rejeitado");
        assertEquals(400, status(performPost(REFRESH, Map.of(), null)), "Refresh Token ausente deve ser rejeitado");

        db.update(
                "UPDATE sessoes SET refresh_expira_em=now()-interval '1 hour' WHERE refresh_hash=?",
                Seguranca.hash(tokens.refresh()));
        assertEquals(
                401,
                status(performPost(REFRESH, Map.of("refresh", tokens.refresh()), null)),
                "Refresh Token expirado deve ser rejeitado");
    }

    @Test
    void deveAceitarSomenteUmaRenovacaoConcorrenteDoMesmoRefreshToken() throws Exception {
        Usuario usuario = criarUsuario("empresa-refresh-concorrente", "GERENCIA", true);
        Tokens tokens = autenticar(usuario);
        ExecutorService executor = Executors.newFixedThreadPool(2);
        CountDownLatch prontos = new CountDownLatch(2);
        CountDownLatch iniciar = new CountDownLatch(1);

        try {
            Future<Integer> primeira = executor.submit(() -> renovarConcorrentemente(tokens.refresh(), prontos, iniciar));
            Future<Integer> segunda = executor.submit(() -> renovarConcorrentemente(tokens.refresh(), prontos, iniciar));

            assertTrue(prontos.await(5, TimeUnit.SECONDS), "As duas solicitações devem alcançar a barreira");
            iniciar.countDown();
            int statusPrimeiro = primeira.get(15, TimeUnit.SECONDS);
            int statusSegundo = segunda.get(15, TimeUnit.SECONDS);

            assertTrue(
                    (statusPrimeiro == 200 && statusSegundo == 401)
                            || (statusPrimeiro == 401 && statusSegundo == 200),
                    "Exatamente uma renovação concorrente deve ser aceita");
            assertEquals(1, quantidadeSessoes(usuario.id()), "Deve existir somente uma sessão após a concorrência");
        } finally {
            iniciar.countDown();
            executor.shutdownNow();
        }
    }

    @Test
    void deveRevogarSessaoNoLogout() throws Exception {
        Usuario usuario = criarUsuario("empresa-logout", "GERENCIA", true);
        Tokens tokens = autenticar(usuario);

        assertEquals(204, status(performPost("/api/v1/auth/logout", Map.of(), tokens.access())), "Logout deve concluir");
        assertEquals(401, statusGet(STATUS_SYNC, tokens.access()), "Access Token revogado não deve ser aceito");
        assertEquals(
                401,
                status(performPost(REFRESH, Map.of("refresh", tokens.refresh()), null)),
                "Refresh Token da sessão revogada não deve ser aceito");
        assertEquals(0, quantidadeSessoes(usuario.id()), "Logout deve remover a sessão do banco");
    }

    @Test
    void deveRevogarSessoesQuandoGerenciaDesativaUsuario() throws Exception {
        Usuario gerente = criarUsuario("empresa-revogar-gerente", "GERENCIA", true);
        Usuario tecnico = criarUsuario(gerente.empresa(), "Tecnico ficticio", "TECNICO", true);
        Tokens tokensTecnico = autenticar(tecnico);

        assertEquals(
                200,
                status(performPatch(
                        "/api/v1/usuarios/" + tecnico.id(),
                        Map.of("ativo", false),
                        autenticar(gerente).access())),
                "Gerência deve desativar usuário da própria empresa");
        assertEquals(401, statusGet(STATUS_SYNC, tokensTecnico.access()), "Sessão do usuário inativo deve ser revogada");
        assertEquals(0, quantidadeSessoes(tecnico.id()), "Desativação deve remover as sessões do usuário");
        assertEquals(
                1L,
                db.queryForObject(
                        "SELECT count(*) FROM auth_eventos WHERE evento='SESSOES_REVOGADAS' AND empresa_id=? AND usuario_id=?",
                        Long.class,
                        gerente.empresa().id(),
                        tecnico.id()),
                "Revogação de sessões deve ser auditada por empresa e usuário");
    }

    @Test
    void devePermitirConsultasDeTecnicoEBloquearOperacoesAdministrativas() throws Exception {
        Usuario gerente = criarUsuario("empresa-permissoes", "GERENCIA", true);
        Usuario tecnico = criarUsuario(gerente.empresa(), "Tecnico ficticio", "TECNICO", true);
        dados.criarCliente(gerente.empresa(), "COD-PERM-1", "Cliente ficticio permissoes");
        Tokens tokensGerente = autenticar(gerente);
        Tokens tokensTecnico = autenticar(tecnico);

        assertEquals(200, statusGet("/api/v1/clientes", tokensTecnico.access()), "Técnico deve consultar clientes");
        assertEquals(200, statusGet("/api/v1/clientes", tokensGerente.access()), "Gerência deve consultar clientes");
        assertEquals(200, statusGet("/api/v1/usuarios", tokensGerente.access()), "Gerência deve consultar usuários");
        assertEquals(403, statusGet("/api/v1/usuarios", tokensTecnico.access()), "Técnico não deve consultar usuários");
        assertEquals(401, statusGet("/api/v1/usuarios", null), "Consulta administrativa exige autenticação");
    }

    @Test
    void deveNegarOperacoesAdministrativasSemModificarDados() throws Exception {
        Usuario gerente = criarUsuario("empresa-operacao-negada", "GERENCIA", true);
        Usuario tecnico = criarUsuario(gerente.empresa(), "Tecnico ficticio", "TECNICO", true);
        Tokens tokensTecnico = autenticar(tecnico);
        long clientesAntes = contar("SELECT count(*) FROM clientes WHERE empresa_id=?", gerente.empresa().id());
        long usuariosAntes = contar("SELECT count(*) FROM usuarios WHERE empresa_id=?", gerente.empresa().id());

        assertEquals(
                403,
                status(performPost(
                        "/api/v1/clientes",
                        Map.of("codigo", "NEGADO-1", "nome", "Nao criar cliente"),
                        tokensTecnico.access())),
                "Técnico não deve criar clientes");
        assertEquals(
                403,
                status(performPost(
                        "/api/v1/usuarios",
                        Map.of(
                                "nome", "Usuario nao criado",
                                "email", dados.novoEmail("negado"),
                                "senha", SENHA_FICTICIA,
                                "perfil", "TECNICO"),
                        tokensTecnico.access())),
                "Técnico não deve criar usuários");

        assertEquals(clientesAntes, contar("SELECT count(*) FROM clientes WHERE empresa_id=?", gerente.empresa().id()));
        assertEquals(usuariosAntes, contar("SELECT count(*) FROM usuarios WHERE empresa_id=?", gerente.empresa().id()));
    }

    @Test
    void deveIsolarLeituraAlteracaoEAuditoriaEntreEmpresas() throws Exception {
        Empresa empresaA = dados.criarEmpresa("isolamento-a");
        Empresa empresaB = dados.criarEmpresa("isolamento-b");
        Usuario gerenteA = criarUsuario(empresaA, "Gerente A ficticio", "GERENCIA");
        Usuario gerenteB = criarUsuario(empresaB, "Gerente B ficticio", "GERENCIA");
        long clienteA = dados.criarCliente(empresaA, "COD-ISO-A", "Cliente exclusivo empresa A");
        long clienteB = dados.criarCliente(empresaB, "COD-ISO-B", "Cliente exclusivo empresa B");
        Tokens tokenA = autenticar(gerenteA);
        Tokens tokenB = autenticar(gerenteB);

        MvcResult listaA = performGet("/api/v1/clientes", tokenA.access());
        assertEquals(200, status(listaA), "Empresa A deve consultar seus clientes");
        String corpoListaA = listaA.getResponse().getContentAsString();
        assertTrue(corpoListaA.contains("Cliente exclusivo empresa A"), "A lista deve incluir o cliente da empresa A");
        assertFalse(corpoListaA.contains("Cliente exclusivo empresa B"), "A lista não deve expor dados da empresa B");
        assertEquals(200, statusGet("/api/v1/clientes/" + clienteB, tokenB.access()));

        assertEquals(
                404,
                statusGet("/api/v1/clientes/" + clienteB, tokenA.access()),
                "Identificador de outra empresa não deve permitir leitura");
        assertEquals(
                404,
                status(performPatch(
                        "/api/v1/clientes/" + clienteB,
                        Map.of("versao", 0, "nome", "Alteracao indevida"),
                        tokenA.access())),
                "Identificador de outra empresa não deve permitir alteração");

        Map<String, Object> clienteBNoBanco = db.queryForMap("SELECT nome,versao FROM clientes WHERE id=?", clienteB);
        assertEquals("Cliente exclusivo empresa B", clienteBNoBanco.get("nome"));
        assertEquals(0L, ((Number) clienteBNoBanco.get("versao")).longValue());

        assertEquals(200, statusGet("/api/v1/clientes/" + clienteA, tokenA.access()));
        assertEquals(200, statusGet("/api/v1/clientes/" + clienteB, tokenB.access()));
        MvcResult auditoriaA = performGet("/api/v1/auditoria", tokenA.access());
        assertEquals(200, status(auditoriaA), "Gerência deve consultar auditoria da própria empresa");
        String corpoAuditoriaA = auditoriaA.getResponse().getContentAsString();
        assertTrue(corpoAuditoriaA.contains("\"alvo_id\":" + clienteA), "Auditoria A deve conter somente seu alvo");
        assertFalse(corpoAuditoriaA.contains("\"alvo_id\":" + clienteB), "Auditoria A não deve conter alvo da empresa B");
        MvcResult auditoriaB = performGet("/api/v1/auditoria", tokenB.access());
        assertEquals(200, status(auditoriaB), "Empresa B deve consultar sua própria auditoria");
        String corpoAuditoriaB = auditoriaB.getResponse().getContentAsString();
        assertTrue(corpoAuditoriaB.contains("\"alvo_id\":" + clienteB), "Auditoria B deve conter seu próprio alvo");
        assertFalse(corpoAuditoriaB.contains("\"alvo_id\":" + clienteA), "Auditoria B não deve conter alvo da empresa A");
        assertEquals(
                empresaB.id(),
                db.queryForObject("SELECT empresa_id FROM usuarios WHERE id=?", Long.class, gerenteB.id()));
        assertEquals(
                0L,
                db.queryForObject(
                        "SELECT count(*) FROM auth_eventos WHERE empresa_id=? AND usuario_id=?",
                        Long.class,
                        empresaA.id(),
                        gerenteB.id()),
                "Evento de autenticação de outra empresa não deve ser associado ao tenant A");
    }

    @Test
    void deveArmazenarSenhaDeUsuarioComoBcryptSemExporHash() throws Exception {
        Usuario gerente = criarUsuario("empresa-bcrypt", "GERENCIA", true);
        String emailNovo = dados.novoEmail("usuario-bcrypt");
        MvcResult criacao = performPost(
                "/api/v1/usuarios",
                Map.of(
                        "nome", "Usuario ficticio bcrypt",
                        "email", emailNovo,
                        "senha", SENHA_FICTICIA,
                        "perfil", "TECNICO"),
                autenticar(gerente).access());

        assertEquals(201, status(criacao), "Gerência deve criar usuário com senha válida");
        long idCriado = ((Number) Json.ler(criacao.getResponse().getContentAsString()).get("id")).longValue();
        String hashSenha = db.queryForObject("SELECT senha_hash FROM usuarios WHERE id=?", String.class, idCriado);
        long empresaAssociada = db.queryForObject("SELECT empresa_id FROM usuarios WHERE id=?", Long.class, idCriado);
        String resposta = criacao.getResponse().getContentAsString();

        assertTrue(encoder.matches(SENHA_FICTICIA, hashSenha), "Senha deve ser verificável pelo BCrypt");
        assertFalse(hashSenha.equals(SENHA_FICTICIA), "Senha não deve ser persistida em texto puro");
        assertEquals(gerente.empresa().id(), empresaAssociada, "Usuário criado deve pertencer à empresa autenticada");
        assertFalse(resposta.contains(SENHA_FICTICIA), "Resposta não deve expor a senha");
        assertFalse(resposta.contains(hashSenha), "Resposta não deve expor o hash BCrypt");
    }

    private Usuario criarUsuario(String identificador, String perfil, boolean ativo) {
        Empresa empresa = dados.criarEmpresa(identificador);
        return criarUsuario(empresa, "Usuario ficticio", perfil, ativo);
    }

    private Usuario criarUsuario(Empresa empresa, String nome, String perfil) {
        return criarUsuario(empresa, nome, perfil, true);
    }

    private Usuario criarUsuario(Empresa empresa, String nome, String perfil, boolean ativo) {
        String email = dados.novoEmail("usuario");
        return criarUsuario(empresa, nome, email, perfil, ativo);
    }

    private Usuario criarUsuario(Empresa empresa, String nome, String email, String perfil, boolean ativo) {
        long id = dados.criarUsuario(empresa, nome, email, SENHA_FICTICIA, perfil, ativo);
        return new Usuario(empresa, id, email, SENHA_FICTICIA, perfil);
    }

    private Map<String, String> credenciais(Usuario usuario) {
        return Map.of(
                "empresa", usuario.empresa().cnpj(),
                "email", usuario.email(),
                "senha", usuario.senha());
    }

    private Tokens autenticar(Usuario usuario) throws Exception {
        MvcResult resultado = performPost(LOGIN, credenciais(usuario), null);
        assertEquals(200, status(resultado), "Credenciais fictícias válidas devem autenticar");
        return tokens(resultado);
    }

    private Tokens tokens(MvcResult resultado) throws Exception {
        Map<String, Object> corpo = Json.ler(resultado.getResponse().getContentAsString());
        return new Tokens(
                (String) corpo.get("accessToken"),
                (String) corpo.get("refreshToken"),
                resultado);
    }

    private MvcResult performPost(String caminho, Map<String, ?> corpo, String bearer) throws Exception {
        return performPostFrom(caminho, corpo, bearer, "127.0.0.1");
    }

    private MvcResult performPostFrom(String caminho, Map<String, ?> corpo, String bearer, String endereco)
            throws Exception {
        var requisicao = post(caminho).contentType(MediaType.APPLICATION_JSON);
        if (corpo != null) {
            requisicao.content(Json.escrever(corpo));
        }
        if (bearer != null) {
            requisicao.header("Authorization", "Bearer " + bearer);
        }
        requisicao = requisicao.with((RequestPostProcessor) request -> {
            request.setRemoteAddr(endereco);
            return request;
        });
        return mockMvc.perform(requisicao).andReturn();
    }

    private MvcResult performGet(String caminho, String bearer) throws Exception {
        var requisicao = get(caminho);
        if (bearer != null) {
            requisicao.header("Authorization", "Bearer " + bearer);
        }
        return mockMvc.perform(requisicao).andReturn();
    }

    private MvcResult performPatch(String caminho, Map<String, ?> corpo, String bearer) throws Exception {
        var requisicao = patch(caminho)
                .contentType(MediaType.APPLICATION_JSON)
                .content(Json.escrever(corpo));
        if (bearer != null) {
            requisicao.header("Authorization", "Bearer " + bearer);
        }
        return mockMvc.perform(requisicao).andReturn();
    }

    private int statusGet(String caminho, String bearer) throws Exception {
        return status(performGet(caminho, bearer));
    }

    private int status(MvcResult resultado) throws Exception {
        return resultado.getResponse().getStatus();
    }

    private int renovarConcorrentemente(String refresh, CountDownLatch prontos, CountDownLatch iniciar)
            throws Exception {
        prontos.countDown();
        if (!iniciar.await(5, TimeUnit.SECONDS)) {
            throw new IllegalStateException("Barreira concorrente não liberada");
        }
        return status(performPost(REFRESH, Map.of("refresh", refresh), null));
    }

    private long quantidadeSessoes(long usuarioId) {
        return contar("SELECT count(*) FROM sessoes WHERE usuario_id=?", usuarioId);
    }

    private long contar(String sql, Object... parametros) {
        return db.queryForObject(sql, Long.class, parametros);
    }

    private String adulterar(String token) {
        char ultimo = token.charAt(token.length() - 1);
        return token.substring(0, token.length() - 1) + (ultimo == 'A' ? 'B' : 'A');
    }

    private record Usuario(Empresa empresa, long id, String email, String senha, String perfil) {
    }

    private record Tokens(String access, String refresh, MvcResult resultado) {
    }
}
