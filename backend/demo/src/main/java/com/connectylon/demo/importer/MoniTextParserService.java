package com.connectylon.demo.importer;

import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.nio.charset.Charset;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.regex.Pattern;

/** Separa registros sem interpretar nem reformatar seus dados técnicos. */
public final class MoniTextParserService {
    public static final int MAX_BYTES = 1024 * 1024;
    public static final int MAX_CLIENTES = 50;
    private static final Pattern CABECALHO = Pattern.compile(
        "^([0-9]{5,6})[ \\t]+([^\\r\\n]+)(?:\\r\\n|\\n|\\r|$)", Pattern.MULTILINE);

    public record Cliente(String codigo, String nome, String dadosTecnicos) {}
    private MoniTextParserService() {}

    public static String decodificar(byte[] bytes) {
        if (bytes == null || bytes.length == 0 || bytes.length > MAX_BYTES)
            throw new IllegalArgumentException("TXT vazio ou maior que 1 MB");
        String text;
        try {
            text = StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString();
        } catch (CharacterCodingException e) {
            if (bytes.length >= 3 && bytes[0] == (byte)0xef && bytes[1] == (byte)0xbb && bytes[2] == (byte)0xbf)
                throw new IllegalArgumentException("UTF-8 inválido");
            try {
                text = Charset.forName("windows-1252").newDecoder().onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString();
            } catch (CharacterCodingException invalid) {
                throw new IllegalArgumentException("Codificação inválida");
            }
        }
        return text;
    }

    public static String validarTexto(Object value) {
        if (!(value instanceof String text) || text.isBlank() || text.indexOf('\0') >= 0 ||
            text.getBytes(StandardCharsets.UTF_8).length > MAX_BYTES)
            throw new IllegalArgumentException("Texto técnico vazio, inválido ou maior que 1 MB");
        return text;
    }

    public static List<Cliente> parse(byte[] bytes) {
        String text = decodificar(bytes);
        if (text.startsWith("\uFEFF")) text = text.substring(1);
        validarTexto(text);
        var matcher = CABECALHO.matcher(text);
        if (!matcher.find() || !text.substring(0, matcher.start()).isBlank())
            throw new IllegalArgumentException("Cabeçalho de cliente inválido");
        var result = new ArrayList<Cliente>();
        var codes = new HashSet<String>();
        do {
            String code = matcher.group(1);
            String name = matcher.group(2).strip();
            int start = matcher.end();
            boolean more = matcher.find();
            String body = validarTexto(text.substring(start, more ? matcher.start() : text.length()));
            if (name.isBlank() || name.length() > 150)
                throw new IllegalArgumentException("Nome inválido");
            if (!codes.add(code)) throw new IllegalArgumentException("Código duplicado no lote");
            result.add(new Cliente(code, name, body));
            if (result.size() > MAX_CLIENTES) throw new IllegalArgumentException("Limite de 50 clientes");
            if (!more) break;
        } while (true);
        return List.copyOf(result);
    }
}
