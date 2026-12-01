package com.connectylon.demo.service;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

class CadastrosTest {

    // Validação de endereços IPv4

    @Test
    void deveAceitarIpValido() {
        assertTrue(Cadastros.ipv4("192.168.1.100"));
    }

    @Test
    void deveRejeitarIpInvalido() {
        assertFalse(Cadastros.ipv4("999.999.999.999"));
    }

    @Test
    void deveRejeitarIpIncompleto() {
        assertFalse(Cadastros.ipv4("192.168.1"));
    }

    @Test
    void deveRejeitarIpComLetras() {
        assertFalse(Cadastros.ipv4("abc.def.ghi.jkl"));
    }

    // Validação de máscaras de sub-rede

    @Test
    void deveAceitarMascaraValida() {
        assertDoesNotThrow(() ->
            Cadastros.validar("DVR_NVR", Map.of(
                "mascaraSubRede", "255.255.255.0"
            ))
        );
    }

    @Test
    void deveRejeitarMascaraInvalida() {
        assertThrows(ResponseStatusException.class, () ->
            Cadastros.validar("DVR_NVR", Map.of(
                "mascaraSubRede", "255.0.255.0"
            ))
        );
    }

    // Validação de gateway

    @Test
    void deveAceitarGatewayValido() {
        assertDoesNotThrow(() ->
            Cadastros.validar("DVR_NVR", Map.of(
                "gateway", "192.168.1.1"
            ))
        );
    }

    @Test
    void deveRejeitarGatewayInvalido() {
        assertThrows(ResponseStatusException.class, () ->
            Cadastros.validar("DVR_NVR", Map.of(
                "gateway", "999.168.1.1"
            ))
        );
    }

    // Validação de portas

    @Test
    void deveAceitarPortaValida() {
        assertDoesNotThrow(() ->
            Cadastros.validar("DVR_NVR", Map.of(
                "portaServidor", 37777
            ))
        );
    }

    @Test
    void deveRejeitarPortaAcimaDoLimite() {
        assertThrows(ResponseStatusException.class, () ->
            Cadastros.validar("DVR_NVR", Map.of(
                "portaServidor", 65536
            ))
        );
    }

    @Test
    void deveRejeitarPortaZero() {
        assertThrows(ResponseStatusException.class, () ->
            Cadastros.validar("DVR_NVR", Map.of(
                "portaHttp", 0
            ))
        );
    }

    // Validação de equipamentos

    @Test
    void deveRejeitarTipoDesconhecido() {
        assertThrows(ResponseStatusException.class, () ->
            Cadastros.validar("CAMERA", Map.of())
        );
    }

    @Test
    void deveRejeitarCampoDesconhecido() {
        assertThrows(ResponseStatusException.class, () ->
            Cadastros.validar("DVR_NVR", Map.of(
                "campoInexistente", "teste"
            ))
        );
    }

    @Test
    void deveAceitarCentralDeAlarme() {
        assertDoesNotThrow(() ->
            Cadastros.validar("CENTRAL_ALARME", Map.of(
                "ipLocal", "192.168.1.102",
                "servidorDns", "8.8.8.8",
                "porta", 9000
            ))
        );
    }
}