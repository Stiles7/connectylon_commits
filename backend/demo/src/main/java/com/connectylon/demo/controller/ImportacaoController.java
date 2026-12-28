package com.connectylon.demo.controller;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.connectylon.demo.importer.MoniParserService;
import com.connectylon.demo.importer.MoniTextParserService;
import com.connectylon.demo.service.RegistrosTextuais;
import static com.connectylon.demo.security.Seguranca.atual;
import com.connectylon.demo.service.Cadastros;
import static com.connectylon.demo.service.Cadastros.erro;
import static com.connectylon.demo.service.Cadastros.mapa;
import static com.connectylon.demo.service.Cadastros.numero;
import static com.connectylon.demo.service.Cadastros.texto;
import static com.connectylon.demo.service.Cadastros.validar;
import com.connectylon.demo.service.Json;

@RestController
@RequestMapping("/api/v1/importacoes")
public class ImportacaoController {

    private final Cadastros s;

    public ImportacaoController(Cadastros s) {
        this.s = s;
    }

    static List<Map<String, Object>> lista(Object o) {
        if (!(o instanceof List<?> valores)) {
            throw erro(HttpStatus.BAD_REQUEST, "Lista esperada");
        }
        return new ArrayList<>(valores.stream().map(Cadastros::mapa).toList());
    }

    Map<String, Object> registro(long id) {
        return s.um("SELECT * FROM importacoes WHERE id=? AND empresa_id=?", id, s.empresa());
    }

    Map<String, Object> previa(Map<String, Object> r) {
        return Json.ler(s.cofre.abrir((String) r.get("previa_cifrada")));
    }
    // Cada alteração recebe uma chave estável dentro da prévia. Nenhum dado é gravado no cadastro nesta etapa.

    Map<String, Object> comparar(Map<String, Object> c) {
        String codigo = texto(c, "codigo", 50);
        texto(c, "nome", 150);
        var old = s.db.queryForList("SELECT id,nome,ativo FROM clientes WHERE empresa_id=? AND codigo=?", s.empresa(), codigo);
        var dif = new ArrayList<Map<String, Object>>();
        var issues = new ArrayList<String>();
        if (c.get("pendencias") instanceof List<?> l) {
            for (Object p : l) {
                issues.add(String.valueOf(p));
        
            }
        }Long id = old.isEmpty() ? null : ((Number) old.get(0).get("id")).longValue();
        if (id != null && !Boolean.TRUE.equals(old.get(0).get("ativo"))) {
            issues.add("Cliente inativo: restaure antes de importar");
        
        }if (id != null && !Objects.equals(old.get(0).get("nome"), c.get("nome"))) {
            dif.add(diff("nome", old.get(0).get("nome"), c.get("nome")));
        
        }var existing = id == null ? List.<Map<String, Object>>of() : s.equipamentos(id, false);
        Set<String> keys = new HashSet<>();
        for (var e : lista(c.get("equipamentos"))) {
            String tipo = texto(e, "tipo", 25);
            long seq = numero(e, "sequencia");
            texto(e, "nome", 150);
            String key = tipo + ":" + seq;
            if (seq < 1 || seq > Integer.MAX_VALUE || !keys.add(key)) {
                issues.add("Sequência inválida ou duplicada");
            
            }var d = mapa(e.get("dados"));
            try {
                validar(tipo, d);
            } catch (org.springframework.web.server.ResponseStatusException x) {
                issues.add(x.getReason());
            }
            var match = existing.stream().filter(x -> tipo.equals(x.get("tipo")) && ((Number) x.get("sequencia")).longValue() == seq).findFirst();
            if (match.isEmpty()) {
                dif.add(diff(key + ":novo", null, e));
            } else {
                var prev = match.get();
                if (!Boolean.TRUE.equals(prev.get("ativo"))) {
                    issues.add("Equipamento inativo: " + key);
                
                }
                if (!Objects.equals(prev.get("nome"), e.get("nome"))) {
                    dif.add(diff(key + ":nome", prev.get("nome"), e.get("nome")));
                }
                var pd = mapa(prev.get("dados"));
                for (var f : d.entrySet()) {
                    if (f.getValue() != null && !String.valueOf(f.getValue()).isBlank() && !Objects.equals(pd.get(f.getKey()), f.getValue())) {
                        dif.add(diff(key + ":" + f.getKey(), pd.get(f.getKey()), f.getValue()));
            
                    }
                }}
        }
        c.put("clienteId", id);
        c.put("alteracoes", dif);
        c.put("pendencias", issues);
        return c;
    }

