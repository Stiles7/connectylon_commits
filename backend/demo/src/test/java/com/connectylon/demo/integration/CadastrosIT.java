package com.connectylon.demo.integration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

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

import com.connectylon.demo.integration.support.DadosSegurancaFicticios;
import com.connectylon.demo.integration.support.DadosSegurancaFicticios.Empresa;
import com.connectylon.demo.integration.support.PostgreSqlTestContainerConfiguration;
import com.connectylon.demo.service.Json;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(PostgreSqlTestContainerConfiguration.class)
class CadastrosIT {

    private static final String SENHA = "Senha-Modulo2-Ficticia-91!";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JdbcTemplate db;

    @Autowired
    private org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder encoder;

    private DadosSegurancaFicticios dados;
    private Empresa empresaA;
    private Empresa empresaB;
    private String gerenteAEmail;
    private String gerenteBEmail;
    private String tecnicoAEmail;
    private long tecnicoAId;

    @BeforeEach
    void prepararFixture() {
        dados = new DadosSegurancaFicticios(db, encoder);
        empresaA = dados.criarEmpresa("cadastros-a");
        empresaB = dados.criarEmpresa("cadastros-b");
        gerenteAEmail = dados.novoEmail("gerente-a");
        gerenteBEmail = dados.novoEmail("gerente-b");
        tecnicoAEmail = dados.novoEmail("tecnico-a");
        dados.criarUsuario(empresaA, "Gerente A ficticio", gerenteAEmail, SENHA, "GERENCIA", true);
        dados.criarUsuario(empresaB, "Gerente B ficticio", gerenteBEmail, SENHA, "GERENCIA", true);
        tecnicoAId = dados.criarUsuario(empresaA, "Tecnico A ficticio", tecnicoAEmail, SENHA, "TECNICO", true);
    }

    @AfterEach
    void limparFixture() {
        dados.limpar();
    }

