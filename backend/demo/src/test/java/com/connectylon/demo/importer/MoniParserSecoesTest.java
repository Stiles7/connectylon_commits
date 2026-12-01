package com.connectylon.demo.importer;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import org.junit.jupiter.api.Test;

import com.connectylon.demo.importer.support.MoniFixture;

class MoniParserSecoesTest {
    @Test
    void deveIdentificarSecoesDvrECentral() {
        var p = MoniParserService.parse(MoniFixture.DVR_E_CENTRAL.getBytes(StandardCharsets.UTF_8));
        assertEquals("00042", p.get("codigo"));
        var e = (List<?>) p.get("equipamentos");
        assertEquals(2, e.size());
        var central = (Map<?, ?>) e.get(0);
        assertEquals("CENTRAL_ALARME", central.get("tipo"));
        assertEquals(9090, ((Map<?, ?>) central.get("dados")).get("porta"));
        var dvr = (Map<?, ?>) ((Map<?, ?>) e.get(1)).get("dados");
        assertEquals(8001, dvr.get("portaServidor"));
        assertEquals(9001, dvr.get("portaExterna"));
    }

    @Test
    void deveSinalizarRepeticaoDeSecao() {
        var p = MoniParserService.parse(MoniFixture.SECAO_REPETIDA.getBytes(StandardCharsets.UTF_8));
        assertFalse(((List<?>) p.get("pendencias")).isEmpty());
    }
}