    Map<String, Object> diff(String key, Object a, Object b) {
        var m = new LinkedHashMap<String, Object>();
        m.put("id", key);
        m.put("anterior", a);
        m.put("novo", b);
        return m;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Map<String, Object> upload(@RequestParam("files") MultipartFile[] files) throws java.io.IOException {
        s.lock();
        if (files.length < 1 || files.length > 50) {
            throw erro(HttpStatus.BAD_REQUEST, "Envie 1 a 50 arquivos");
        
        }var itens = new ArrayList<Map<String, Object>>();
        Set<String> codes = new HashSet<>();
        for (var f : files) {
            if (f.isEmpty() || f.getOriginalFilename() == null || !f.getOriginalFilename().toLowerCase(Locale.ROOT).endsWith(".txt")) {
                throw erro(HttpStatus.BAD_REQUEST, "Apenas TXT");
            
            }var c = MoniParserService.parse(f.getBytes());
            if (!codes.add((String) c.get("codigo"))) {
                throw erro(HttpStatus.CONFLICT, "Cliente duplicado no lote");
            
            }itens.add(comparar(c));
        }
        var p = Map.<String, Object>of("itens", itens);
        long id = s.db.queryForObject("INSERT INTO importacoes(empresa_id,usuario_id,revisao,previa_cifrada) VALUES (?,?,?,?) RETURNING id", Long.class, s.empresa(), atual().id(), s.revisao(), s.cofre.cifrar(Json.escrever(p)));
        s.audit("PREVIA_IMPORTACAO", id);
        return Map.of("id", id, "itens", itens);
    }

    // Endpoint novo: um TXT com até 50 clientes, ou vários TXT totalizando 50.
    @PostMapping("/textual")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Map<String,Object> uploadTextual(@RequestParam("files") MultipartFile[] files) throws java.io.IOException {
        s.lock();
        if (files.length < 1 || files.length > 50) throw erro(HttpStatus.BAD_REQUEST,"Envie 1 a 50 arquivos TXT");
        var itens = new ArrayList<Map<String,Object>>();
        var codigos = new HashSet<String>();
        for (var f : files) {
            if (f.isEmpty() || f.getOriginalFilename() == null || !f.getOriginalFilename().toLowerCase(Locale.ROOT).endsWith(".txt") ||
                f.getSize() > MoniTextParserService.MAX_BYTES)
                throw erro(HttpStatus.BAD_REQUEST,"Apenas TXT de até 1 MB");
            List<MoniTextParserService.Cliente> parsed;
            try { parsed = MoniTextParserService.parse(f.getBytes()); }
            catch (IllegalArgumentException x) { throw erro(HttpStatus.BAD_REQUEST,x.getMessage()); }
            for (var c : parsed) {
                if (!codigos.add(c.codigo())) throw erro(HttpStatus.CONFLICT,"Código duplicado no lote");
                if (itens.size() >= 50) throw erro(HttpStatus.BAD_REQUEST,"Máximo de 50 clientes por lote");
                var rows = s.db.queryForList("SELECT id,nome,ativo FROM clientes WHERE empresa_id=? AND codigo=?",s.empresa(),c.codigo());
                Long cid = rows.isEmpty() ? null : ((Number)rows.get(0).get("id")).longValue();
                Object anterior = cid == null ? null : RegistrosTextuais.ler(s,cid);
                Object nomeAnterior = cid == null ? null : rows.get(0).get("nome");
                boolean igual = Objects.equals(anterior,c.dadosTecnicos()) && Objects.equals(nomeAnterior,c.nome());
                var item = new LinkedHashMap<String,Object>();
                item.put("codigo",c.codigo()); item.put("nome",c.nome()); item.put("clienteId",cid);
                item.put("dadosTecnicos",c.dadosTecnicos()); item.put("anterior",anterior);
                item.put("nomeAnterior",nomeAnterior);
                item.put("pendencias",cid != null && !Boolean.TRUE.equals(rows.get(0).get("ativo")) ?
                    List.of("Cliente inativo: restaure antes de importar") : List.of());
                item.put("alteracoes",igual ? List.of() : List.of(Map.of("id","registro")));
                itens.add(item);
            }
        }
        var p = Map.<String,Object>of("modo","TEXTUAL","itens",itens);
        long id = s.db.queryForObject("INSERT INTO importacoes(empresa_id,usuario_id,revisao,previa_cifrada) VALUES (?,?,?,?) RETURNING id",
            Long.class,s.empresa(),atual().id(),s.revisao(),s.cofre.cifrar(Json.escrever(p)));
        s.audit("PREVIA_IMPORTACAO",id);
        return Map.of("id",id,"modo","TEXTUAL","itens",itens);
    }

    Map<String,Object> confirmarTextual(long id,Map<String,Object> p,Map<String,Object> b) {
        var itens = lista(p.get("itens"));
        var selecao = lista(b.get("itens"));
        if (selecao.isEmpty()) throw erro(HttpStatus.BAD_REQUEST,"Selecione registros");
        var usados = new HashSet<String>();
        int gravados = 0;
        for (var sel : selecao) {
            String codigo = texto(sel,"codigo",50);
            if (!usados.add(codigo)) throw erro(HttpStatus.BAD_REQUEST,"Item repetido");
            var c = itens.stream().filter(x -> codigo.equals(x.get("codigo"))).findFirst()
                .orElseThrow(() -> erro(HttpStatus.NOT_FOUND,"Item não encontrado"));
            if (!((List<?>)c.get("pendencias")).isEmpty()) throw erro(HttpStatus.UNPROCESSABLE_CONTENT,"Registro com pendência");
            if (!List.of("registro").equals(sel.get("alteracoes")))
                throw erro(HttpStatus.BAD_REQUEST,"Confirme a substituição integral do registro selecionado");
            if (((List<?>)c.get("alteracoes")).isEmpty()) continue;
            long cid = c.get("clienteId") == null ? s.criarCliente(codigo,texto(c,"nome",150)) : ((Number)c.get("clienteId")).longValue();
            if (!Boolean.TRUE.equals(s.cliente(cid).get("ativo"))) throw erro(HttpStatus.CONFLICT,"Cliente inativo");
            RegistrosTextuais.salvar(s,cid,texto(c,"nome",150),codigo,c.get("dadosTecnicos"));
            s.mudou("IMPORTAR_CLIENTE",cid);
            gravados++;
        }
        s.db.update("UPDATE importacoes SET status='CONFIRMADA',previa_cifrada=? WHERE id=?",
            s.cofre.cifrar(Json.escrever(Map.of("modo","TEXTUAL","itens",List.of(),"processados",gravados))),id);
        s.audit("CONFIRMAR_IMPORTACAO",id);
        return Map.of("id",id,"status","CONFIRMADA","processados",gravados);
    }

    @GetMapping
    public List<Map<String, Object>> historico(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "100") int size) {
        int limite = Math.max(1, Math.min(100, size));
        long offset = (long) Math.max(0, page) * limite;
        return s.db.queryForList(
                "SELECT id,status,criado_em,expira_em FROM importacoes WHERE empresa_id=? ORDER BY id DESC LIMIT ? OFFSET ?",
                s.empresa(),
                limite,
                offset);
    }

