package com.connectylon.demo;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import org.junit.jupiter.api.Test;

import com.connectylon.demo.importer.MoniParserService;

class MoniParserTest {
    @Test
    void identificaSecoes() {
        var p = MoniParserService.parse(
                "00042 Exemplo\nM-2027 I-2078\nIP / PORTA INTERNO\nPorta Servidor - 8001\nIP / PORTA EXTERNO\nPorta - 9001\nMÓDULO ETHERNET\nPorta - 9090"
                        .getBytes(StandardCharsets.UTF_8));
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
    void sinalizaRepeticao() {
        var p = MoniParserService
                .parse("00042 Exemplo\nIP / PORTA INTERNO\nPorta HTTP - 80\nIP / PORTA INTERNO\nPorta HTTP - 81"
                        .getBytes(StandardCharsets.UTF_8));
        assertFalse(((List<?>) p.get("pendencias")).isEmpty());
    }
}
