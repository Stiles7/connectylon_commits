package com.connectylon.demo.integration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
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
import org.springframework.mock.web.MockMultipartFile;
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
class ImportacaoFluxoIT {

    private static final String SENHA = "Senha-Importacao-Ficticia-91!";
    private static final String ARQUIVO_VALIDO = """
            000701 Cliente Moni Ficticio
            DVR 1
            IP / PORTA INTERNO
            ENDERECO IPV4 - 192.168.20.10
            PORTA HTTP - 8080
            """;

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

    @BeforeEach
    void prepararFixture() {
        dados = new DadosSegurancaFicticios(db, encoder);
        empresaA = dados.criarEmpresa("importacao-a");
        empresaB = dados.criarEmpresa("importacao-b");
        gerenteAEmail = dados.novoEmail("gerente-a");
        gerenteBEmail = dados.novoEmail("gerente-b");
        dados.criarUsuario(empresaA, "Gerente importacao A", gerenteAEmail, SENHA, "GERENCIA", true);
        dados.criarUsuario(empresaB, "Gerente importacao B", gerenteBEmail, SENHA, "GERENCIA", true);
    }

    @AfterEach
    void limparFixture() {
        dados.limpar();
    }

    @Test
    void deveCalcularTotaisGlobaisEFiltrarAntesDaPaginacao() throws Exception {
        String token = autenticar(empresaA, gerenteAEmail);
        String tokenB = autenticar(empresaB, gerenteBEmail);
        db.update("""
                INSERT INTO clientes(empresa_id,codigo,nome)
                SELECT ?, 'SEM-' || n, 'A Cliente ' || n FROM generate_series(1,51) n
                """, empresaA.id());
        db.update("INSERT INTO clientes(empresa_id,codigo,nome,ativo) VALUES (?,?,?,false)",
                empresaA.id(),"INATIVO","B Cliente inativo");
        assertEquals(201,status(executar(post("/api/v1/clientes"),
                Map.of("codigo","COM","nome","Z Cliente completo","dadosTecnicos","Texto de teste"),token)));
        var dash = lerResumo("/api/v1/dashboard",token);
        assertEquals(53L,numero(dash,"clientesTotal"));
        assertEquals(52L,numero(dash,"clientes"));
        assertEquals(1L,numero(dash,"clientesTextuais"));
        assertEquals(51L,numero(dash,"clientesSemDados"));
        assertEquals(1L,numero(dash,"clientesInativos"));
        assertEquals(0L,numero(lerResumo("/api/v1/dashboard",tokenB),"clientesTotal"));
        var filtrado = mockMvc.perform(get("/api/v1/clientes")
                .param("filtro","complete").param("page","0").param("size","50")
                .header("Authorization",bearer(token))).andReturn();
        assertEquals(200,status(filtrado));
        assertTrue(filtrado.getResponse().getContentAsString().contains("Z Cliente completo"));
        assertFalse(filtrado.getResponse().getContentAsString().contains("A Cliente"));
        assertEquals(400,status(mockMvc.perform(get("/api/v1/clientes").param("filtro","invalido")
                .header("Authorization",bearer(token))).andReturn()));
        String emailTec = dados.novoEmail("tecnico-totais");
        dados.criarUsuario(empresaA,"Técnico",emailTec,SENHA,"TECNICO",true);
        String tecnico = autenticar(empresaA,emailTec);
        var inativos = mockMvc.perform(get("/api/v1/clientes").param("filtro","inactive")
                .header("Authorization",bearer(tecnico))).andReturn();
        assertEquals(200,status(inativos));
        assertEquals("[]",inativos.getResponse().getContentAsString().trim());
        assertEquals(403,status(mockMvc.perform(get("/api/v1/auditoria/resumo")
                .header("Authorization",bearer(tecnico))).andReturn()));

        var antes = lerResumo("/api/v1/auditoria/resumo",token);
        long ator = db.queryForObject("SELECT id FROM usuarios WHERE empresa_id=? AND email=?",
                Long.class,empresaA.id(),gerenteAEmail);
        db.update("""
                INSERT INTO auditoria(empresa_id,usuario_id,acao)
                SELECT ?, ?, 'CONSULTA_CLIENTE' FROM generate_series(1,130)
                """,empresaA.id(),ator);
        db.update("""
                INSERT INTO auditoria(empresa_id,usuario_id,acao)
                SELECT ?, ?, 'EDITAR_CLIENTE' FROM generate_series(1,7)
                """,empresaA.id(),ator);
        var depois = lerResumo("/api/v1/auditoria/resumo",token);
        assertEquals(numero(antes,"total")+137,numero(depois,"total"));
        assertEquals(numero(antes,"consultas")+130,numero(depois,"consultas"));
        assertEquals(numero(antes,"alteracoes")+7,numero(depois,"alteracoes"));
        assertEquals(2L,numero(depois,"acessos"));
        assertEquals(0L,numero(lerResumo("/api/v1/auditoria/resumo",tokenB),"total"));
        assertEquals(1L,numero(lerResumo("/api/v1/auditoria/resumo",tokenB),"acessos"));
        for (int pagina=0; pagina<2; pagina++) {
            assertEquals(200,status(mockMvc.perform(get("/api/v1/auditoria").param("page",String.valueOf(pagina))
                    .header("Authorization",bearer(token))).andReturn()));
            assertEquals(depois,lerResumo("/api/v1/auditoria/resumo",token));
        }
    }

