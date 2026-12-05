package com.connectylon.demo.config;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.validation.beanvalidation.LocalValidatorFactoryBean;

class ProvisionamentoTest {

    @Test
    void deveIgnorarProvisionamentoQuandoConfiguracaoEstiverAusente() {
        LocalValidatorFactoryBean validator = validator();
        try {
            Provisionamento provisionamento = new Provisionamento(
                    null,
                    new BCryptPasswordEncoder(),
                    new MockEnvironment(),
                    validator);

            assertDoesNotThrow(() -> provisionamento.run());
        } finally {
            validator.close();
        }
    }

    @Test
    void deveRejeitarConfiguracaoParcialOuInvalidaSemConectarAoBanco() {
        LocalValidatorFactoryBean validator = validator();
        try {
            MockEnvironment parcial = new MockEnvironment()
                    .withProperty("BOOTSTRAP_CNPJ", "12345678000195");
            MockEnvironment emailInvalido = new MockEnvironment()
                    .withProperty("BOOTSTRAP_CNPJ", "12345678000195")
                    .withProperty("BOOTSTRAP_EMAIL", "email-invalido")
                    .withProperty("BOOTSTRAP_PASSWORD", "Senha-ficticia-93!");
            Provisionamento primeiro = new Provisionamento(
                    null, new BCryptPasswordEncoder(), parcial, validator);
            Provisionamento segundo = new Provisionamento(
                    null, new BCryptPasswordEncoder(), emailInvalido, validator);

            assertThrows(IllegalStateException.class, () -> primeiro.run());
            assertThrows(IllegalStateException.class, () -> segundo.run());
        } finally {
            validator.close();
        }
    }

    private LocalValidatorFactoryBean validator() {
        LocalValidatorFactoryBean validator = new LocalValidatorFactoryBean();
        validator.afterPropertiesSet();
        return validator;
    }
}
