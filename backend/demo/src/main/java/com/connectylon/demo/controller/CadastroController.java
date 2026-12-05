package com.connectylon.demo.controller;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import static com.connectylon.demo.security.Seguranca.atual;
import com.connectylon.demo.service.Cadastros;
import static com.connectylon.demo.service.Cadastros.erro;
import static com.connectylon.demo.service.Cadastros.mapa;
import static com.connectylon.demo.service.Cadastros.numero;
import static com.connectylon.demo.service.Cadastros.texto;
import static com.connectylon.demo.service.Cadastros.validar;
import com.connectylon.demo.service.Json;
import com.connectylon.demo.service.AuthAuditService;

@RestController
@RequestMapping("/api/v1")
public class CadastroController {

    private final Cadastros s;
    private final BCryptPasswordEncoder encoder;
    private final AuthAuditService authAudit;

    public CadastroController(Cadastros s, BCryptPasswordEncoder encoder, AuthAuditService authAudit) {
        this.s = s;
        this.encoder = encoder;
        this.authAudit = authAudit;
    }

    boolean gerente() {
        return atual().perfil().equals("GERENCIA");
    }

    @GetMapping("/clientes")
    public List<Map<String, Object>> listar(@RequestParam(defaultValue = "") String q, @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "50") int size) {
        return s.db.queryForList("SELECT id,codigo,nome,ativo,versao FROM clientes WHERE empresa_id=? AND (ativo OR ?) AND (nome ILIKE ? OR codigo ILIKE ?) ORDER BY nome,id LIMIT ? OFFSET ?", s.empresa(), gerente(), "%" + q + "%", "%" + q + "%", Math.max(1, Math.min(100, size)), (long) Math.max(0, page) * Math.max(1, Math.min(100, size)));
    }

    @GetMapping("/clientes/{id}")
    @Transactional
    public Map<String, Object> detalhe(@PathVariable long id) {
        var c = s.cliente(id);
        if (!gerente() && !Boolean.TRUE.equals(c.get("ativo"))) {
            throw erro(HttpStatus.NOT_FOUND, "Cliente não encontrado");
        
        }c.put("equipamentos", s.equipamentos(id, !gerente()));
        s.audit("CONSULTA_CLIENTE", id);
        return c;
    }

    @PostMapping("/clientes")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Map<String, Object> criar(@RequestBody Map<String, Object> b) {
        s.lock();
        long id = s.criarCliente(texto(b, "codigo", 50), texto(b, "nome", 150));
        s.mudou("CRIAR_CLIENTE", id);
        return s.cliente(id);
    }

    @PatchMapping("/clientes/{id}")
    @Transactional
    public Map<String, Object> editar(@PathVariable long id, @RequestBody Map<String, Object> b) {
        s.lock();
        var c = s.cliente(id);
        if (numero(b, "versao") != ((Number) c.get("versao")).longValue()) {
            throw erro(HttpStatus.CONFLICT, "Versão divergente");
        
        }s.db.update("UPDATE clientes SET codigo=?,nome=?,versao=versao+1 WHERE id=?", b.containsKey("codigo") ? texto(b, "codigo", 50) : c.get("codigo"), b.containsKey("nome") ? texto(b, "nome", 150) : c.get("nome"), id);
        s.mudou("EDITAR_CLIENTE", id);
        return s.cliente(id);
    }

    private void ativoCliente(long id, boolean ativo) {
        s.lock();
        s.cliente(id);
        s.db.update("UPDATE clientes SET ativo=?,versao=versao+1 WHERE id=?", ativo, id);
        s.mudou(ativo ? "RESTAURAR_CLIENTE" : "DESATIVAR_CLIENTE", id);
    }

    @DeleteMapping("/clientes/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void excluir(@PathVariable long id) {
        ativoCliente(id, false);
    }

    @PostMapping("/clientes/{id}/restaurar")
    @Transactional
    public Map<String, Object> restaurar(@PathVariable long id) {
        ativoCliente(id, true);
        return s.cliente(id);
    }

    @PostMapping("/clientes/{id}/equipamentos")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Map<String, Object> criarEquip(@PathVariable long id, @RequestBody Map<String, Object> b) {
        s.lock();
        if (!Boolean.TRUE.equals(s.cliente(id).get("ativo"))) {
            throw erro(HttpStatus.CONFLICT, "Cliente inativo");
        
        }long e = s.criarEquip(id, texto(b, "tipo", 25), Math.toIntExact(numero(b, "sequencia")), texto(b, "nome", 150), mapa(b.getOrDefault("dados", Map.of())));
        s.mudou("CRIAR_EQUIPAMENTO", e);
        return s.equipamento(e);
    }

    @PatchMapping("/equipamentos/{id}")
    @Transactional
    public Map<String, Object> editarEquip(@PathVariable long id, @RequestBody Map<String, Object> b) {
        s.lock();
        var e = s.equipamento(id);
        if (numero(b, "versao") != ((Number) e.get("versao")).longValue()) {
            throw erro(HttpStatus.CONFLICT, "Versão divergente");
        
        }var d = mapa(e.get("dados"));
        if (b.containsKey("dados")) {
            d.putAll(mapa(b.get("dados")));
        
        }validar((String) e.get("tipo"), d);
        s.db.update("UPDATE equipamentos SET nome=?,dados_cifrados=?,versao=versao+1 WHERE id=?", b.containsKey("nome") ? texto(b, "nome", 150) : e.get("nome"), s.cofre.cifrar(Json.escrever(d)), id);
        s.mudou("EDITAR_EQUIPAMENTO", id);
        return s.equipamento(id);
    }

    private void ativoEquip(long id, boolean ativo) {
        s.lock();
        s.equipamento(id);
        s.db.update("UPDATE equipamentos SET ativo=?,versao=versao+1 WHERE id=?", ativo, id);
        s.mudou(ativo ? "RESTAURAR_EQUIPAMENTO" : "DESATIVAR_EQUIPAMENTO", id);
    }

    @DeleteMapping("/equipamentos/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void excluirEquip(@PathVariable long id) {
        ativoEquip(id, false);
    }

    @PostMapping("/equipamentos/{id}/restaurar")
    @Transactional
    public Map<String, Object> restaurarEquip(@PathVariable long id) {
        ativoEquip(id, true);
        return s.equipamento(id);
    }

    @GetMapping("/usuarios")
    public List<Map<String, Object>> usuarios() {
        return s.db.queryForList("SELECT id,nome,email,perfil,ativo FROM usuarios WHERE empresa_id=? ORDER BY nome", s.empresa());
    }

    private String perfil(Map<String, Object> b) {
        String p = texto(b, "perfil", 20);
        if (!Set.of("GERENCIA", "TECNICO").contains(p)) {
            throw erro(HttpStatus.BAD_REQUEST, "Perfil inválido");
        
        }return p;
    }

    private String senha(Map<String, Object> b) {
        String p = texto(b, "senha", 72);
        if (p.length() < 12 || p.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 72) {
            throw erro(HttpStatus.BAD_REQUEST, "Senha deve ter ao menos 12 caracteres e até 72 bytes");
        
        }return encoder.encode(p);
    }

    @PostMapping("/usuarios")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Map<String, Object> criarUsuario(@RequestBody Map<String, Object> b) {
        long id = s.db.queryForObject("INSERT INTO usuarios(empresa_id,nome,email,perfil,senha_hash) VALUES (?,?,?,?,?) RETURNING id", Long.class, s.empresa(), texto(b, "nome", 150), texto(b, "email", 254).toLowerCase(Locale.ROOT), perfil(b), senha(b));
        s.audit("CRIAR_USUARIO", id);
        return Map.of("id", id);
    }

    @PatchMapping("/usuarios/{id}")
    @Transactional
    public void editarUsuario(@PathVariable long id, @RequestBody Map<String, Object> b) {
        if (id == atual().id()) {
            throw erro(HttpStatus.CONFLICT, "Não altere seu próprio perfil por esta rota");
        
        }var u = s.um("SELECT nome,perfil,ativo FROM usuarios WHERE id=? AND empresa_id=?", id, s.empresa());
        s.db.update("UPDATE usuarios SET nome=?,perfil=?,ativo=? WHERE id=? AND empresa_id=?", b.containsKey("nome") ? texto(b, "nome", 150) : u.get("nome"), b.containsKey("perfil") ? perfil(b) : u.get("perfil"), b.getOrDefault("ativo", u.get("ativo")), id, s.empresa());
        int sessoesRevogadas = s.db.update("DELETE FROM sessoes WHERE usuario_id=?", id);
        if (sessoesRevogadas > 0) {
            authAudit.registrar("SESSOES_REVOGADAS", s.empresa(), id);
        }
        s.audit("EDITAR_USUARIO", id);
    }

    @PostMapping("/usuarios/{id}/reset-senha")
    @Transactional
    public void reset(@PathVariable long id, @RequestBody Map<String, Object> b) {
        s.um("SELECT id FROM usuarios WHERE id=? AND empresa_id=?", id, s.empresa());
        s.db.update("UPDATE usuarios SET senha_hash=? WHERE id=? AND empresa_id=?", senha(b), id, s.empresa());
        int sessoesRevogadas = s.db.update("DELETE FROM sessoes WHERE usuario_id=?", id);
        if (sessoesRevogadas > 0) {
            authAudit.registrar("SESSOES_REVOGADAS", s.empresa(), id);
        }
        s.audit("RESET_SENHA", id);
    }

    @GetMapping("/auditoria")
    public List<Map<String, Object>> auditoria(@RequestParam(defaultValue = "0") int page) {
        return s.db.queryForList("SELECT * FROM auditoria WHERE empresa_id=? ORDER BY id DESC LIMIT 100 OFFSET ?", s.empresa(), Math.max(0, page) * 100L);
    }

    @GetMapping("/dashboard")
    public Map<String, Object> dashboard() {
        return Map.of("clientes", s.db.queryForObject("SELECT count(*) FROM clientes WHERE empresa_id=? AND ativo", Long.class, s.empresa()), "equipamentos", s.db.queryForObject("SELECT count(*) FROM equipamentos e JOIN clientes c ON c.id=e.cliente_id WHERE c.empresa_id=? AND c.ativo AND e.ativo", Long.class, s.empresa()), "usuarios", s.db.queryForObject("SELECT count(*) FROM usuarios WHERE empresa_id=? AND ativo", Long.class, s.empresa()));
    }
}
