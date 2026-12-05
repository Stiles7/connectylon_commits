package com.connectylon.demo.service;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.HexFormat;
import java.util.concurrent.atomic.AtomicInteger;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthRateLimitService {

    private static final int DISTRIBUTED_FAILURE_THRESHOLD = 20;

    private final JdbcTemplate db;
    private final byte[] fingerprintKey;
    private final int windowSeconds;
    private final int maxIpRequests;
    private final int maxPairFailures;
    private final AtomicInteger cleanupCounter = new AtomicInteger();

    public AuthRateLimitService(
            JdbcTemplate db,
            Environment environment,
            @Value("${connectylon.auth-rate-limit.window-seconds:900}") int windowSeconds,
            @Value("${connectylon.auth-rate-limit.max-ip-requests:100}") int maxIpRequests,
            @Value("${connectylon.auth-rate-limit.max-pair-failures:5}") int maxPairFailures) {
        this.db = db;
        this.windowSeconds = positive(windowSeconds, "window-seconds");
        this.maxIpRequests = positive(maxIpRequests, "max-ip-requests");
        this.maxPairFailures = positive(maxPairFailures, "max-pair-failures");
        this.fingerprintKey = deriveFingerprintKey(environment.getProperty("DATA_KEY"));
    }

    public void admitirEndereco(String endereco) {
        Bucket bucket = incrementar("IP", endereco);
        if (bucket.tentativas() > maxIpRequests) {
            throw new AuthRateLimitExceededException(
                    bucket.retryAfterSeconds(),
                    bucket.tentativas() == maxIpRequests + 1);
        }
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public FailureCount registrarTentativaPar(String endereco, String empresa, String email) {
        Bucket bucket = incrementar("PAR", par(endereco, empresa, email));
        return new FailureCount(bucket.tentativas(), 0, bucket.retryAfterSeconds());
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public FailureCount registrarFalha(String empresa, String email, int tentativasPar) {
        int principal = incrementar("PRINCIPAL", par(empresa, email)).tentativas();
        return new FailureCount(tentativasPar, principal, 0);
    }

    @Transactional
    public void limparFalhas(String endereco, String empresa, String email) {
        db.update(
                "DELETE FROM auth_rate_limit_buckets WHERE bucket_hash IN (?,?)",
                fingerprint("PAR", par(endereco, empresa, email)),
                fingerprint("PRINCIPAL", par(empresa, email)));
    }

    @Transactional
    public void limparExpirados() {
        db.update("""
                DELETE FROM auth_rate_limit_buckets
                WHERE bucket_hash IN (
                    SELECT bucket_hash FROM auth_rate_limit_buckets
                    WHERE expira_em <= now()
                    ORDER BY expira_em
                    LIMIT 500
                )
                """);
    }

    public boolean excedeuLimitePar(FailureCount falhas) {
        return falhas.par() > maxPairFailures;
    }

    public boolean primeiroBloqueioPar(FailureCount falhas) {
        return falhas.par() == maxPairFailures + 1;
    }

    public static boolean excedeuLimiteDistribuido(FailureCount falhas) {
        return falhas.principal() == DISTRIBUTED_FAILURE_THRESHOLD + 1;
    }

    private Bucket incrementar(String tipo, String identificador) {
        if ((cleanupCounter.incrementAndGet() & 255) == 0) {
            limparExpirados();
        }
        return db.queryForObject("""
                INSERT INTO auth_rate_limit_buckets(bucket_hash,tipo,tentativas,iniciada_em,expira_em)
                VALUES (?, ?, 1, now(), now() + (? * interval '1 second'))
                ON CONFLICT (bucket_hash) DO UPDATE
                SET tentativas = CASE
                        WHEN auth_rate_limit_buckets.expira_em <= now() THEN 1
                        ELSE LEAST(auth_rate_limit_buckets.tentativas::bigint + 1, 2147483647)::integer
                    END,
                    iniciada_em = CASE
                        WHEN auth_rate_limit_buckets.expira_em <= now() THEN now()
                        ELSE auth_rate_limit_buckets.iniciada_em
                    END,
                    expira_em = CASE
                        WHEN auth_rate_limit_buckets.expira_em <= now()
                            THEN now() + (? * interval '1 second')
                        ELSE auth_rate_limit_buckets.expira_em
                    END
                RETURNING tentativas,
                    GREATEST(1, CEIL(EXTRACT(EPOCH FROM (expira_em - now())))::integer)
                """,
                (rs, row) -> new Bucket(rs.getInt(1), rs.getInt(2)),
                fingerprint(tipo, identificador),
                tipo,
                windowSeconds,
                windowSeconds);
    }

    private String fingerprint(String tipo, String identificador) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(fingerprintKey, "HmacSHA256"));
            return HexFormat.of().formatHex(mac.doFinal(par(tipo, identificador).getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new IllegalStateException("Falha ao calcular identificador de rate limit", e);
        }
    }

    private static byte[] deriveFingerprintKey(String dataKey) {
        try {
            byte[] master = Base64.getDecoder().decode(dataKey == null ? "" : dataKey);
            if (master.length != 32) {
                throw new IllegalStateException("DATA_KEY deve conter 32 bytes em Base64");
            }
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(master, "HmacSHA256"));
            return mac.doFinal("connectylon:auth-rate-limit:fingerprint:v1".getBytes(StandardCharsets.UTF_8));
        } catch (IllegalStateException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalStateException("Não foi possível inicializar rate limit", e);
        }
    }

    private static int positive(int value, String name) {
        if (value < 1 || value > 1_000_000) {
            throw new IllegalArgumentException("Configuração inválida: " + name);
        }
        return value;
    }

    private static String par(String... valores) {
        StringBuilder identificador = new StringBuilder();
        for (String valor : valores) {
            identificador.append(valor.length()).append(':').append(valor);
        }
        return identificador.toString();
    }

    public record FailureCount(int par, int principal, int retryAfterSeconds) {
    }

    private record Bucket(int tentativas, int retryAfterSeconds) {
    }
}