    @Test
    void deveGerenciarClientesEquipamentosVersoesEExclusaoLogica() throws Exception {
        String token = autenticar(empresaA, gerenteAEmail);

        MvcResult criacaoCliente = executar(
                post("/api/v1/clientes"),
                Map.of("codigo", "CLI-M2-01", "nome", "Cliente ficticio modulo dois"),
                token);
        assertEquals(201, status(criacaoCliente));
        long clienteId = numero(Json.ler(criacaoCliente.getResponse().getContentAsString()), "id");
        assertEquals(0L, numero(Json.ler(criacaoCliente.getResponse().getContentAsString()), "versao"));

        MvcResult pesquisa = mockMvc.perform(
                get("/api/v1/clientes")
                        .queryParam("q", "CLI-M2-01")
                        .queryParam("page", "0")
                        .queryParam("size", "1")
                        .header("Authorization", bearer(token)))
                .andReturn();
        assertEquals(200, status(pesquisa));
        assertTrue(pesquisa.getResponse().getContentAsString().contains("Cliente ficticio modulo dois"));

        MvcResult edicaoCliente = executar(
                patch("/api/v1/clientes/" + clienteId),
                Map.of("versao", 0, "nome", "Cliente ficticio atualizado"),
                token);
        assertEquals(200, status(edicaoCliente));
        assertEquals(1L, numero(Json.ler(edicaoCliente.getResponse().getContentAsString()), "versao"));
        assertEquals(409, status(executar(
                patch("/api/v1/clientes/" + clienteId),
                Map.of("versao", 0, "nome", "Versao antiga"),
                token)));

        MvcResult criacaoDvr = executar(
                post("/api/v1/clientes/" + clienteId + "/equipamentos"),
                Map.of(
                        "tipo", "DVR_NVR",
                        "sequencia", 1,
                        "nome", "DVR ficticio 1",
                        "dados", Map.of(
                                "ipInterno", "192.168.10.20",
                                "mascaraSubRede", "255.255.255.0",
                                "portaHttp", 8080,
                                "usuario", "usuario-ficticio",
                                "senha", "senha-equipamento-ficticia")),
                token);
        assertEquals(201, status(criacaoDvr));
        long dvrId = numero(Json.ler(criacaoDvr.getResponse().getContentAsString()), "id");

        MvcResult criacaoCentral = executar(
                post("/api/v1/clientes/" + clienteId + "/equipamentos"),
                Map.of(
                        "tipo", "CENTRAL_ALARME",
                        "sequencia", 1,
                        "nome", "Central ficticia 1",
                        "dados", Map.of("ipLocal", "192.168.10.21", "porta", 9000)),
                token);
        assertEquals(201, status(criacaoCentral));
        long centralId = numero(Json.ler(criacaoCentral.getResponse().getContentAsString()), "id");

        String cifrado = db.queryForObject(
                "SELECT dados_cifrados FROM equipamentos WHERE id=?",
                String.class,
                dvrId);
        assertFalse(cifrado.contains("senha-equipamento-ficticia"));

        MvcResult edicaoEquipamento = executar(
                patch("/api/v1/equipamentos/" + dvrId),
                Map.of("versao", 0, "dados", Map.of("portaHttp", 8081)),
                token);
        assertEquals(200, status(edicaoEquipamento));
        assertEquals(1L, numero(Json.ler(edicaoEquipamento.getResponse().getContentAsString()), "versao"));
        assertEquals(409, status(executar(
                patch("/api/v1/equipamentos/" + dvrId),
                Map.of("versao", 0, "nome", "Versao antiga"),
                token)));

        MvcResult detalhe = mockMvc.perform(
                get("/api/v1/clientes/" + clienteId)
                        .header("Authorization", bearer(token)))
                .andReturn();
        assertEquals(200, status(detalhe));
        assertTrue(detalhe.getResponse().getContentAsString().contains("DVR_NVR"));
        assertTrue(detalhe.getResponse().getContentAsString().contains("CENTRAL_ALARME"));

        assertEquals(204, status(mockMvc.perform(
                delete("/api/v1/equipamentos/" + centralId)
                        .header("Authorization", bearer(token)))
                .andReturn()));
        assertEquals(200, status(mockMvc.perform(
                post("/api/v1/equipamentos/" + centralId + "/restaurar")
                        .header("Authorization", bearer(token)))
                .andReturn()));
        assertEquals(204, status(mockMvc.perform(
                delete("/api/v1/clientes/" + clienteId)
                        .header("Authorization", bearer(token)))
                .andReturn()));
        assertEquals(200, status(mockMvc.perform(
                post("/api/v1/clientes/" + clienteId + "/restaurar")
                        .header("Authorization", bearer(token)))
                .andReturn()));
        assertEquals(
                9L,
                db.queryForObject(
                        "SELECT revisao FROM revisoes_empresa WHERE empresa_id=?",
                        Long.class,
                        empresaA.id()));
    }

    @Test
    void deveIsolarClientesEImpedirOperacoesAdministrativasDoTecnico() throws Exception {
        long clienteB = dados.criarCliente(empresaB, "CLI-OUTRA-EMPRESA", "Cliente exclusivo B");
        String tokenGerenteA = autenticar(empresaA, gerenteAEmail);
        String tokenTecnicoA = autenticar(empresaA, tecnicoAEmail);
        long clientesAntes = contar("SELECT count(*) FROM clientes WHERE empresa_id=?", empresaA.id());

        assertEquals(404, status(mockMvc.perform(
                get("/api/v1/clientes/" + clienteB)
                        .header("Authorization", bearer(tokenGerenteA)))
                .andReturn()));
        assertEquals(404, status(executar(
                patch("/api/v1/clientes/" + clienteB),
                Map.of("versao", 0, "nome", "Tentativa entre empresas"),
                tokenGerenteA)));
        assertEquals(403, status(executar(
                post("/api/v1/clientes"),
                Map.of("codigo", "NEGADO-M2", "nome", "Cadastro negado"),
                tokenTecnicoA)));
        assertEquals(clientesAntes, contar("SELECT count(*) FROM clientes WHERE empresa_id=?", empresaA.id()));
        assertEquals(
                "Cliente exclusivo B",
                db.queryForObject("SELECT nome FROM clientes WHERE id=?", String.class, clienteB));
    }

