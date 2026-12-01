package com.connectylon.demo.controller;

import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import static com.connectylon.demo.security.Seguranca.hash;
import static com.connectylon.demo.security.Seguranca.token;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {

    private final JdbcTemplate db;
    private final BCryptPasswordEncoder encoder;

    public AuthController(JdbcTemplate db, BCryptPasswordEncoder encoder) {
        this.db = db;
        this.encoder = encoder;
    }

    private Map<String, Object> emitir(long id, String perfil) {
        String a = token(), r = token();
        db.update("INSERT INTO sessoes VALUES (?,?,?,now()+interval '15 minutes',now()+interval '7 days')", hash(a), hash(r), id);
        return Map.of("accessToken", a, "refreshToken", r, "perfil", perfil, "expiresIn", 900);
    }

    @PostMapping("/login")
    @Transactional
    public Map<String, Object> login(@RequestBody Map<String, String> b) {
        var l = db.queryForList("SELECT u.* FROM usuarios u JOIN empresas e ON e.id=u.empresa_id WHERE e.cnpj=? AND lower(u.email)=lower(?) AND u.ativo AND e.ativo", b.get("empresa"), b.get("email"));
        if (l.size() != 1 || b.get("senha") == null || !encoder.matches(b.get("senha"), (String) l.get(0).get("senha_hash"))) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);

        }
        var u = l.get(0);
        return emitir(((Number) u.get("id")).longValue(), (String) u.get("perfil"));
    }

    @PostMapping("/refresh")
    @Transactional
    public Map<String, Object> refresh(@RequestBody Map<String, String> b) {
        if (b.get("refresh") == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);

        }
        String h = hash(b.get("refresh"));
        var l = db.queryForList("SELECT u.id,u.perfil FROM sessoes s JOIN usuarios u ON u.id=s.usuario_id JOIN empresas e ON e.id=u.empresa_id WHERE s.refresh_hash=? AND s.refresh_expira_em>now() AND u.ativo AND e.ativo FOR UPDATE OF s", h);
        if (l.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);

        }
        db.update("DELETE FROM sessoes WHERE refresh_hash=?", h);
        return emitir(((Number) l.get(0).get("id")).longValue(), (String) l.get(0).get("perfil"));
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void logout(@RequestHeader("Authorization") String a) {
        db.update("DELETE FROM sessoes WHERE token_hash=?", hash(a.substring(7)));
    }
}
