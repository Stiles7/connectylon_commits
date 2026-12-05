package com.connectylon.demo.service;

import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import static com.connectylon.demo.security.Seguranca.atual;

@Service
public class Cadastros {

    public final JdbcTemplate db;
    public final Cofre cofre;

    public Cadastros(JdbcTemplate db, Cofre cofre) {
        this.db = db;
        this.cofre = cofre;
    }

    public long empresa() {
        return atual().empresa();
    }

    public static ResponseStatusException erro(HttpStatus s, String m) {
        return new ResponseStatusException(s, m);
    }

    public static String texto(Map<String, ?> b, String k, int max) {
        if (b == null) {
            throw erro(HttpStatus.BAD_REQUEST, "Corpo inválido");
        }
        Object v = b.get(k);
        if (!(v instanceof String s) || s.isBlank() || s.length() > max) {
            throw erro(HttpStatus.BAD_REQUEST, "Campo inválido: " + k);
        
        }return s.trim();
    }

    public static long numero(Map<String, ?> b, String k) {
        if (b == null) {
            throw erro(HttpStatus.BAD_REQUEST, "Corpo inválido");
        }
        Object v = b.get(k);
        if (!(v instanceof Number n) || n.doubleValue() != n.longValue()) {
            throw erro(HttpStatus.BAD_REQUEST, "Campo inválido: " + k);
        
        }return n.longValue();
    }

    public Map<String, Object> um(String sql, Object... args) {
        var l = db.queryForList(sql, args);
        if (l.isEmpty()) {
            throw erro(HttpStatus.NOT_FOUND, "Registro não encontrado");
        
        }return l.get(0);
    }

    public Map<String, Object> cliente(long id) {
        return um("SELECT id,codigo,nome,ativo,versao FROM clientes WHERE id=? AND empresa_id=?", id, empresa());
    }

    public Map<String, Object> equipamento(long id) {
        var m = um("SELECT e.* FROM equipamentos e JOIN clientes c ON c.id=e.cliente_id WHERE e.id=? AND c.empresa_id=?", id, empresa());
        return abrir(m);
    }

    public Map<String, Object> abrir(Map<String, Object> m) {
        m.put("dados", Json.ler(cofre.abrir((String) m.remove("dados_cifrados"))));
        return m;
    }

    public List<Map<String, Object>> equipamentos(long id, boolean ativos) {
        return db.queryForList("SELECT * FROM equipamentos WHERE cliente_id=? AND (ativo OR ?) ORDER BY tipo,sequencia", id, !ativos).stream().map(this::abrir).toList();
    }

    public long revisao() {
        return db.queryForObject("SELECT COALESCE((SELECT revisao FROM revisoes_empresa WHERE empresa_id=?),0)", Long.class, empresa());
    }

    public String atualizadoEmDados() {
        return db.queryForObject(
                """
                SELECT to_char(
                    max(ocorrido_em) AT TIME ZONE 'UTC',
                    'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
                FROM auditoria
                WHERE empresa_id=? AND acao IN (
                    'CRIAR_CLIENTE','EDITAR_CLIENTE','DESATIVAR_CLIENTE','RESTAURAR_CLIENTE',
                    'CRIAR_EQUIPAMENTO','EDITAR_EQUIPAMENTO','DESATIVAR_EQUIPAMENTO',
                    'RESTAURAR_EQUIPAMENTO','IMPORTAR_CLIENTE')
                """,
                String.class,
                empresa());
    }

    // Serializa todas as alterações de cadastro da empresa, inclusive confirmação de importação.

    public void lock() {
        db.queryForObject("SELECT id FROM empresas WHERE id=? FOR UPDATE", Long.class, empresa());
    }

    public void mudou(String acao, Long id) {
        db.update("INSERT INTO revisoes_empresa VALUES (?,1) ON CONFLICT(empresa_id) DO UPDATE SET revisao=revisoes_empresa.revisao+1", empresa());
        audit(acao, id);
    }

