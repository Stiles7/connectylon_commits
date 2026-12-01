package com.connectylon.demo.importer.support;

public final class MoniFixture {

    public static final String DVR_E_CENTRAL = """
            00042 Exemplo
            M-2027 I-2078
            IP / PORTA INTERNO
            Porta Servidor - 8001
            IP / PORTA EXTERNO
            Porta - 9001
            MÓDULO ETHERNET
            Porta - 9090
            """;

    public static final String SECAO_REPETIDA = """
            00042 Exemplo
            IP / PORTA INTERNO
            Porta HTTP - 80
            IP / PORTA INTERNO
            Porta HTTP - 81
            """;

    private MoniFixture() {
    }
}
