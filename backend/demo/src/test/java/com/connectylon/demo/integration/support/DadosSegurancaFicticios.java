package com.connectylon.demo.integration.support;

import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

public final class DadosSegurancaFicticios {

    private static final AtomicLong PROXIMO_CNPJ = new AtomicLong(71000000000000L);

    private final JdbcTemplate db;
    private final BCryptPasswordEncoder encoder;
    private final Set<Long> empresasCriadas = new LinkedHashSet<>();

    public DadosSegurancaFicticios(JdbcTemplate db, BCryptPasswordEncoder encoder) {
        this.db = db;
        this.encoder = encoder;
    }

    public Empresa criarEmpresa(String identificador) {
        String cnpj = String.format(Locale.ROOT, "%014d", PROXIMO_CNPJ.incrementAndGet());
        String nome = "Empresa ficticia " + identificador + " " + UUID.randomUUID();
        long id = db.queryForObject(
                "INSERT INTO empresas(nome,cnpj) VALUES (?,?) RETURNING id",
                Long.class,
                nome,
                cnpj);
        empresasCriadas.add(id);
        return new Empresa(id, cnpj);
    }

    public long criarUsuario(
            Empresa empresa,
            String nome,
            String email,
            String senha,
            String perfil,
            boolean ativo) {
        return db.queryForObject(
                "INSERT INTO usuarios(empresa_id,nome,email,senha_hash,perfil,ativo) VALUES (?,?,?,?,?,?) RETURNING id",
                Long.class,
                empresa.id(),
                nome,
                email,
                encoder.encode(senha),
                perfil,
                ativo);
    }

    public long criarCliente(Empresa empresa, String codigo, String nome) {
        return db.queryForObject(
                "INSERT INTO clientes(empresa_id,codigo,nome) VALUES (?,?,?) RETURNING id",
                Long.class,
                empresa.id(),
                codigo,
                nome);
    }

    public String novoEmail(String identificador) {
        return identificador + "-" + UUID.randomUUID() + "@example.invalid";
    }

    public void limpar() {
        for (long empresaId : empresasCriadas) {
            db.update(
                    "DELETE FROM auth_eventos WHERE empresa_id=? OR usuario_id IN (SELECT id FROM usuarios WHERE empresa_id=?)",
                    empresaId,
                    empresaId);
            db.update(
                    "DELETE FROM auth_refresh_consumidos WHERE empresa_id=? OR usuario_id IN (SELECT id FROM usuarios WHERE empresa_id=?)",
                    empresaId,
                    empresaId);
            db.update(
                    "DELETE FROM sessoes WHERE usuario_id IN (SELECT id FROM usuarios WHERE empresa_id=?)",
                    empresaId);
            db.update(
                    "DELETE FROM dispositivos WHERE usuario_id IN (SELECT id FROM usuarios WHERE empresa_id=?)",
                    empresaId);
            db.update("DELETE FROM importacoes WHERE empresa_id=?", empresaId);
            db.update("DELETE FROM auditoria WHERE empresa_id=?", empresaId);
            db.update("DELETE FROM revisoes_empresa WHERE empresa_id=?", empresaId);
            db.update(
                    "DELETE FROM equipamentos WHERE cliente_id IN (SELECT id FROM clientes WHERE empresa_id=?)",
                    empresaId);
            db.update("DELETE FROM historico_textual_clientes WHERE cliente_id IN (SELECT id FROM clientes WHERE empresa_id=?)", empresaId);
            db.update("DELETE FROM clientes WHERE empresa_id=?", empresaId);
            db.update("DELETE FROM usuarios WHERE empresa_id=?", empresaId);
            db.update("DELETE FROM empresas WHERE id=?", empresaId);
        }
        empresasCriadas.clear();
    }

    public record Empresa(long id, String cnpj) {
    }
}
