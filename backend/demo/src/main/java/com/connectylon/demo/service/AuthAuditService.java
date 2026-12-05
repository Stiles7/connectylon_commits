package com.connectylon.demo.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthAuditService {

    private final JdbcTemplate db;

    public AuthAuditService(JdbcTemplate db) {
        this.db = db;
    }

    @Transactional
    public void registrar(String evento, Long empresaId, Long usuarioId) {
        inserir(evento, empresaId, usuarioId);
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void registrarIndependente(String evento, Long empresaId, Long usuarioId) {
        inserir(evento, empresaId, usuarioId);
    }

    private void inserir(String evento, Long empresaId, Long usuarioId) {
        db.update(
                "INSERT INTO auth_eventos(evento,empresa_id,usuario_id) VALUES (?,?,?)",
                evento,
                empresaId,
                usuarioId);
    }
}