    @Test
    void deveValidarUsuariosRevogarSessoesEmMudancaDePerfilEManterSessoesEmEdicaoDeNome()
            throws Exception {
        String tokenGerente = autenticar(empresaA, gerenteAEmail);

        assertEquals(400, status(executar(
                post("/api/v1/usuarios"),
                Map.of(
                        "nome", "Email invalido",
                        "email", "nao-e-email",
                        "senha", SENHA,
                        "perfil", "TECNICO"),
                tokenGerente)));
        assertEquals(400, status(executar(
                post("/api/v1/usuarios"),
                Map.of(
                        "nome", "Perfil invalido",
                        "email", dados.novoEmail("perfil-invalido"),
                        "senha", SENHA,
                        "perfil", "ADMIN"),
                tokenGerente)));

        String tokenTecnico = autenticar(empresaA, tecnicoAEmail);
        assertEquals(200, status(executar(
                patch("/api/v1/usuarios/" + tecnicoAId),
                Map.of("nome", "Tecnico renomeado"),
                tokenGerente)));
        assertEquals(200, status(mockMvc.perform(
                get("/api/v1/sync/status")
                        .header("Authorization", bearer(tokenTecnico)))
                .andReturn()));

        assertEquals(400, status(executar(
                patch("/api/v1/usuarios/" + tecnicoAId),
                Map.of("ativo", "false"),
                tokenGerente)));
        assertTrue(db.queryForObject(
                "SELECT ativo FROM usuarios WHERE id=?",
                Boolean.class,
                tecnicoAId));

        assertEquals(200, status(executar(
                patch("/api/v1/usuarios/" + tecnicoAId),
                Map.of("perfil", "GERENCIA"),
                tokenGerente)));
        assertEquals(401, status(mockMvc.perform(
                get("/api/v1/sync/status")
                        .header("Authorization", bearer(tokenTecnico)))
                .andReturn()));
        assertEquals(
                0L,
                contar("SELECT count(*) FROM sessoes WHERE usuario_id=?", tecnicoAId));

        MvcResult listagem = mockMvc.perform(
                get("/api/v1/usuarios")
                        .queryParam("page", "0")
                        .queryParam("size", "1")
                        .header("Authorization", bearer(tokenGerente)))
                .andReturn();
        assertEquals(200, status(listagem));
        assertEquals(1, lerLista(listagem.getResponse().getContentAsString()).size());
        MvcResult listagemLegada = mockMvc.perform(
                get("/api/v1/usuarios")
                        .header("Authorization", bearer(tokenGerente)))
                .andReturn();
        assertEquals(200, status(listagemLegada));
        assertEquals(2, lerLista(listagemLegada.getResponse().getContentAsString()).size());
    }

    @Test
    void deveRedefinirSenhaRevogarSessoesEImpedirResetEntreEmpresas() throws Exception {
        String tokenGerenteA = autenticar(empresaA, gerenteAEmail);
        String tokenGerenteB = autenticar(empresaB, gerenteBEmail);
        String tokenTecnico = autenticar(empresaA, tecnicoAEmail);
        String hashAnterior = db.queryForObject(
                "SELECT senha_hash FROM usuarios WHERE id=?",
                String.class,
                tecnicoAId);
        String novaSenha = "Nova-Senha-Ficticia-93!";

        assertEquals(404, status(executar(
                post("/api/v1/usuarios/" + tecnicoAId + "/reset-senha"),
                Map.of("senha", novaSenha),
                tokenGerenteB)));
        assertEquals(
                hashAnterior,
                db.queryForObject("SELECT senha_hash FROM usuarios WHERE id=?", String.class, tecnicoAId));

        assertEquals(200, status(executar(
                post("/api/v1/usuarios/" + tecnicoAId + "/reset-senha"),
                Map.of("senha", novaSenha),
                tokenGerenteA)));
        assertEquals(401, status(mockMvc.perform(
                get("/api/v1/sync/status")
                        .header("Authorization", bearer(tokenTecnico)))
                .andReturn()));
        assertEquals(
                0L,
                contar("SELECT count(*) FROM sessoes WHERE usuario_id=?", tecnicoAId));
        String hashNovo = db.queryForObject(
                "SELECT senha_hash FROM usuarios WHERE id=?",
                String.class,
                tecnicoAId);
        assertTrue(encoder.matches(novaSenha, hashNovo));
        assertFalse(hashNovo.equals(novaSenha));
        assertFalse(hashAnterior.equals(hashNovo));

        MvcResult loginAntigo = executar(
                post("/api/v1/auth/login"),
                Map.of(
                        "empresa", empresaA.cnpj(),
                        "email", tecnicoAEmail,
                        "senha", SENHA),
                null);
        assertEquals(401, status(loginAntigo));
        MvcResult loginNovo = executar(
                post("/api/v1/auth/login"),
                Map.of(
                        "empresa", empresaA.cnpj(),
                        "email", tecnicoAEmail,
                        "senha", novaSenha),
                null);
        assertEquals(200, status(loginNovo));
    }

