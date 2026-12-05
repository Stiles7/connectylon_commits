package com.connectylon.demo.security;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

class ClientAddressResolverTest {

    @Test
    void deveIgnorarEncaminhamentoQuandoOrigemNaoForProxyConfiavel() {
        ClientAddressResolver resolver = new ClientAddressResolver("10.0.0.10");
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setRemoteAddr("198.51.100.10");
        request.addHeader("X-Forwarded-For", "203.0.113.99");

        assertEquals("198.51.100.10", resolver.resolver(request));
    }

    @Test
    void deveResolverEnderecoAnteriorAoProxyConfiavelMaisProximo() {
        ClientAddressResolver resolver = new ClientAddressResolver("10.0.0.10,10.0.0.11");
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setRemoteAddr("10.0.0.11");
        request.addHeader("X-Forwarded-For", "203.0.113.20, 10.0.0.10");

        assertEquals("203.0.113.20", resolver.resolver(request));
    }

    @Test
    void deveUsarProxyComoOrigemQuandoEncaminhamentoForMalformado() {
        ClientAddressResolver resolver = new ClientAddressResolver("10.0.0.10");
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setRemoteAddr("10.0.0.10");
        request.addHeader("X-Forwarded-For", "cliente-falsificado");

        assertEquals("10.0.0.10", resolver.resolver(request));
    }
}
