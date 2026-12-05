package com.connectylon.demo.service;

import java.util.Map;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

class CadastrosTest {

    @Test
    void deveRejeitarObjetosComEstruturaInvalidaSemCastInseguro() {
        ResponseStatusException listaInvalida =
                assertThrows(ResponseStatusException.class, () -> Cadastros.mapa(List.of("nao-e-objeto")));
        assertEquals(400, listaInvalida.getStatusCode().value());

        ResponseStatusException chaveInvalida =
                assertThrows(ResponseStatusException.class, () -> Cadastros.mapa(Map.of(1, "valor")));
        assertEquals(400, chaveInvalida.getStatusCode().value());
    }

    @Test
    void deveResponderComErroDeValidacaoParaCorpoAusente() {
        ResponseStatusException textoAusente =
                assertThrows(ResponseStatusException.class, () -> Cadastros.texto(null, "nome", 150));
        ResponseStatusException numeroAusente =
                assertThrows(ResponseStatusException.class, () -> Cadastros.numero(null, "versao"));
        assertEquals(400, textoAusente.getStatusCode().value());
        assertEquals(400, numeroAusente.getStatusCode().value());
    }

    // Validação de endereços IPv4

    @Test
    void deveAceitarIpv4Valido() {
        assertTrue(Cadastros.ipv4("192.168.1.100"));
    }

    @Test
    void deveAceitarIpv4NosLimites() {
        assertTrue(Cadastros.ipv4("0.0.0.0"));
        assertTrue(Cadastros.ipv4("255.255.255.255"));
    }

    @Test
    void deveRejeitarIpv4ComOctetoAcimaDoLimite() {
        assertFalse(Cadastros.ipv4("999.999.999.999"));
        assertFalse(Cadastros.ipv4("256.0.0.1"));
    }

    @Test
    void deveRejeitarIpv4IncompletoOuNaoNumerico() {
        assertFalse(Cadastros.ipv4("192.168.1"));
        assertFalse(Cadastros.ipv4("abc.def.ghi.jkl"));
        assertFalse(Cadastros.ipv4("192.168.1.1.1"));
        assertFalse(Cadastros.ipv4("-1.168.1.1"));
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
    void deveAceitarMascarasContiguasNosLimites() {
        assertDoesNotThrow(() ->
            Cadastros.validar("DVR_NVR", Map.of(
                "mascaraSubRede", "0.0.0.0"
            ))
        );
        assertDoesNotThrow(() ->
            Cadastros.validar("DVR_NVR", Map.of(
                "mascaraSubRede", "255.255.255.255"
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
    void deveAceitarPortasNosLimites() {
        assertDoesNotThrow(() ->
            Cadastros.validar("DVR_NVR", Map.of(
                "portaServidor", 1
            ))
        );
        assertDoesNotThrow(() ->
            Cadastros.validar("DVR_NVR", Map.of(
                "portaHttp", 65535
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

    @Test
    void deveRejeitarPortaFracionaria() {
        assertThrows(ResponseStatusException.class, () ->
            Cadastros.validar("DVR_NVR", Map.of(
                "portaHttp", 80.5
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