    @Test
    void deveAlterarSenhaNaEdicaoDoUsuarioPreservarCamposERevogarSessoes() throws Exception {
        String tokenGerenteA = autenticar(empresaA, gerenteAEmail);
        String tokenGerenteB = autenticar(empresaB, gerenteBEmail);
        String tokenTecnico = autenticar(empresaA, tecnicoAEmail);
        String hashAnterior = db.queryForObject(
                "SELECT senha_hash FROM usuarios WHERE id=?",
                String.class,
                tecnicoAId);
        String novaSenha = "Senha-Atualizada-Ficticia-94!";

        assertEquals(404, status(executar(
                patch("/api/v1/usuarios/" + tecnicoAId),
                Map.of("senha", novaSenha),
                tokenGerenteB)));
        assertEquals(400, status(executar(
                patch("/api/v1/usuarios/" + tecnicoAId),
                Map.of("senha", "curta"),
                tokenGerenteA)));
        assertEquals(400, status(executar(
                patch("/api/v1/usuarios/" + tecnicoAId),
                Map.of("senha", "é".repeat(37)),
                tokenGerenteA)));
        assertEquals(hashAnterior, db.queryForObject(
                "SELECT senha_hash FROM usuarios WHERE id=?",
                String.class,
                tecnicoAId));

        assertEquals(200, status(executar(
                patch("/api/v1/usuarios/" + tecnicoAId),
                Map.of("senha", ""),
                tokenGerenteA)));
        assertEquals(hashAnterior, db.queryForObject(
                "SELECT senha_hash FROM usuarios WHERE id=?",
                String.class,
                tecnicoAId));
        assertEquals(200, status(mockMvc.perform(
                get("/api/v1/sync/status")
                        .header("Authorization", bearer(tokenTecnico)))
                .andReturn()));

        MvcResult alteracaoSenha = executar(
                patch("/api/v1/usuarios/" + tecnicoAId),
                Map.of("senha", novaSenha),
                tokenGerenteA);
        assertEquals(200, status(alteracaoSenha));
        assertTrue(alteracaoSenha.getResponse().getContentAsString().isBlank());
        assertEquals(401, status(mockMvc.perform(
                get("/api/v1/sync/status")
                        .header("Authorization", bearer(tokenTecnico)))
                .andReturn()));
        assertEquals(0L, contar("SELECT count(*) FROM sessoes WHERE usuario_id=?", tecnicoAId));
        assertTrue(encoder.matches(
                novaSenha,
                db.queryForObject("SELECT senha_hash FROM usuarios WHERE id=?", String.class, tecnicoAId)));
        assertEquals("Tecnico A ficticio", db.queryForObject(
                "SELECT nome FROM usuarios WHERE id=?",
                String.class,
                tecnicoAId));
        assertEquals("TECNICO", db.queryForObject(
                "SELECT perfil FROM usuarios WHERE id=?",
                String.class,
                tecnicoAId));
        assertEquals("ALTERAR_SENHA_USUARIO", db.queryForObject(
                "SELECT acao FROM auditoria WHERE alvo_id=? ORDER BY id DESC LIMIT 1",
                String.class,
                tecnicoAId));

        assertEquals(401, status(executar(
                post("/api/v1/auth/login"),
                Map.of("empresa", empresaA.cnpj(), "email", tecnicoAEmail, "senha", SENHA),
                null)));
        assertEquals(200, status(executar(
                post("/api/v1/auth/login"),
                Map.of("empresa", empresaA.cnpj(), "email", tecnicoAEmail, "senha", novaSenha),
                null)));
    }

