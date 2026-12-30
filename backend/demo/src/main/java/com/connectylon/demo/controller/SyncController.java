package com.connectylon.demo.controller;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;
import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import static com.connectylon.demo.security.Seguranca.atual;
import com.connectylon.demo.service.Cadastros;
import com.connectylon.demo.service.AuthAuditService;
import static com.connectylon.demo.service.Cadastros.erro;
import static com.connectylon.demo.service.Cadastros.numero;
import static com.connectylon.demo.service.Cadastros.texto;

@RestController
@RequestMapping("/api/v1")
public class SyncController {

    private final Cadastros s;
    private final AuthAuditService authAudit;

    public SyncController(Cadastros s, AuthAuditService authAudit) {
        this.s = s;
        this.authAudit = authAudit;
    }

    @GetMapping("/sync/status")
    public Map<String, Object> status(@RequestParam(required = false) String dispositivo) {
        if (dispositivo != null) verificarDispositivo(dispositivo, false);
        Map<String, Object> resposta = new java.util.LinkedHashMap<>();
        resposta.put("usuarioId", atual().id());
        resposta.put("empresaId", s.empresa());
        resposta.put("perfil", atual().perfil());
        resposta.put("servidorEm", Instant.now().toString());
        resposta.put("revisao", s.revisao());
        resposta.put("atualizadoEm", s.atualizadoEmDados());
        return resposta;
    }

    @GetMapping("/sync/snapshot")
    @Transactional
    public Map<String, Object> snapshot(@RequestParam String dispositivo) {
        s.lock();
        if (dispositivo.isBlank() || dispositivo.length() > 150) {
            throw erro(HttpStatus.BAD_REQUEST, "Dispositivo inválido");
        
        }int n = s.db.update("INSERT INTO dispositivos(usuario_id,identificador) VALUES (?,?) ON CONFLICT(usuario_id,identificador) DO UPDATE SET ultimo_acesso=now() WHERE dispositivos.ativo", atual().id(), dispositivo);
        if (n == 0) {
            throw erro(HttpStatus.FORBIDDEN, "Dispositivo bloqueado");
        
        }var c = s.db.queryForList("SELECT id,codigo,nome,ativo,versao,dados_tecnicos_cifrados FROM clientes WHERE empresa_id=? AND ativo ORDER BY id", s.empresa());
        for (var row : c) {
            String cipher = (String) row.remove("dados_tecnicos_cifrados");
            row.put("dadosTecnicos", cipher == null ? null : s.cofre.abrir(cipher));
        }
        var e = s.db.queryForList("SELECT e.* FROM equipamentos e JOIN clientes c ON c.id=e.cliente_id WHERE c.empresa_id=? AND c.ativo AND e.ativo ORDER BY e.id", s.empresa()).stream().map(s::abrir).toList();
        s.audit("SYNC_SNAPSHOT", null);
        Map<String, Object> resposta = new java.util.LinkedHashMap<>();
        resposta.put("usuarioId", atual().id());
        resposta.put("empresaId", s.empresa());
        resposta.put("perfil", atual().perfil());
        resposta.put("servidorEm", Instant.now().toString());
        resposta.put("revisao", s.revisao());
        resposta.put("atualizadoEm", s.atualizadoEmDados());
        resposta.put("clientes", c);
        resposta.put("equipamentos", e);
        return resposta;
    }

    @PostMapping("/sync/confirmar")
    @Transactional
    public void confirmar(@RequestBody Map<String, Object> b) {
        long r = numero(b, "revisao");
        if (r < 0 || r > s.revisao()) {
            throw erro(HttpStatus.BAD_REQUEST, "Revisão inválida");
        
        }String d = texto(b, "dispositivo", 150);
        int n = s.db.update("INSERT INTO dispositivos(usuario_id,identificador,ultima_revisao) VALUES (?,?,?) ON CONFLICT(usuario_id,identificador) DO UPDATE SET ultima_revisao=GREATEST(dispositivos.ultima_revisao,excluded.ultima_revisao),ultimo_acesso=now() WHERE dispositivos.ativo", atual().id(), d, r);
        if (n == 0) {
            throw erro(HttpStatus.FORBIDDEN, "Dispositivo bloqueado");
        }
        s.audit("SYNC_CONFIRMAR", null);
    }

