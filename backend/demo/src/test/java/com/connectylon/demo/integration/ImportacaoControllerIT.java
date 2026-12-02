package com.connectylon.demo.integration;

import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.assertNotNull;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import com.connectylon.demo.integration.support.PostgreSqlTestContainerConfiguration;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(PostgreSqlTestContainerConfiguration.class)
class ImportacaoControllerIT {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void deveInicializarMockMvc() {
        assertNotNull(mockMvc);
    }

    @Test
    void deveBloquearImportacaoSemToken() throws Exception {
        String conteudo = """
                00001 Cliente Teste
                DVR 1
                IP / PORTA INTERNO
                ENDERECO IPV4 - 192.168.1.100
                """;

        MockMultipartFile arquivo = new MockMultipartFile(
                "files",
                "cliente-teste.txt",
                "text/plain",
                conteudo.getBytes(StandardCharsets.UTF_8));

        mockMvc.perform(
                multipart("/api/v1/importacoes")
                        .file(arquivo))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void deveBloquearImportacaoComTokenInvalido() throws Exception {
        MockMultipartFile arquivo = new MockMultipartFile(
                "files",
                "cliente-teste.txt",
                "text/plain",
                "00001 Cliente Teste"
                        .getBytes(StandardCharsets.UTF_8));

        mockMvc.perform(
                multipart("/api/v1/importacoes")
                        .file(arquivo)
                        .header(
                                "Authorization",
                                "Bearer token-invalido"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void deveBloquearHistoricoSemToken() throws Exception {
        mockMvc.perform(
                get("/api/v1/importacoes"))
                .andExpect(status().isUnauthorized());
    }
}