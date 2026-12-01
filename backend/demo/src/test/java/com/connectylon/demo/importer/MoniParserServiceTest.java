package com.connectylon.demo.importer;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import org.junit.jupiter.api.Test;

class MoniParserServiceTest {

        @Test
        void deveIdentificarCodigoENomeDoCliente() {

                String arquivo = """
                                00001 Cliente Teste
                                """;

                var resultado = MoniParserService.parse(
                                arquivo.getBytes(StandardCharsets.UTF_8));

                assertEquals("00001", resultado.get("codigo"));
                assertEquals("Cliente Teste", resultado.get("nome"));
        }

        @Test
        void deveIdentificarDadosDoDvr() {

                String arquivo = """
                                00001 Cliente Teste
                                DVR 1
                                IP / PORTA INTERNO
                                ENDERECO IPV4 - 192.168.1.100
                                PORTA HTTP - 80
                                """;

                var resultado = MoniParserService.parse(
                                arquivo.getBytes(StandardCharsets.UTF_8));

                var equipamentos = (List<?>) resultado.get("equipamentos");

                assertEquals(1, equipamentos.size());

                var equipamento = (Map<?, ?>) equipamentos.get(0);

                assertEquals("DVR_NVR", equipamento.get("tipo"));

                var dados = (Map<?, ?>) equipamento.get("dados");

                assertEquals("192.168.1.100", dados.get("ipInterno"));
                assertEquals(80, dados.get("portaHttp"));
        }

        @Test
        void deveRejeitarCabecalhoInvalido() {

                String arquivo = "Cliente sem codigo";

                assertThrows(
                                IllegalArgumentException.class,
                                () -> MoniParserService.parse(
                                                arquivo.getBytes(StandardCharsets.UTF_8)));
        }

        @Test
        void deveIdentificarCentralDeAlarme() {

                String arquivo = """
                                00001 Cliente Teste
                                M-2027 I-2078
                                MODULO ETHERNET
                                ENDERECO IP LOCAL - 192.168.1.102
                                PORTA - 9000
                                """;

                var resultado = MoniParserService.parse(
                                arquivo.getBytes(StandardCharsets.UTF_8));

                var equipamentos = (List<?>) resultado.get("equipamentos");

                assertEquals(1, equipamentos.size());

                var equipamento = (Map<?, ?>) equipamentos.get(0);

                assertEquals("CENTRAL_ALARME", equipamento.get("tipo"));

                var dados = (Map<?, ?>) equipamento.get("dados");

                assertEquals("M-2027", dados.get("codigoM"));
                assertEquals("I-2078", dados.get("codigoI"));
                assertEquals("192.168.1.102", dados.get("ipLocal"));
                assertEquals(9000, dados.get("porta"));
        }

        @Test
        void deveIdentificarMultiplosEquipamentos() {

                String arquivo = """
                                00001 Cliente Teste
                                DVR 1
                                IP / PORTA INTERNO
                                ENDERECO IPV4 - 192.168.1.100

                                DVR 2
                                IP / PORTA INTERNO
                                ENDERECO IPV4 - 192.168.1.101

                                CENTRAL 1
                                M-2027 I-2078
                                MODULO ETHERNET
                                ENDERECO IP LOCAL - 192.168.1.102
                                """;

                var resultado = MoniParserService.parse(
                                arquivo.getBytes(StandardCharsets.UTF_8));

                var equipamentos = (List<?>) resultado.get("equipamentos");

                assertEquals(3, equipamentos.size());

                var primeiro = (Map<?, ?>) equipamentos.get(0);
                var segundo = (Map<?, ?>) equipamentos.get(1);
                var terceiro = (Map<?, ?>) equipamentos.get(2);

                assertEquals("DVR_NVR", primeiro.get("tipo"));
                assertEquals(1, primeiro.get("sequencia"));

                assertEquals("DVR_NVR", segundo.get("tipo"));
                assertEquals(2, segundo.get("sequencia"));

                assertEquals("CENTRAL_ALARME", terceiro.get("tipo"));
        }

        @Test
        void deveDetectarCamposDuplicados() {

                String arquivo = """
                                00001 Cliente Teste
                                DVR 1
                                IP / PORTA INTERNO
                                ENDERECO IPV4 - 192.168.1.100
                                ENDERECO IPV4 - 192.168.1.200
                                """;

                var resultado = MoniParserService.parse(
                                arquivo.getBytes(StandardCharsets.UTF_8));

                var pendencias = (List<?>) resultado.get("pendencias");

                assertFalse(pendencias.isEmpty());

                assertTrue(
                                pendencias.stream().anyMatch(
                                                p -> p.toString().contains("Campo repetido")));
        }

        @Test
        void deveDetectarPortaInvalida() {

                String arquivo = """
                                00001 Cliente Teste
                                DVR 1
                                IP / PORTA INTERNO
                                PORTA HTTP - ABC
                                """;

                var resultado = MoniParserService.parse(
                                arquivo.getBytes(StandardCharsets.UTF_8));

                var pendencias = (List<?>) resultado.get("pendencias");

                assertTrue(
                                pendencias.stream().anyMatch(
                                                p -> p.toString().contains("Porta inválida")));
        }

        @Test
        void deveExtrairIpParaValidacaoPosterior() {

                String arquivo = """
                                00001 Cliente Teste
                                DVR 1
                                IP / PORTA INTERNO
                                ENDERECO IPV4 - 999.999.999.999
                                """;

                var resultado = MoniParserService.parse(
                                arquivo.getBytes(StandardCharsets.UTF_8));

                var equipamentos = (List<?>) resultado.get("equipamentos");

                assertEquals(1, equipamentos.size());

                var equipamento = (Map<?, ?>) equipamentos.get(0);

                var dados = (Map<?, ?>) equipamento.get("dados");

                assertEquals("999.999.999.999", dados.get("ipInterno"));
        }

        @Test
        void naoDeveInventarDadosAusentes() {

                String arquivo = """
                                00001 Cliente Teste
                                DVR 1
                                IP / PORTA EXTERNO
                                ENDERECO - 203.0.113.10
                                PORTA - 37777
                                USUARIO - admin
                                SENHA -
                                """;

                var resultado = MoniParserService.parse(
                                arquivo.getBytes(StandardCharsets.UTF_8));

                var equipamentos = (List<?>) resultado.get("equipamentos");

                var equipamento = (Map<?, ?>) equipamentos.get(0);

                var dados = (Map<?, ?>) equipamento.get("dados");

                assertFalse(dados.containsKey("senha"));

                assertEquals("admin", dados.get("usuario"));
        }
}