    @GetMapping("/{id}")
    public Map<String, Object> ver(@PathVariable long id) {
        var r = registro(id);
        return Map.of("id", id, "status", r.get("status"), "previa", previa(r));
    }

    void aberta(Map<String, Object> r) {
        if (!"PREVIA".equals(r.get("status")) || !Boolean.TRUE.equals(s.db.queryForObject("SELECT expira_em>now() FROM importacoes WHERE id=?", Boolean.class, r.get("id"))) || ((Number) r.get("revisao")).longValue() != s.revisao()) {
            throw erro(HttpStatus.CONFLICT, "Prévia encerrada, expirada ou desatualizada");
    
        }}

    @PatchMapping("/{id}/itens/{codigo}")
    @Transactional
    public Map<String, Object> corrigir(@PathVariable long id, @PathVariable String codigo, @RequestBody Map<String, Object> b) {
        s.lock();
        var r = registro(id);
        aberta(r);
        var p = previa(r);
        if ("TEXTUAL".equals(p.get("modo"))) throw erro(HttpStatus.BAD_REQUEST,"Use o editor textual após confirmar");
        var itens = lista(p.get("itens"));
        int index = -1;
        for (int i = 0; i < itens.size(); i++) {
            if (codigo.equals(itens.get(i).get("codigo"))) {
                index = i;
        
            }
        }if (index < 0) {
            throw erro(HttpStatus.NOT_FOUND, "Item não encontrado");
        
        }var c = new LinkedHashMap<String, Object>();
        c.put("codigo", codigo);
        c.put("nome", texto(b, "nome", 150));
        c.put("equipamentos", lista(b.get("equipamentos")));
        c.put("pendencias", List.of());
        itens.set(index, comparar(c));
        p.put("itens", itens);
        s.db.update("UPDATE importacoes SET previa_cifrada=? WHERE id=?", s.cofre.cifrar(Json.escrever(p)), id);
        return p;
    }

