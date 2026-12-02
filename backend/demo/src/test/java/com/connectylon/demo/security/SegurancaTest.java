package com.connectylon.demo.security;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Base64;

import org.junit.jupiter.api.Test;

class SegurancaTest {

    @Test
    void deveGerarTokensUrlSafeCom256Bits() {
        String token = Seguranca.token();

        assertTrue(token.matches("[A-Za-z0-9_-]{43}"), "O token deve usar Base64 URL-safe sem padding");
        assertTrue(Base64.getUrlDecoder().decode(token).length == 32, "O token deve conter 256 bits");
    }

    @Test
    void deveGerarTokensIndependentes() {
        String primeiro = Seguranca.token();
        String segundo = Seguranca.token();

        assertFalse(primeiro.equals(segundo), "Tokens consecutivos devem ser diferentes");
    }

    @Test
    void deveArmazenarTokensComoHashSha256Deterministico() {
        String valor = "token-ficticio-para-teste";
        String hash = Seguranca.hash(valor);

        assertTrue(hash.matches("[0-9a-f]{64}"), "O hash deve ter o formato hexadecimal SHA-256");
        assertTrue(hash.equals(Seguranca.hash(valor)), "O hash deve ser determinístico");
        assertFalse(hash.equals(valor), "O hash não deve ser igual ao token original");
    }
}
