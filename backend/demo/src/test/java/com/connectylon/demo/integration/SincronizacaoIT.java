package com.connectylon.demo.integration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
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
class SincronizacaoIT {

    private static final String SENHA = "Senha-Sync-Ficticia-91!";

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
        empresaA = dados.criarEmpresa("sync-a");
        empresaB = dados.criarEmpresa("sync-b");
        gerenteAEmail = dados.novoEmail("gerente-a");
        gerenteBEmail = dados.novoEmail("gerente-b");
        tecnicoAEmail = dados.novoEmail("tecnico-a");
        dados.criarUsuario(empresaA, "Gerente sync A", gerenteAEmail, SENHA, "GERENCIA", true);
        dados.criarUsuario(empresaB, "Gerente sync B", gerenteBEmail, SENHA, "GERENCIA", true);
        tecnicoAId = dados.criarUsuario(empresaA, "Tecnico sync A", tecnicoAEmail, SENHA, "TECNICO", true);
    }

    @AfterEach
    void limparFixture() {
        dados.limpar();
    }

    @Test
    void snapshotDeveIsolarTenantExporRevisaoEManterConfirmacaoMonotonica() throws Exception {
        String tokenGerenteA = autenticar(empresaA, gerenteAEmail);
        String tokenTecnicoA = autenticar(empresaA, tecnicoAEmail);
        String tokenGerenteB = autenticar(empresaB, gerenteBEmail);
        long clienteA = criarCliente(tokenGerenteA, "SYNC-A-01", "Cliente sync A");
        long clienteB = criarCliente(tokenGerenteB, "SYNC-B-01", "Cliente sync B");
        criarEquipamento(tokenGerenteA, clienteA, "DVR da empresa A");
        criarEquipamento(tokenGerenteB, clienteB, "DVR da empresa B");

        MvcResult status = mockMvc.perform(
                get("/api/v1/sync/status")
                        .header("Authorization", bearer(tokenTecnicoA)))
                .andReturn();
        assertEquals(200, status(status));
        Map<String, Object> statusJson = Json.ler(status.getResponse().getContentAsString());
        long revisaoAtual = numero(statusJson, "revisao");
        assertTrue(revisaoAtual > 0);
        assertTrue(statusJson.containsKey("atualizadoEm"));

        MvcResult snapshot = mockMvc.perform(
                get("/api/v1/sync/snapshot")
                        .queryParam("dispositivo", "tablet-ficticio-a")
                        .header("Authorization", bearer(tokenTecnicoA)))
                .andReturn();
        assertEquals(200, status(snapshot));
        Map<String, Object> snapshotJson = Json.ler(snapshot.getResponse().getContentAsString());
        assertEquals(revisaoAtual, numero(snapshotJson, "revisao"));
        assertEquals(1, lista(snapshotJson.get("clientes")).size());
        assertEquals("Cliente sync A", mapa(lista(snapshotJson.get("clientes")).get(0)).get("nome"));
        assertEquals(1, lista(snapshotJson.get("equipamentos")).size());
        assertEquals(
                "DVR da empresa A",
                mapa(lista(snapshotJson.get("equipamentos")).get(0)).get("nome"));
        assertTrue(snapshotJson.containsKey("atualizadoEm"));
        assertEquals(
                1L,
                contar(
                        "SELECT count(*) FROM dispositivos WHERE usuario_id=? AND identificador='tablet-ficticio-a' AND ativo",
                        tecnicoAId));
        assertEquals(
                clienteA,
                db.queryForObject(
                        "SELECT id FROM clientes WHERE empresa_id=? AND codigo='SYNC-A-01'",
                        Long.class,
                        empresaA.id()));

        assertEquals(200, confirmar(tokenTecnicoA, revisaoAtual, "tablet-ficticio-a"));
        assertEquals(200, confirmar(tokenTecnicoA, 0, "tablet-ficticio-a"));
        assertEquals(
                revisaoAtual,
                db.queryForObject(
                        "SELECT ultima_revisao FROM dispositivos WHERE usuario_id=? AND identificador='tablet-ficticio-a'",
                        Long.class,
                        tecnicoAId));
        assertEquals(
                2L,
                contar(
                        "SELECT count(*) FROM auditoria WHERE empresa_id=? AND acao='SYNC_CONFIRMAR'",
                        empresaA.id()));

        assertEquals(200, status(mockMvc.perform(
                get("/api/v1/dispositivos")
                        .header("Authorization", bearer(tokenGerenteA)))
                .andReturn()));
        assertEquals(403, status(mockMvc.perform(
                get("/api/v1/dispositivos")
                        .header("Authorization", bearer(tokenTecnicoA)))
                .andReturn()));
    }

    @Test
    void bloqueioDeDispositivoDeveNegarNovoSnapshotRevogarSessoesEIsolarEmpresas() throws Exception {
        String tokenGerenteA = autenticar(empresaA, gerenteAEmail);
        String tokenGerenteB = autenticar(empresaB, gerenteBEmail);
        String tokenTecnico = autenticar(empresaA, tecnicoAEmail);
        String identificador = "celular-ficticio-a";
        assertEquals(200, status(mockMvc.perform(
                get("/api/v1/sync/snapshot")
                        .queryParam("dispositivo", identificador)
                        .header("Authorization", bearer(tokenTecnico)))
                .andReturn()));
        long dispositivoId = db.queryForObject(
                "SELECT id FROM dispositivos WHERE usuario_id=? AND identificador=?",
                Long.class,
                tecnicoAId,
                identificador);

        assertEquals(404, status(executar(
                patch("/api/v1/dispositivos/" + dispositivoId),
                Map.of("ativo", false),
                tokenGerenteB)));
        assertTrue(db.queryForObject(
                "SELECT ativo FROM dispositivos WHERE id=?",
                Boolean.class,
                dispositivoId));

        assertEquals(200, status(executar(
                patch("/api/v1/dispositivos/" + dispositivoId),
                Map.of("ativo", false),
                tokenGerenteA)));
        assertEquals(0L, contar("SELECT count(*) FROM sessoes WHERE usuario_id=?", tecnicoAId));
        assertEquals(401, status(mockMvc.perform(
                get("/api/v1/sync/status")
                        .header("Authorization", bearer(tokenTecnico)))
                .andReturn()));

        String novoToken = autenticar(empresaA, tecnicoAEmail);
        assertEquals(403, status(mockMvc.perform(
                get("/api/v1/sync/snapshot")
                        .queryParam("dispositivo", identificador)
                        .header("Authorization", bearer(novoToken)))
                .andReturn()));
        assertEquals(200, status(executar(
                patch("/api/v1/dispositivos/" + dispositivoId),
                Map.of("ativo", true),
                tokenGerenteA)));
        assertEquals(200, status(mockMvc.perform(
                get("/api/v1/sync/snapshot")
                        .queryParam("dispositivo", identificador)
                        .header("Authorization", bearer(novoToken)))
                .andReturn()));
        assertTrue(db.queryForObject(
                "SELECT ativo FROM dispositivos WHERE id=?",
                Boolean.class,
                dispositivoId));
    }

    @Test
    void consultasOfflineDevemSerIdempotentesEIsoladas() throws Exception {
        String gerente = autenticar(empresaA, gerenteAEmail);
        String tecnico = autenticar(empresaA, tecnicoAEmail);
        String outro = autenticar(empresaB, gerenteBEmail);
        long cliente = criarCliente(gerente, "OFFLINE-A", "Cliente offline A");
        long clienteB = criarCliente(outro, "OFFLINE-B", "Cliente offline B");
        String dispositivo = "offline-ficticio";
        String rota = "/api/v1/sync/consultas-offline";
        var evento = Map.of("eventoId", java.util.UUID.randomUUID().toString(),
                "clienteId", cliente, "ocorridoEm", java.time.Instant.now().toString());
        var lote = Map.of("dispositivo", dispositivo, "eventos", List.of(evento));
        assertEquals(403, status(executar(post(rota), lote, tecnico)));
        assertEquals(200, status(mockMvc.perform(get("/api/v1/sync/snapshot")
                .queryParam("dispositivo", dispositivo).header("Authorization", bearer(tecnico))).andReturn()));
        assertEquals(403, status(executar(post(rota), lote, gerente)));
        assertEquals(200, status(executar(post(rota), lote, tecnico)));
        assertEquals(200, status(executar(post(rota), lote, tecnico)));
        assertEquals(1L, contar("SELECT count(*) FROM auditoria WHERE empresa_id=? AND acao='CONSULTA_CLIENTE_OFFLINE'", empresaA.id()));
        var eventoB = Map.of("eventoId", java.util.UUID.randomUUID().toString(),
                "clienteId", clienteB, "ocorridoEm", java.time.Instant.now().toString());
        assertEquals(404, status(executar(post(rota), Map.of("dispositivo", dispositivo,
                "eventos", List.of(eventoB)), tecnico)));
        assertEquals(1L, contar("SELECT count(*) FROM auditoria WHERE empresa_id=? AND acao='CONSULTA_CLIENTE_OFFLINE'", empresaA.id()));
        db.update("UPDATE dispositivos SET ativo=false WHERE usuario_id=? AND identificador=?", tecnicoAId, dispositivo);
        assertEquals(403, status(executar(post(rota), lote, tecnico)));
    }

    private long criarCliente(String token, String codigo, String nome) throws Exception {
        MvcResult resultado = executar(
                post("/api/v1/clientes"),
                Map.of("codigo", codigo, "nome", nome),
                token);
        assertEquals(201, status(resultado));
        return numero(Json.ler(resultado.getResponse().getContentAsString()), "id");
    }

    private void criarEquipamento(String token, long clienteId, String nome) throws Exception {
        MvcResult resultado = executar(
                post("/api/v1/clientes/" + clienteId + "/equipamentos"),
                Map.of(
                        "tipo", "DVR_NVR",
                        "sequencia", 1,
                        "nome", nome,
                        "dados", Map.of("portaHttp", 8080)),
                token);
        assertEquals(201, status(resultado));
    }

    private int confirmar(String token, long revisao, String dispositivo) throws Exception {
        return status(executar(
                post("/api/v1/sync/confirmar"),
                Map.of("revisao", revisao, "dispositivo", dispositivo),
                token));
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

    private static List<?> lista(Object valor) {
        assertTrue(valor instanceof List<?>);
        return (List<?>) valor;
    }

    private static Map<String, Object> mapa(Object valor) {
        assertTrue(valor instanceof Map<?, ?>);
        Map<String, Object> resultado = new LinkedHashMap<>();
        ((Map<?, ?>) valor).forEach((chave, item) -> {
            assertTrue(chave instanceof String);
            resultado.put((String) chave, item);
        });
        return resultado;
    }
}
