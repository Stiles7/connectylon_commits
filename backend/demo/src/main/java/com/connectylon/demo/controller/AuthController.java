package com.connectylon.demo.controller;

import java.util.Map;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Set;

import org.springframework.http.HttpStatus;
import org.springframework.core.env.Environment;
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

import com.connectylon.demo.dto.LoginRequest;
import com.connectylon.demo.security.ClientAddressResolver;
import static com.connectylon.demo.security.Seguranca.hash;
import static com.connectylon.demo.security.Seguranca.token;
import com.connectylon.demo.service.AuthAuditService;
import com.connectylon.demo.service.AuthRateLimitExceededException;
import com.connectylon.demo.service.AuthRateLimitService;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validator;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {

    private final JdbcTemplate db;
    private final BCryptPasswordEncoder encoder;
    private final Validator validator;
    private final AuthAuditService audit;
    private final AuthRateLimitService rateLimit;
    private final ClientAddressResolver addressResolver;
    private final String senhaDummyHash;

    public AuthController(
            JdbcTemplate db,
            BCryptPasswordEncoder encoder,
            Validator validator,
            AuthAuditService audit,
            AuthRateLimitService rateLimit,
            ClientAddressResolver addressResolver) {
        this.db = db;
        this.encoder = encoder;
        this.validator = validator;
        this.audit = audit;
        this.rateLimit = rateLimit;
        this.addressResolver = addressResolver;
        this.senhaDummyHash = encoder.encode(token());
    }

    private Map<String, Object> emitir(long id, String perfil) {
        String a = token(), r = token();
        db.update("INSERT INTO sessoes VALUES (?,?,?,now()+interval '15 minutes',now()+interval '7 days')", hash(a), hash(r), id);
        return Map.of("accessToken", a, "refreshToken", r, "perfil", perfil, "expiresIn", 900);
    }

    @PostMapping("/login")
    @Transactional
    public Map<String, Object> login(@RequestBody(required = false) LoginRequest requisicao, HttpServletRequest request) {
        if (requisicao == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        LoginRequest credenciais = requisicao.normalizado();
        Set<ConstraintViolation<LoginRequest>> violacoes = validator.validate(credenciais);
        if (!violacoes.isEmpty()
                || credenciais.senha().getBytes(StandardCharsets.UTF_8).length > 72) {
            audit.registrarIndependente("LOGIN_INVALIDO", null, null);
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }

        String endereco = addressResolver.resolver(request);
        AuthRateLimitService.FailureCount tentativa =
                rateLimit.registrarTentativaPar(endereco, credenciais.empresa(), credenciais.email());
        if (rateLimit.excedeuLimitePar(tentativa)) {
            if (rateLimit.primeiroBloqueioPar(tentativa)) {
                Long empresaId = db.query(
                        "SELECT id FROM empresas WHERE cnpj=?",
                        rs -> rs.next() ? rs.getLong(1) : null,
                        credenciais.empresa());
                Long usuarioId = empresaId == null
                        ? null
                        : db.query(
                                "SELECT id FROM usuarios WHERE empresa_id=? AND lower(email)=?",
                                rs -> rs.next() ? rs.getLong(1) : null,
                                empresaId,
                                credenciais.email());
                audit.registrarIndependente(
                        "RATE_LIMIT_PAR",
                        empresaId,
                        usuarioId);
            }
            throw new AuthRateLimitExceededException(
                    tentativa.retryAfterSeconds(),
                    rateLimit.primeiroBloqueioPar(tentativa));
        }

        List<Map<String, Object>> usuarios = db.queryForList("""
                SELECT e.id AS empresa_id,e.ativo AS empresa_ativa,
                       u.id,u.perfil,u.senha_hash,u.ativo AS usuario_ativo
                FROM empresas e
                LEFT JOIN usuarios u ON u.empresa_id=e.id AND lower(u.email)=?
                WHERE e.cnpj=?
                """, credenciais.email(), credenciais.empresa());
        Map<String, Object> resultado = usuarios.size() == 1 ? usuarios.get(0) : null;
        Map<String, Object> usuario = resultado == null || resultado.get("id") == null ? null : resultado;
        String hashSenha = usuario == null ? senhaDummyHash : (String) usuario.get("senha_hash");
        boolean senhaCorreta = encoder.matches(credenciais.senha(), hashSenha);
        boolean autenticado = usuario != null
                && Boolean.TRUE.equals(usuario.get("usuario_ativo"))
                && Boolean.TRUE.equals(usuario.get("empresa_ativa"))
                && senhaCorreta;

        if (!autenticado) {
            Long empresaId = resultado == null ? null : ((Number) resultado.get("empresa_id")).longValue();
            Long usuarioId = usuario == null ? null : ((Number) usuario.get("id")).longValue();
            AuthRateLimitService.FailureCount falhas =
                    rateLimit.registrarFalha(credenciais.empresa(), credenciais.email(), tentativa.par());
            audit.registrarIndependente("LOGIN_INVALIDO", empresaId, usuarioId);
            if (AuthRateLimitService.excedeuLimiteDistribuido(falhas)) {
                audit.registrarIndependente("TENTATIVAS_DISTRIBUIDAS", empresaId, usuarioId);
            }
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }

        long empresaId = ((Number) usuario.get("empresa_id")).longValue();
        long usuarioId = ((Number) usuario.get("id")).longValue();
        rateLimit.limparFalhas(endereco, credenciais.empresa(), credenciais.email());
        audit.registrar("LOGIN_SUCESSO", empresaId, usuarioId);
        return emitir(usuarioId, (String) usuario.get("perfil"));
    }

    @PostMapping("/refresh")
    @Transactional
    public Map<String, Object> refresh(@RequestBody Map<String, String> b) {
        if (b.get("refresh") == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);

        }
        String refresh = b.get("refresh");
        if (refresh.isBlank() || refresh.length() > 256) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
        String h = hash(refresh);
        db.update("""
                DELETE FROM auth_refresh_consumidos
                WHERE token_hash IN (
                    SELECT token_hash FROM auth_refresh_consumidos
                    WHERE expira_em<=now() ORDER BY expira_em LIMIT 500
                )
                """);
        var l = db.queryForList("""
                SELECT u.id,u.empresa_id,u.perfil,s.refresh_expira_em
                FROM sessoes s JOIN usuarios u ON u.id=s.usuario_id
                JOIN empresas e ON e.id=u.empresa_id
                WHERE s.refresh_hash=? AND s.refresh_expira_em>now() AND u.ativo AND e.ativo
                FOR UPDATE OF s
                """, h);
        if (l.isEmpty()) {
            Long[] reutilizado = db.query("""
                    SELECT empresa_id,usuario_id FROM auth_refresh_consumidos
                    WHERE token_hash=? AND expira_em>now()
                    """, rs -> rs.next()
                            ? new Long[] {
                                    rs.getObject(1, Long.class),
                                    rs.getObject(2, Long.class)
                            }
                            : null, h);
            if (reutilizado != null) {
                audit.registrarIndependente(
                        "REFRESH_REUTILIZADO",
                        reutilizado[0],
                        reutilizado[1]);
            }
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
        Map<String, Object> sessao = l.get(0);
        long usuarioId = ((Number) sessao.get("id")).longValue();
        long empresaId = ((Number) sessao.get("empresa_id")).longValue();
        db.update(
                "INSERT INTO auth_refresh_consumidos(token_hash,empresa_id,usuario_id,expira_em) VALUES (?,?,?,?)",
                h,
                empresaId,
                usuarioId,
                sessao.get("refresh_expira_em"));
        db.update("DELETE FROM sessoes WHERE refresh_hash=?", h);
        audit.registrar("REFRESH_SUCESSO", empresaId, usuarioId);
        return emitir(usuarioId, (String) sessao.get("perfil"));
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void logout(@RequestHeader("Authorization") String a) {
        var sessao = db.query("""
                SELECT u.empresa_id,u.id FROM sessoes s JOIN usuarios u ON u.id=s.usuario_id
                WHERE s.token_hash=?
                """, rs -> rs.next() ? new long[] {rs.getLong(1), rs.getLong(2)} : null, hash(a.substring(7)));
        if (sessao != null) {
            db.update("DELETE FROM sessoes WHERE token_hash=?", hash(a.substring(7)));
            audit.registrar("LOGOUT", sessao[0], sessao[1]);
        }
    }
}
