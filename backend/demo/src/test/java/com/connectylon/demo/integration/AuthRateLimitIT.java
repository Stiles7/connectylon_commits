package com.connectylon.demo.integration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import java.nio.charset.StandardCharsets;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import com.connectylon.demo.integration.support.PostgreSqlTestContainerConfiguration;
import com.connectylon.demo.service.AuthRateLimitExceededException;
import com.connectylon.demo.service.AuthRateLimitService;
import com.connectylon.demo.service.Json;

@SpringBootTest(properties = {
        "connectylon.auth-rate-limit.window-seconds=120",
        "connectylon.auth-rate-limit.max-ip-requests=2",
        "connectylon.auth-rate-limit.max-pair-failures=2"
})
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(PostgreSqlTestContainerConfiguration.class)
class AuthRateLimitIT {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private JdbcTemplate db;

    @Autowired
    private Environment environment;

    @Test
    void deveResponder429ComRecuperacaoTemporariaAoExcederLimitePorIp() throws Exception {
        String conteudo = """
                {"empresa":"12345678000195","email":"ausente@example.invalid","senha":"Senha-ficticia-93!"}
                """;
        int primeira = requisitarLogin(conteudo, "198.51.100.201");
        int segunda = requisitarLogin(conteudo, "198.51.100.201");
        var terceira = mockMvc.perform(
                post("/api/v1/auth/login")
                        .with(endereco("198.51.100.201"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(conteudo.getBytes(StandardCharsets.UTF_8)))
                .andReturn()
                .getResponse();

        assertEquals(401, primeira);
        assertEquals(401, segunda);
        assertEquals(429, terceira.getStatus());
        assertNotNull(terceira.getHeader("Retry-After"));
        var corpo = Json.ler(terceira.getContentAsString());
        assertEquals(429, corpo.get("codigo"));
        assertEquals("Muitas tentativas. Tente novamente mais tarde.", corpo.get("mensagem"));
        var quarta = mockMvc.perform(
                post("/api/v1/auth/login")
                        .with(endereco("198.51.100.201"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(conteudo.getBytes(StandardCharsets.UTF_8)))
                .andReturn()
                .getResponse();
        assertEquals(429, quarta.getStatus());
        var quartaCorpo = Json.ler(quarta.getContentAsString());
        assertEquals(429, quartaCorpo.get("codigo"));
        assertEquals("Muitas tentativas. Tente novamente mais tarde.", quartaCorpo.get("mensagem"));
        assertEquals(
                1L,
                db.queryForObject(
                        "SELECT count(*) FROM auth_rate_limit_buckets WHERE tipo='IP' AND tentativas=4",
                        Long.class));
        assertEquals(
                1L,
                db.queryForObject(
                        "SELECT count(*) FROM auth_eventos WHERE evento='RATE_LIMIT_IP'",
                        Long.class),
                "Bloqueios repetidos não devem gerar um evento por requisição");
    }

    @Test
    void deveCompartilharContadorEntreInstanciasDoLimitador() {
        AuthRateLimitService primeira = new AuthRateLimitService(db, environment, 120, 2, 2);
        AuthRateLimitService segunda = new AuthRateLimitService(db, environment, 120, 2, 2);

        primeira.admitirEndereco("198.51.100.202");
        segunda.admitirEndereco("198.51.100.202");

        assertThrows(
        AuthRateLimitExceededException.class,
        () -> primeira.admitirEndereco("198.51.100.202"),
        "Contadores em instâncias diferentes devem compartilhar o limite via PostgreSQL");
    }

    private int requisitarLogin(String conteudo, String endereco) throws Exception {
        return mockMvc.perform(
                post("/api/v1/auth/login")
                        .with(endereco(endereco))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(conteudo.getBytes(StandardCharsets.UTF_8)))
                .andReturn()
                .getResponse()
                .getStatus();
    }

    private RequestPostProcessor endereco(String endereco) {
        return request -> {
            request.setRemoteAddr(endereco);
            return request;
        };
    }
}