    public void audit(String acao, Long id) {
        db.update("INSERT INTO auditoria(empresa_id,usuario_id,acao,alvo_id) VALUES (?,?,?,?)", empresa(), atual().id(), acao, id);
    }

    public long criarCliente(String codigo, String nome) {
        return db.queryForObject("INSERT INTO clientes(empresa_id,codigo,nome) VALUES (?,?,?) RETURNING id", Long.class, empresa(), codigo, nome);
    }

    public long criarEquip(long cliente, String tipo, int seq, String nome, Map<String, Object> dados) {
        validar(tipo, dados);
        return db.queryForObject("INSERT INTO equipamentos(cliente_id,tipo,sequencia,nome,dados_cifrados) VALUES (?,?,?,?,?) RETURNING id", Long.class, cliente, tipo, seq, nome, cofre.cifrar(Json.escrever(dados)));
    }
    public static final Set<String> DVR = Set.of("ipInterno", "mascaraSubRede", "gateway", "portaServidor", "portaHttp", "portaRtsp", "ipExterno", "portaExterna", "usuario", "senha");
    public static final Set<String> CENTRAL = Set.of("codigoM", "codigoI", "ipLocal", "mascaraSubRede", "gateway", "servidorDns", "porta");

    public static boolean ipv4(String s) {
        return s.matches("[0-9]{1,3}(\\.[0-9]{1,3}){3}") && Arrays.stream(s.split("\\.")).allMatch(x -> Integer.parseInt(x) <= 255);
    }

    public static void validar(String tipo, Map<String, Object> dados) {
        Set<String> permitidos = switch (tipo) {
            case "DVR_NVR" ->
                DVR;
            case "CENTRAL_ALARME" ->
                CENTRAL;
            default ->
                throw erro(HttpStatus.BAD_REQUEST, "Tipo inválido");
        };
        for (var e : dados.entrySet()) {
            String k = e.getKey();
            Object v = e.getValue();
            if (!permitidos.contains(k)) {
                throw erro(HttpStatus.BAD_REQUEST, "Campo desconhecido: " + k);
            
            }if (v == null) {
                continue;
            
            }if (k.startsWith("porta")) {
                long p = numero(dados, k);
                if (p < 1 || p > 65535) {
                    throw erro(HttpStatus.UNPROCESSABLE_CONTENT, "Porta inválida: " + k);
            
                }} else {
                if (!(v instanceof String s) || s.length() > 1000) {
                    throw erro(HttpStatus.BAD_REQUEST, "Campo inválido: " + k);
                
                }if (Set.of("ipInterno", "ipExterno", "ipLocal", "gateway", "servidorDns", "mascaraSubRede").contains(k) && !ipv4(s)) {
                    throw erro(HttpStatus.UNPROCESSABLE_CONTENT, "IPv4 inválido: " + k);
                
                }if (k.equals("mascaraSubRede")) {
                    long mask = 0;
                    for (String x : s.split("\\.")) {
                        mask = (mask << 8) | Integer.parseInt(x);
                    
                    }long inv = (~mask) & 0xffffffffL;
                    if ((inv & (inv + 1)) != 0) {
                        throw erro(HttpStatus.UNPROCESSABLE_CONTENT, "Máscara inválida");
                
                    }}
            }
        }
    }

    public static Map<String, Object> mapa(Object o) {
        if (!(o instanceof Map<?, ?> valores)) {
            throw erro(HttpStatus.BAD_REQUEST, "Objeto esperado");
        }
        Map<String, Object> resultado = new LinkedHashMap<>();
        for (var entrada : valores.entrySet()) {
            if (!(entrada.getKey() instanceof String chave)) {
                throw erro(HttpStatus.BAD_REQUEST, "Chave inválida");
            }
            resultado.put(chave, entrada.getValue());
        }
        return resultado;
    }
}
