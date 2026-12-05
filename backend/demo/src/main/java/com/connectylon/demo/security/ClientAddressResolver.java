package com.connectylon.demo.security;

import java.util.Arrays;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import jakarta.servlet.http.HttpServletRequest;

@Component
public class ClientAddressResolver {

    private final Set<String> trustedProxies;

    public ClientAddressResolver(@Value("${connectylon.security.trusted-proxies:}") String configuredProxies) {
        trustedProxies = Arrays.stream(configuredProxies.split(","))
                .map(String::trim)
                .filter(value -> !value.isEmpty())
                .collect(Collectors.toUnmodifiableSet());
    }

    public String resolver(HttpServletRequest request) {
        String remote = request.getRemoteAddr();
        if (!trustedProxies.contains(remote)) {
            return remote;
        }

        String encaminhados = request.getHeader("X-Forwarded-For");
        if (encaminhados == null || encaminhados.isBlank() || encaminhados.length() > 2048) {
            return remote;
        }

        String[] cadeia = encaminhados.split(",");
        for (int i = cadeia.length - 1; i >= 0; i--) {
            String candidato = cadeia[i].trim();
            if (!candidato.matches("[0-9a-fA-F:.]+")) {
                return remote;
            }
            if (!trustedProxies.contains(candidato)) {
                return candidato;
            }
        }
        return remote;
    }
}
