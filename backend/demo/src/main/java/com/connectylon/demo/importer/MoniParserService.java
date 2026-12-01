package com.connectylon.demo.importer;

import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Parser conservador: um cliente por arquivo; sequência explícita ou primeiro
 * equipamento.
 */
public class MoniParserService {

    static String norm(String s) {
        return Normalizer.normalize(s, Normalizer.Form.NFD).replaceAll("\\p{M}", "").trim().replaceAll("\\s+", " ").toUpperCase(Locale.ROOT);
    }

    public static Map<String, Object> parse(byte[] bytes) {
        String raw;
        try {
            raw = StandardCharsets.UTF_8.newDecoder().decode(java.nio.ByteBuffer.wrap(bytes)).toString();
        } catch (CharacterCodingException e) {
            raw = new String(bytes, Charset.forName("windows-1252"));
        }
        String[] lines = raw.replace("\uFEFF", "").strip().split("\\R");
        Matcher head = Pattern.compile("^(\\d+)\\s+(.+)$").matcher(lines[0].trim());
        if (!head.matches()) {
            throw new IllegalArgumentException("Cabeçalho inválido");
        
        }var issues = new ArrayList<String>();
        var equips = new LinkedHashMap<String, Map<String, Object>>();
        int dvr = 1, central = 1;
        String section = "";
        Set<String> seen = new HashSet<>();
        for (int i = 1; i < lines.length; i++) {
            String line = lines[i].trim(), n = norm(line);
            if (n.isEmpty()) {
                continue;
            
            }Matcher seq = Pattern.compile("^(DVR(?:/NVR)?|NVR|CENTRAL(?: DE ALARME)?)\\s+(\\d+)$").matcher(n);
            if (seq.matches()) {
                if (seq.group(1).startsWith("CENTRAL")) {
                    central = Integer.parseInt(seq.group(2)); 
                }else {
                    dvr = Integer.parseInt(seq.group(2));
                
                }section = "";
                continue;
            }
            Matcher ids = Pattern.compile("^(M-\\d+)\\s+(I-\\d+)$").matcher(n);
            if (ids.matches()) {
                var data = data(equips, "CENTRAL_ALARME", central);
                if (data.containsKey("codigoM")) {
                    issues.add("Identificadores repetidos na linha " + (i + 1));
                
                }data.put("codigoM", ids.group(1));
                data.put("codigoI", ids.group(2));
                continue;
            }
            String next = switch (n) {
                case "IP / PORTA INTERNO" ->
                    "INTERNO";
                case "IP / PORTA EXTERNO" ->
                    "EXTERNO";
                case "MODULO ETHERNET" ->
                    "CENTRAL";
                default ->
                    "";
            };
            if (!next.isEmpty()) {
                section = next;
                String key = section + (section.equals("CENTRAL") ? central : dvr);
                if (!seen.add(key)) {
                    issues.add("Seção repetida sem sequência inequívoca na linha " + (i + 1));
                
                }data(equips, section.equals("CENTRAL") ? "CENTRAL_ALARME" : "DVR_NVR", section.equals("CENTRAL") ? central : dvr);
                continue;
            }
            String[] kv = line.split("\\s+-\\s*", 2);
            if (kv.length != 2) {
                issues.add("Linha não reconhecida: " + (i + 1));
                continue;
            }
            String k = norm(kv[0]), v = kv[1].trim();
            String field = switch (section) {
                case "INTERNO" ->
                    switch (k) {
                        case "ENDERECO IPV4" ->
                            "ipInterno";
                        case "SUBNET MASK(IPV4)" ->
                            "mascaraSubRede";
                        case "DEFAULT GATEWAY(IPV4)" ->
                            "gateway";
                        case "PORTA SERVIDOR" ->
                            "portaServidor";
                        case "PORTA HTTP" ->
                            "portaHttp";
                        case "PORTA RTSP" ->
                            "portaRtsp";
                        default ->
                            "";
                    };
                case "EXTERNO" ->
                    switch (k) {
                        case "ENDERECO" ->
                            "ipExterno";
                        case "PORTA" ->
                            "portaExterna";
                        case "USUARIO" ->
                            "usuario";
                        case "SENHA" ->
                            "senha";
                        default ->
                            "";
                    };
                case "CENTRAL" ->
                    switch (k) {
                        case "ENDERECO IP LOCAL" ->
                            "ipLocal";
                        case "MASCARA SUB-REDE" ->
                            "mascaraSubRede";
                        case "GATEWAY PADRAO" ->
                            "gateway";
                        case "SERVIDOR DNS" ->
                            "servidorDns";
                        case "PORTA" ->
                            "porta";
                        default ->
                            "";
                    };
                default ->
                    "";
            };
            if (field.isEmpty()) {
                issues.add("Campo desconhecido na linha " + (i + 1));
                continue;
            }
            if (v.isEmpty()) {
                continue;
            
            }Object value = v;
            if (field.startsWith("porta")) {
                try {
                    value = Integer.valueOf(v);
                } catch (NumberFormatException e) {
                    issues.add("Porta inválida na linha " + (i + 1));
                }
            }
            if (field.equals("senha") && v.contains(" - ")) {
                issues.add("Senha ambígua na linha " + (i + 1));
            
            }var data = data(equips, section.equals("CENTRAL") ? "CENTRAL_ALARME" : "DVR_NVR", section.equals("CENTRAL") ? central : dvr);
            if (data.containsKey(field)) {
                issues.add("Campo repetido na linha " + (i + 1));
            
            }data.put(field, value);
        }
        return new LinkedHashMap<>(Map.of("codigo", head.group(1), "nome", head.group(2), "equipamentos", new ArrayList<>(equips.values()), "pendencias", issues));
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> data(Map<String, Map<String, Object>> eq, String tipo, int seq) {
        return (Map<String, Object>) eq.computeIfAbsent(tipo + seq, k -> new LinkedHashMap<>(Map.of("tipo", tipo, "sequencia", seq, "nome", (tipo.equals("DVR_NVR") ? "DVR " : "Central de Alarme ") + seq, "dados", new LinkedHashMap<String, Object>()))).get("dados");
    }
}