    @Test
    void dashboardDeveRetornarContagensPorTipoRevisaoEAtualizacaoDoTenantAutenticado()
            throws Exception {
        String tokenGerenteA = autenticar(empresaA, gerenteAEmail);
        String tokenGerenteB = autenticar(empresaB, gerenteBEmail);
        long clienteA = criarCliente(tokenGerenteA, "CLI-DASH-A", "Cliente dashboard A");
        long clienteB = criarCliente(tokenGerenteB, "CLI-DASH-B", "Cliente dashboard B");
        criarEquipamento(tokenGerenteA, clienteA, "DVR_NVR", 1, "DVR dashboard", Map.of("portaHttp", 8080));
        criarEquipamento(tokenGerenteA, clienteA, "CENTRAL_ALARME", 1, "Central dashboard", Map.of("porta", 9000));
        criarEquipamento(tokenGerenteB, clienteB, "DVR_NVR", 1, "DVR empresa B", Map.of("portaHttp", 8080));

        MvcResult resultado = mockMvc.perform(
                get("/api/v1/dashboard")
                        .header("Authorization", bearer(tokenGerenteA)))
                .andReturn();
        assertEquals(200, status(resultado));
        Map<String, Object> dashboard = Json.ler(resultado.getResponse().getContentAsString());
        assertEquals(1L, numero(dashboard, "clientes"));
        assertEquals(2L, numero(dashboard, "equipamentos"));
        assertEquals(1L, numero(Json.ler(Json.escrever(dashboard.get("equipamentosPorTipo"))), "DVR_NVR"));
        assertEquals(1L, numero(Json.ler(Json.escrever(dashboard.get("equipamentosPorTipo"))), "CENTRAL_ALARME"));
        assertTrue(numero(dashboard, "revisao") >= 3);
        assertNotNull(dashboard.get("atualizadoEm"));
        assertEquals(403, status(mockMvc.perform(
                get("/api/v1/dashboard")
                        .header("Authorization", bearer(autenticar(empresaA, tecnicoAEmail))))
                .andReturn()));
    }

    private long criarCliente(String token, String codigo, String nome) throws Exception {
        MvcResult resultado = executar(
                post("/api/v1/clientes"),
                Map.of("codigo", codigo, "nome", nome),
                token);
        assertEquals(201, status(resultado));
        return numero(Json.ler(resultado.getResponse().getContentAsString()), "id");
    }

    private void criarEquipamento(
            String token,
            long clienteId,
            String tipo,
            int sequencia,
            String nome,
            Map<String, Object> dadosEquipamento) throws Exception {
        MvcResult resultado = executar(
                post("/api/v1/clientes/" + clienteId + "/equipamentos"),
                Map.of(
                        "tipo", tipo,
                        "sequencia", sequencia,
                        "nome", nome,
                        "dados", dadosEquipamento),
                token);
        assertEquals(201, status(resultado));
    }

    private String autenticar(Empresa empresa, String email) throws Exception {
        Map<String, Object> credenciais = new LinkedHashMap<>();
        credenciais.put("empresa", empresa.cnpj());
        credenciais.put("email", email);
        credenciais.put("senha", SENHA);
        MvcResult resultado = executar(post("/api/v1/auth/login"), credenciais, null);
        assertEquals(200, status(resultado));
        return (String) Json.ler(resultado.getResponse().getContentAsString()).get("accessToken");
    }

    private MvcResult executar(
            org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder requisicao,
            Object corpo,
            String token) throws Exception {
        var pronta = requisicao.contentType(MediaType.APPLICATION_JSON)
                .content(Json.escrever(corpo));
        if (token != null) {
            pronta.header("Authorization", bearer(token));
        }
        return mockMvc.perform(pronta).andReturn();
    }

    private long contar(String sql, Object... parametros) {
        return db.queryForObject(sql, Long.class, parametros);
    }

    private static String bearer(String token) {
        return "Bearer " + token;
    }

    private static int status(MvcResult resultado) throws Exception {
        return resultado.getResponse().getStatus();
    }

    private static long numero(Map<String, Object> objeto, String chave) {
        return ((Number) objeto.get(chave)).longValue();
    }

    private static List<Map<String, Object>> lerLista(String json) throws Exception {
        return new tools.jackson.databind.ObjectMapper().readValue(
                json,
                new tools.jackson.core.type.TypeReference<List<Map<String, Object>>>() {
                });
    }
}