    // O dispositivo precisa ter sido cadastrado por download autenticado.
    private void verificarDispositivo(String dispositivo, boolean bloquearLinha) {
        if (dispositivo.isBlank() || dispositivo.length() > 150) {
            throw erro(HttpStatus.BAD_REQUEST, "Dispositivo inválido");
        }
        var rows = s.db.queryForList(
                "SELECT ativo FROM dispositivos WHERE usuario_id=? AND identificador=?"
                        + (bloquearLinha ? " FOR UPDATE" : ""),
                atual().id(), dispositivo);
        if (rows.size() != 1 || !Boolean.TRUE.equals(rows.get(0).get("ativo"))) {
            throw erro(HttpStatus.FORBIDDEN, "Dispositivo não autorizado");
        }
    }

    public record ConsultaOffline(UUID eventoId, Long clienteId, Instant ocorridoEm) {}
    public record LoteOffline(String dispositivo, List<ConsultaOffline> eventos) {}

    @PostMapping("/sync/consultas-offline")
    @Transactional
    public Map<String, Object> consultasOffline(@RequestBody LoteOffline lote) {
        if (!"TECNICO".equals(atual().perfil())) {
            throw erro(HttpStatus.FORBIDDEN, "Acesso negado");
        }
        if (lote == null || lote.dispositivo() == null || lote.eventos() == null
                || lote.eventos().isEmpty() || lote.eventos().size() > 100) {
            throw erro(HttpStatus.BAD_REQUEST, "Lote inválido");
        }
        verificarDispositivo(lote.dispositivo(), true);
        int inseridos = 0;
        for (var evento : lote.eventos()) {
            if (evento == null || evento.eventoId() == null || evento.clienteId() == null
                    || evento.clienteId() <= 0 || evento.ocorridoEm() == null
                    || evento.ocorridoEm().isAfter(Instant.now().plusSeconds(300))) {
                throw erro(HttpStatus.BAD_REQUEST, "Evento inválido");
            }
            // Inclui clientes desativados após a consulta, mas nunca de outra empresa.
            s.cliente(evento.clienteId());
            inseridos += s.db.update("""
                    INSERT INTO auditoria(empresa_id,usuario_id,acao,alvo_id,evento_offline_id,
                        dispositivo_offline,ocorrido_dispositivo_em)
                    VALUES (?,?,'CONSULTA_CLIENTE_OFFLINE',?,?,?,?)
                    ON CONFLICT (empresa_id,usuario_id,dispositivo_offline,evento_offline_id) DO NOTHING
                    """, s.empresa(), atual().id(), evento.clienteId(), evento.eventoId(),
                    lote.dispositivo(), OffsetDateTime.ofInstant(evento.ocorridoEm(), ZoneOffset.UTC));
        }
        return Map.of("recebidos", lote.eventos().size(), "inseridos", inseridos);
    }

    @GetMapping("/dispositivos")
    public List<Map<String, Object>> dispositivos() {
        return s.db.queryForList("SELECT d.* FROM dispositivos d JOIN usuarios u ON u.id=d.usuario_id WHERE u.empresa_id=?", s.empresa());
    }

    @PatchMapping("/dispositivos/{id}")
    @Transactional
    public void dispositivo(@PathVariable long id, @RequestBody Map<String, Object> b) {
        if (b == null) {
            throw erro(HttpStatus.BAD_REQUEST, "Corpo inválido");
        }
        if (!(b.get("ativo") instanceof Boolean ativo)) {
            throw erro(HttpStatus.BAD_REQUEST, "ativo obrigatório");
        
        }var d = s.um("SELECT d.usuario_id FROM dispositivos d JOIN usuarios u ON u.id=d.usuario_id WHERE d.id=? AND u.empresa_id=?", id, s.empresa());
        s.db.update("UPDATE dispositivos SET ativo=? WHERE id=?", ativo, id);
        if (!ativo) {
            long usuarioId = ((Number) d.get("usuario_id")).longValue();
            int sessoesRevogadas = s.db.update("DELETE FROM sessoes WHERE usuario_id=?", usuarioId);
            if (sessoesRevogadas > 0) {
                authAudit.registrar("SESSOES_REVOGADAS", s.empresa(), usuarioId);
            }
        
        }s.audit("ALTERAR_DISPOSITIVO", id);
    }
}