    @PostMapping("/{id}/cancelar")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void cancelar(@PathVariable long id) {
        s.lock();
        var r = registro(id);
        if (!"PREVIA".equals(r.get("status"))) {
            throw erro(HttpStatus.CONFLICT, "Prévia encerrada");
        
        }s.db.update("UPDATE importacoes SET status='CANCELADA',previa_cifrada=? WHERE id=?", s.cofre.cifrar("{\"itens\":[]}"), id);
        s.audit("CANCELAR_IMPORTACAO", id);
    }

    @PostMapping("/{id}/confirmar")
    @Transactional
    public Map<String, Object> confirmar(@PathVariable long id, @RequestBody Map<String, Object> b) {
        if (b == null) {
            throw erro(HttpStatus.BAD_REQUEST, "Corpo inválido");
        }
        s.lock();
        var r = registro(id);
        if ("CONFIRMADA".equals(r.get("status"))) {
            return Map.of("id", id, "status", "CONFIRMADA");
        
        }aberta(r);
        var p = previa(r);
        if ("TEXTUAL".equals(p.get("modo"))) return confirmarTextual(id,p,b);
        var itens = lista(p.get("itens"));
        var selecao = lista(b.get("itens"));
        if (selecao.isEmpty()) {
            throw erro(HttpStatus.BAD_REQUEST, "Selecione itens");
        
        }Set<String> usados = new HashSet<>();
        for (var sel : selecao) {
            String codigo = texto(sel, "codigo", 50);
            if (!usados.add(codigo)) {
                throw erro(HttpStatus.BAD_REQUEST, "Item repetido");
            
            }var c = itens.stream().filter(x -> codigo.equals(x.get("codigo"))).findFirst().orElseThrow(() -> erro(HttpStatus.NOT_FOUND, "Item não encontrado"));
            if (!((List<?>) c.get("pendencias")).isEmpty()) {
                throw erro(HttpStatus.UNPROCESSABLE_CONTENT, "Corrija as pendências");
            
            }if (!(sel.get("alteracoes") instanceof List<?> keys)) {
                throw erro(HttpStatus.BAD_REQUEST, "Selecione alterações");
            
            }var dif = lista(c.get("alteracoes"));
            for (Object key : keys) {
                if (dif.stream().noneMatch(x -> Objects.equals(x.get("id"), key))) {
                    throw erro(HttpStatus.BAD_REQUEST, "Alteração desconhecida");
            
                }
            }long cid;
            if (c.get("clienteId") == null) {
                cid = s.criarCliente(codigo, (String) c.get("nome"));
            } else {
                cid = ((Number) c.get("clienteId")).longValue();
                if (keys.contains("nome")) {
                    s.db.update("UPDATE clientes SET nome=?,versao=versao+1 WHERE id=?", c.get("nome"), cid);
            
                }}
            for (var e : lista(c.get("equipamentos"))) {
                String tipo = (String) e.get("tipo");
                int seq = Math.toIntExact(numero(e, "sequencia"));
                String key = tipo + ":" + seq;
                var data = mapa(e.get("dados"));
                var old = s.db.queryForList("SELECT * FROM equipamentos WHERE cliente_id=? AND tipo=? AND sequencia=?", cid, tipo, seq);
                if (old.isEmpty()) {
                    if (keys.contains(key + ":novo")) {
                        s.criarEquip(cid, tipo, seq, (String) e.get("nome"), data);
                
                    }} else {
                    var eq = s.abrir(old.get(0));
                    var d = mapa(eq.get("dados"));
                    boolean changed = keys.contains(key + ":nome");
                    String nome = changed ? (String) e.get("nome") : (String) eq.get("nome");
                    for (var f : data.entrySet()) {
                        if (keys.contains(key + ":" + f.getKey())) {
                            d.put(f.getKey(), f.getValue());
                            changed = true;
                        }
                    
                    }if (changed) {
                        validar(tipo, d);
                        s.db.update(
                                "UPDATE equipamentos SET nome=?,dados_cifrados=?,versao=versao+1 WHERE id=?",
                                nome,
                                s.cofre.cifrar(Json.escrever(d)),
                                eq.get("id"));
                    }
                }
            }
            s.mudou("IMPORTAR_CLIENTE", cid);
        }
        s.db.update("UPDATE importacoes SET status='CONFIRMADA',previa_cifrada=? WHERE id=?", s.cofre.cifrar("{\"itens\":[]}"), id);
        s.audit("CONFIRMAR_IMPORTACAO", id);
        return Map.of("id", id, "status", "CONFIRMADA");
    }
}