    private Map<String,Object> lerResumo(String rota,String token) throws Exception {
        var res = mockMvc.perform(get(rota).header("Authorization",bearer(token))).andReturn();
        assertEquals(200,status(res));
        return Json.ler(res.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    @Test
    void deveImportarTextoEmLotePreservarHistoricoEIsolarEmpresa() throws Exception {
        String token = autenticar(empresaA, gerenteAEmail);
        String tokenB = autenticar(empresaB, gerenteBEmail);
        String original = "M-0000 I-0000\r\n\r\n\tCampo  -  texto fictício\r\n";
        String novo = "Campo - atualizado\n";
        var previa = mockMvc.perform(multipart("/api/v1/importacoes/textual")
                .file(arquivo("lote.txt", "00450 Cliente A\r\n"+original+"00451 Cliente B\nOutro texto\n"))
                .header("Authorization", bearer(token))).andReturn();
        assertEquals(201,status(previa));
        var p = Json.ler(previa.getResponse().getContentAsString(StandardCharsets.UTF_8));
        assertEquals("TEXTUAL",p.get("modo"));
        assertEquals(2,lista(p.get("itens")).size());
        assertEquals(original,mapa(lista(p.get("itens")).get(0)).get("dadosTecnicos"));
        assertEquals(0L,contar("SELECT count(*) FROM clientes WHERE empresa_id=?",empresaA.id()));
        var selecao = Map.of("itens",List.of(Map.of("codigo","00450","alteracoes",List.of("registro"))));
        assertEquals(200,status(executar(post("/api/v1/importacoes/"+numero(p,"id")+"/confirmar"),selecao,token)));
        assertEquals(1L,contar("SELECT count(*) FROM clientes WHERE empresa_id=?",empresaA.id()));
        long cid = db.queryForObject("SELECT id FROM clientes WHERE empresa_id=? AND codigo='00450'",Long.class,empresaA.id());
        String cipher=db.queryForObject("SELECT dados_tecnicos_cifrados FROM clientes WHERE id=?",String.class,cid);
        assertFalse(cipher.contains("Campo"));
        var detalhe = mockMvc.perform(get("/api/v1/clientes/"+cid).header("Authorization",bearer(token))).andReturn();
        assertEquals(original,Json.ler(detalhe.getResponse().getContentAsString(StandardCharsets.UTF_8)).get("dadosTecnicos"));
        var segunda=mockMvc.perform(multipart("/api/v1/importacoes/textual").file(arquivo("lote.txt","00450 Cliente A\n"+novo))
                .header("Authorization",bearer(token))).andReturn();
        assertEquals(201,status(segunda));
        var p2=Json.ler(segunda.getResponse().getContentAsString(StandardCharsets.UTF_8));
        assertEquals(original,mapa(lista(p2.get("itens")).get(0)).get("anterior"));
        assertEquals(200,status(executar(post("/api/v1/importacoes/"+numero(p2,"id")+"/confirmar"),selecao,token)));
        var historico=mockMvc.perform(get("/api/v1/clientes/"+cid+"/historico-textual").header("Authorization",bearer(token))).andReturn();
        assertEquals(200,status(historico));
        long hid=db.queryForObject("SELECT id FROM historico_textual_clientes WHERE cliente_id=?",Long.class,cid);
        var antiga=mockMvc.perform(get("/api/v1/clientes/"+cid+"/historico-textual/"+hid).header("Authorization",bearer(token))).andReturn();
        assertEquals(original,Json.ler(antiga.getResponse().getContentAsString(StandardCharsets.UTF_8)).get("dadosTecnicos"));
        var proibida=mockMvc.perform(get("/api/v1/clientes/"+cid+"/historico-textual/"+hid).header("Authorization",bearer(tokenB))).andReturn();
        assertEquals(404,status(proibida));
        String emailTec=dados.novoEmail("tecnico-textual");
        dados.criarUsuario(empresaA,"Técnico fictício",emailTec,SENHA,"TECNICO",true);
        String tecnico=autenticar(empresaA,emailTec);
        var leitura=mockMvc.perform(get("/api/v1/clientes/"+cid).header("Authorization",bearer(tecnico))).andReturn();
        assertEquals(200,status(leitura));
        assertEquals(novo,Json.ler(leitura.getResponse().getContentAsString(StandardCharsets.UTF_8)).get("dadosTecnicos"));
        assertEquals(403,status(mockMvc.perform(get("/api/v1/clientes/"+cid+"/historico-textual").header("Authorization",bearer(tecnico))).andReturn()));
        assertEquals(403,status(executar(patch("/api/v1/clientes/"+cid),Map.of("versao",2,"dadosTecnicos","sem permissão"),tecnico)));
        long consultas = contar("SELECT count(*) FROM auditoria WHERE empresa_id=? AND acao='CONSULTA_CLIENTE' AND alvo_id=?",empresaA.id(),cid);
        var resumo = mockMvc.perform(get("/api/v1/clientes/"+cid+"/resumo").header("Authorization",bearer(token))).andReturn();
        assertEquals(200,status(resumo));
        var metadata=Json.ler(resumo.getResponse().getContentAsString(StandardCharsets.UTF_8));
        assertEquals(Boolean.TRUE,metadata.get("textual"));
        assertFalse(metadata.containsKey("dadosTecnicos"));
        assertEquals(consultas,contar("SELECT count(*) FROM auditoria WHERE empresa_id=? AND acao='CONSULTA_CLIENTE' AND alvo_id=?",empresaA.id(),cid));
        assertEquals(403,status(mockMvc.perform(get("/api/v1/clientes/"+cid+"/resumo").header("Authorization",bearer(tecnico))).andReturn()));
        assertEquals(404,status(mockMvc.perform(get("/api/v1/clientes/"+cid+"/resumo").header("Authorization",bearer(tokenB))).andReturn()));
        var audit=mockMvc.perform(get("/api/v1/auditoria").header("Authorization",bearer(token))).andReturn();
        assertEquals(200,status(audit));
        String auditJson=audit.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertTrue(auditJson.contains("\"usuario_nome\":\"Gerente importacao A\""));
        assertTrue(auditJson.contains("\"registro_codigo\":\"00450\""));
        assertTrue(auditJson.contains("\"registro_nome\":\"Cliente A\""));
        assertFalse(auditJson.contains("Campo - atualizado"));
        var auditB=mockMvc.perform(get("/api/v1/auditoria").header("Authorization",bearer(tokenB))).andReturn();
        assertFalse(auditB.getResponse().getContentAsString(StandardCharsets.UTF_8).contains("Cliente A"));

    }

    @Test
    void deveCriarPreviaConfirmarSelecaoEManterConfirmacaoIdempotente() throws Exception {
        String token = autenticar(empresaA, gerenteAEmail);
        MvcResult previa = enviar(ARQUIVO_VALIDO, token);

        assertEquals(201, status(previa));
        Map<String, Object> resposta = Json.ler(previa.getResponse().getContentAsString());
        long importacaoId = numero(resposta, "id");
        Map<String, Object> item = mapa(lista(resposta.get("itens")).get(0));
        assertEquals("000701", item.get("codigo"));
        assertTrue(lista(item.get("pendencias")).isEmpty());
        assertEquals(1, lista(item.get("alteracoes")).size());
        String chaveEquipamento = (String) mapa(lista(item.get("alteracoes")).get(0)).get("id");
        assertEquals("DVR_NVR:1:novo", chaveEquipamento);

        Map<String, Object> selecao = Map.of(
                "itens",
                List.of(Map.of("codigo", "000701", "alteracoes", List.of(chaveEquipamento))));
        MvcResult confirmacao = executar(post("/api/v1/importacoes/" + importacaoId + "/confirmar"), selecao, token);
        assertEquals(200, status(confirmacao));
        assertEquals("CONFIRMADA", Json.ler(confirmacao.getResponse().getContentAsString()).get("status"));
        assertEquals(1L, contar(
                "SELECT count(*) FROM clientes WHERE empresa_id=? AND codigo='000701'",
                empresaA.id()));
        assertEquals(1L, contar(
                "SELECT count(*) FROM equipamentos e JOIN clientes c ON c.id=e.cliente_id WHERE c.empresa_id=? AND c.codigo='000701'",
                empresaA.id()));

        MvcResult repetida = executar(post("/api/v1/importacoes/" + importacaoId + "/confirmar"), selecao, token);
        assertEquals(200, status(repetida));
        assertEquals(1L, contar(
                "SELECT count(*) FROM clientes WHERE empresa_id=? AND codigo='000701'",
                empresaA.id()));
        assertEquals(1L, contar(
                "SELECT count(*) FROM auditoria WHERE empresa_id=? AND acao='CONFIRMAR_IMPORTACAO' AND alvo_id=?",
                empresaA.id(),
                importacaoId));
        assertEquals(0L, contar(
                "SELECT count(*) FROM importacoes WHERE id=? AND previa_cifrada LIKE '%Cliente Moni%'",
                importacaoId));
    }

    @Test
    void deveAtualizarSomenteAlteracoesSelecionadasIncluindoNomeDoEquipamento() throws Exception {
        String token = autenticar(empresaA, gerenteAEmail);
        long clienteId = criarCliente(token, "000702", "Cliente existente ficticio");
        long equipamentoId = criarEquipamento(token, clienteId, "Gravador original", 80);

        MvcResult previa = enviar(ARQUIVO_VALIDO.replace("000701", "000702"), token);
        assertEquals(201, status(previa));
        Map<String, Object> resposta = Json.ler(previa.getResponse().getContentAsString());
        long importacaoId = numero(resposta, "id");
        Map<String, Object> item = mapa(lista(resposta.get("itens")).get(0));
        List<String> chaves = new ArrayList<>();
        for (Object alteracao : lista(item.get("alteracoes"))) {
            chaves.add((String) mapa(alteracao).get("id"));
        }
        assertTrue(chaves.contains("DVR_NVR:1:nome"));
        assertTrue(chaves.contains("DVR_NVR:1:portaHttp"));

        MvcResult confirmacao = executar(
                post("/api/v1/importacoes/" + importacaoId + "/confirmar"),
                Map.of(
                        "itens",
                        List.of(Map.of("codigo", "000702", "alteracoes", List.of("DVR_NVR:1:nome")))),
                token);
        assertEquals(200, status(confirmacao));
        Map<String, Object> equipamento = db.queryForMap(
                "SELECT nome,versao FROM equipamentos WHERE id=?",
                equipamentoId);
        assertEquals("DVR 1", equipamento.get("nome"));
        assertEquals(1L, ((Number) equipamento.get("versao")).longValue());
        MvcResult detalhe = mockMvc.perform(
                get("/api/v1/clientes/" + clienteId)
                        .header("Authorization", bearer(token)))
                .andReturn();
        assertEquals(200, status(detalhe));
        Map<String, Object> detalheCliente = Json.ler(detalhe.getResponse().getContentAsString());
        Map<String, Object> equipamentoRetornado = mapa(lista(detalheCliente.get("equipamentos")).get(0));
        assertEquals(80L, numero(mapa(equipamentoRetornado.get("dados")), "portaHttp"));
    }

    @Test
    void devePermitirCorrigirPendenciasAntesDaConfirmacao() throws Exception {
        String token = autenticar(empresaA, gerenteAEmail);
        String arquivoInvalido = ARQUIVO_VALIDO.replace("192.168.20.10", "999.168.20.10");
        MvcResult previa = enviar(arquivoInvalido, token);
        assertEquals(201, status(previa));

        Map<String, Object> resposta = Json.ler(previa.getResponse().getContentAsString());
        long importacaoId = numero(resposta, "id");
        Map<String, Object> item = mapa(lista(resposta.get("itens")).get(0));
        assertFalse(lista(item.get("pendencias")).isEmpty());
        assertEquals(422, status(executar(
                post("/api/v1/importacoes/" + importacaoId + "/confirmar"),
                Map.of(
                        "itens",
                        List.of(Map.of("codigo", "000701", "alteracoes", List.of("DVR_NVR:1:novo")))),
                token)));

        Map<String, Object> equipamentoCorrigido = Map.of(
                "tipo", "DVR_NVR",
                "sequencia", 1,
                "nome", "DVR 1",
                "dados", Map.of("ipInterno", "192.168.20.11", "portaHttp", 8081));
        MvcResult correcao = executar(
                patch("/api/v1/importacoes/" + importacaoId + "/itens/000701"),
                Map.of("nome", "Cliente Moni Ficticio", "equipamentos", List.of(equipamentoCorrigido)),
                token);
        assertEquals(200, status(correcao));
        Map<String, Object> itemCorrigido = mapa(lista(Json.ler(correcao.getResponse().getContentAsString()).get("itens")).get(0));
        assertTrue(
                lista(itemCorrigido.get("pendencias")).isEmpty(),
                "A correção válida deve remover as pendências: " + itemCorrigido.get("pendencias"));
        String chave = (String) mapa(lista(itemCorrigido.get("alteracoes")).get(0)).get("id");

        assertEquals(200, status(executar(
                post("/api/v1/importacoes/" + importacaoId + "/confirmar"),
                Map.of(
                        "itens",
                        List.of(Map.of("codigo", "000701", "alteracoes", List.of(chave)))),
                token)));
        assertEquals(1L, contar(
                "SELECT count(*) FROM clientes WHERE empresa_id=? AND codigo='000701'",
                empresaA.id()));
    }

    @Test
    void deveIsolarPreviaPorEmpresaERejeitarPreviaDesatualizada() throws Exception {
        String tokenA = autenticar(empresaA, gerenteAEmail);
        String tokenB = autenticar(empresaB, gerenteBEmail);
        MvcResult previa = enviar(ARQUIVO_VALIDO, tokenA);
        long importacaoId = numero(Json.ler(previa.getResponse().getContentAsString()), "id");

        assertEquals(404, status(mockMvc.perform(
                get("/api/v1/importacoes/" + importacaoId)
                        .header("Authorization", bearer(tokenB)))
                .andReturn()));
        assertEquals(404, status(mockMvc.perform(
                post("/api/v1/importacoes/" + importacaoId + "/cancelar")
                        .header("Authorization", bearer(tokenB)))
                .andReturn()));

        criarCliente(tokenA, "CLI-REVISAO", "Mutacao que invalida a previa");
        assertEquals(409, status(executar(
                post("/api/v1/importacoes/" + importacaoId + "/confirmar"),
                Map.of(
                        "itens",
                        List.of(Map.of("codigo", "000701", "alteracoes", List.of("DVR_NVR:1:novo")))),
                tokenA)));
        assertEquals(0L, contar(
                "SELECT count(*) FROM clientes WHERE empresa_id=? AND codigo='000701'",
                empresaA.id()));
    }

    @Test
    void deveSerializarConfirmacoesConcorrentesSemDuplicarCadastros() throws Exception {
        String token = autenticar(empresaA, gerenteAEmail);
        MvcResult previa = enviar(ARQUIVO_VALIDO, token);
        Map<String, Object> resposta = Json.ler(previa.getResponse().getContentAsString());
        long importacaoId = numero(resposta, "id");
        Map<String, Object> item = mapa(lista(resposta.get("itens")).get(0));
        String chave = (String) mapa(lista(item.get("alteracoes")).get(0)).get("id");
        String corpo = Json.escrever(Map.of(
                "itens",
                List.of(Map.of("codigo", "000701", "alteracoes", List.of(chave)))));

        CountDownLatch inicio = new CountDownLatch(1);
        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            Future<Integer> primeira = executor.submit(() -> confirmarQuandoLiberado(inicio, importacaoId, corpo, token));
            Future<Integer> segunda = executor.submit(() -> confirmarQuandoLiberado(inicio, importacaoId, corpo, token));
            inicio.countDown();
            assertEquals(200, primeira.get(10, TimeUnit.SECONDS));
            assertEquals(200, segunda.get(10, TimeUnit.SECONDS));
        } finally {
            executor.shutdownNow();
            assertTrue(executor.awaitTermination(10, TimeUnit.SECONDS));
        }

        assertEquals(1L, contar(
                "SELECT count(*) FROM clientes WHERE empresa_id=? AND codigo='000701'",
                empresaA.id()));
        assertEquals(1L, contar(
                "SELECT count(*) FROM equipamentos e JOIN clientes c ON c.id=e.cliente_id WHERE c.empresa_id=? AND c.codigo='000701'",
                empresaA.id()));
    }

    @Test
    void deveRejeitarLoteAcimaDeCinquentaSemCriarPrevia() throws Exception {
        String token = autenticar(empresaA, gerenteAEmail);
        var pedido = multipart("/api/v1/importacoes");
        for (int i = 0; i < 51; i++) {
            pedido.file(arquivo("cliente-" + i + ".txt", ARQUIVO_VALIDO));
        }
        MvcResult resultado = mockMvc.perform(
                pedido.header("Authorization", bearer(token)))
                .andReturn();

        assertEquals(400, status(resultado));
        assertEquals(0L, contar("SELECT count(*) FROM importacoes WHERE empresa_id=?", empresaA.id()));
    }

    @Test
    void deveCancelarPreviaApagarConteudoERejeitarCodigoDuplicadoNoLote() throws Exception {
        String token = autenticar(empresaA, gerenteAEmail);
        MvcResult previa = enviar(ARQUIVO_VALIDO, token);
        assertEquals(201, status(previa));
        long importacaoId = numero(Json.ler(previa.getResponse().getContentAsString()), "id");

        assertEquals(204, status(mockMvc.perform(
                post("/api/v1/importacoes/" + importacaoId + "/cancelar")
                        .header("Authorization", bearer(token)))
                .andReturn()));
        assertEquals(
                "CANCELADA",
                db.queryForObject("SELECT status FROM importacoes WHERE id=?", String.class, importacaoId));
        MvcResult encerrada = mockMvc.perform(
                get("/api/v1/importacoes/" + importacaoId)
                        .header("Authorization", bearer(token)))
                .andReturn();
        assertEquals(200, status(encerrada));
        Map<String, Object> corpo = Json.ler(encerrada.getResponse().getContentAsString());
        assertTrue(lista(mapa(corpo.get("previa")).get("itens")).isEmpty());
        assertEquals(409, status(executar(
                post("/api/v1/importacoes/" + importacaoId + "/confirmar"),
                Map.of("itens", List.of(Map.of("codigo", "000701", "alteracoes", List.of()))),
                token)));

        MvcResult duplicados = mockMvc.perform(
                multipart("/api/v1/importacoes")
                        .file(arquivo("cliente-a.txt", ARQUIVO_VALIDO))
                        .file(arquivo("cliente-b.txt", ARQUIVO_VALIDO))
                        .header("Authorization", bearer(token)))
                .andReturn();
        assertEquals(409, status(duplicados));
        assertEquals(1L, contar("SELECT count(*) FROM importacoes WHERE empresa_id=?", empresaA.id()));
    }

    private int confirmarQuandoLiberado(
            CountDownLatch inicio,
            long importacaoId,
            String corpo,
            String token) throws Exception {
        assertTrue(inicio.await(5, TimeUnit.SECONDS));
        return mockMvc.perform(
                post("/api/v1/importacoes/" + importacaoId + "/confirmar")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(corpo)
                        .header("Authorization", bearer(token)))
                .andReturn()
                .getResponse()
                .getStatus();
    }

    private MvcResult enviar(String conteudo, String token) throws Exception {
        return mockMvc.perform(
                multipart("/api/v1/importacoes")
                        .file(arquivo("cliente-ficticio.txt", conteudo))
                        .header("Authorization", bearer(token)))
                .andReturn();
    }

    private static MockMultipartFile arquivo(String nome, String conteudo) {
        return new MockMultipartFile(
                "files",
                nome,
                "text/plain",
                conteudo.getBytes(StandardCharsets.UTF_8));
    }

    private long criarCliente(String token, String codigo, String nome) throws Exception {
        MvcResult resultado = executar(
                post("/api/v1/clientes"),
                Map.of("codigo", codigo, "nome", nome),
                token);
        assertEquals(201, status(resultado));
        return numero(Json.ler(resultado.getResponse().getContentAsString()), "id");
    }

    private long criarEquipamento(String token, long clienteId, String nome, int porta) throws Exception {
        MvcResult resultado = executar(
                post("/api/v1/clientes/" + clienteId + "/equipamentos"),
                Map.of(
                        "tipo", "DVR_NVR",
                        "sequencia", 1,
                        "nome", nome,
                        "dados", Map.of("portaHttp", porta)),
                token);
        assertEquals(201, status(resultado));
        return numero(Json.ler(resultado.getResponse().getContentAsString()), "id");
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
