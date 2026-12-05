package com.connectylon.demo.integration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.mock.env.MockEnvironment;

import com.connectylon.demo.config.Provisionamento;
import com.connectylon.demo.integration.support.DadosSegurancaFicticios;
import com.connectylon.demo.integration.support.DadosSegurancaFicticios.Empresa;
import com.connectylon.demo.integration.support.PostgreSqlTestContainerConfiguration;

import jakarta.validation.Validator;

@SpringBootTest
@ActiveProfiles("test")
@Import(PostgreSqlTestContainerConfiguration.class)
class ProvisionamentoIT {

    private static final String SENHA_FICTICIA = "Bootstrap-Ficticio-92!";

    @Autowired
    private JdbcTemplate db;

    @Autowired
    private BCryptPasswordEncoder encoder;

    @Autowired
    private Validator validator;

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
    void deveProvisionarGerenteComSenhaBCryptEManterIdempotencia() {
        Empresa empresa = dados.criarEmpresa("bootstrap-valido");
        Environment environment = new MockEnvironment()
                .withProperty("BOOTSTRAP_CNPJ", empresa.cnpj())
                .withProperty("BOOTSTRAP_EMAIL", "  Gerencia@Example.Invalid ")
                .withProperty("BOOTSTRAP_PASSWORD", SENHA_FICTICIA);
        Provisionamento provisionamento = new Provisionamento(db, encoder, environment, validator);

        provisionamento.run();
        String hashInicial = db.queryForObject(
                "SELECT senha_hash FROM usuarios WHERE empresa_id=? AND email=?",
                String.class,
                empresa.id(),
                "gerencia@example.invalid");
        provisionamento.run();
        String hashFinal = db.queryForObject(
                "SELECT senha_hash FROM usuarios WHERE empresa_id=? AND email=?",
                String.class,
                empresa.id(),
                "gerencia@example.invalid");
        long quantidade = db.queryForObject(
                "SELECT count(*) FROM usuarios WHERE empresa_id=?",
                Long.class,
                empresa.id());

        assertTrue(encoder.matches(SENHA_FICTICIA, hashInicial));
        assertEquals(hashInicial, hashFinal, "Reexecução não deve sobrescrever a senha existente");
        assertEquals(1L, quantidade, "Provisionamento repetido não deve duplicar o gerente");
    }

    @Test
    void deveFalharQuandoEmpresaBootstrapNaoExistir() {
        Environment environment = new MockEnvironment()
                .withProperty("BOOTSTRAP_CNPJ", "12345678000195")
                .withProperty("BOOTSTRAP_EMAIL", "gerencia@example.invalid")
                .withProperty("BOOTSTRAP_PASSWORD", SENHA_FICTICIA);
        Provisionamento provisionamento = new Provisionamento(db, encoder, environment, validator);

        assertThrows(IllegalStateException.class, () -> provisionamento.run());
        assertEquals(
                0L,
                db.queryForObject("SELECT count(*) FROM usuarios", Long.class),
                "Empresa ausente não deve provisionar usuário");
    }
}
