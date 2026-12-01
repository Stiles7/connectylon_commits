package com.connectylon.demo.service;

import java.util.*;

public final class Json {
    private static final tools.jackson.databind.ObjectMapper M = new tools.jackson.databind.ObjectMapper();

    public static String escrever(Object o) {
        try {
            return M.writeValueAsString(o);
        } catch (Exception e) {
            throw new IllegalArgumentException("JSON inválido");
        }
    }

    public static Map<String, Object> ler(String s) {
        try {
            return M.readValue(s, new tools.jackson.core.type.TypeReference<Map<String, Object>>() {
            });
        } catch (Exception e) {
            throw new IllegalArgumentException("JSON inválido");
        }
    }
}
