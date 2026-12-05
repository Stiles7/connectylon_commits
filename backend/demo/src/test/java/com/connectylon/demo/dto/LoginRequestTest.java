package com.connectylon.demo.dto;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Set;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import jakarta.validation.ValidatorFactory;

class LoginRequestTest {

    private static ValidatorFactory factory;
    private static Validator validator;

    @BeforeAll
    static void criarValidador() {
        factory = Validation.buildDefaultValidatorFactory();
        validator = factory.getValidator();
    }

    @AfterAll
    static void fecharValidador() {
        factory.close();
    }

    @Test
    void deveNormalizarEmpresaEEmailSemAlterarSenha() {
        LoginRequest resultado = new LoginRequest(
                " 12345678000195 ",
                "  Usuario@Example.Invalid ",
                " senha-ficticia ").normalizado();

        assertEquals("12345678000195", resultado.empresa());
        assertEquals("usuario@example.invalid", resultado.email());
        assertEquals(" senha-ficticia ", resultado.senha());
    }

    @Test
    void deveAceitarCamposComFormatoValido() {
        LoginRequest credenciais = new LoginRequest(
                "12345678000195",
                "usuario@example.invalid",
                "Senha-ficticia-93!");

        assertTrue(validator.validate(credenciais).isEmpty());
    }

    @Test
    void deveRejeitarCamposAusentesFormatoInvalidoEExcessoDeTamanho() {
        Set<ConstraintViolation<LoginRequest>> ausentes = validator.validate(new LoginRequest(null, null, null));
        Set<ConstraintViolation<LoginRequest>> invalidos = validator.validate(new LoginRequest(
                "cnpj-invalido",
                "email-invalido",
                "x".repeat(73)));

        assertFalse(ausentes.isEmpty());
        assertEquals(3, invalidos.size());
    }
}
