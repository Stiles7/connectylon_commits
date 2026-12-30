package com.connectylon.demo.security;

import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.filter.OncePerRequestFilter;

import com.connectylon.demo.service.AuthAuditService;
import com.connectylon.demo.service.AuthRateLimitService;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

@Configuration
public class Seguranca {

    public record Sessao(long id, long empresa, String perfil) {
    }

    public static String hash(String s) {
        try {
            return HexFormat.of().formatHex(
                    MessageDigest.getInstance("SHA-256").digest(s.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    public static String token() {
        byte[] b = new byte[32];
        new SecureRandom().nextBytes(b);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(b);
    }

    @Bean
    BCryptPasswordEncoder encoder() {
        return new BCryptPasswordEncoder(12);
    }

    @Bean
    SecurityFilterChain chain(
            HttpSecurity h,
            JdbcTemplate db,
            AuthRateLimitService rateLimit,
            AuthAuditService audit,
            ClientAddressResolver addressResolver) throws Exception {
        h.csrf(c -> c.disable()).cors(c -> c.configurationSource(r -> {
            CorsConfiguration x = new CorsConfiguration();
            x.setAllowedOrigins(Arrays.asList(System.getenv()
                    .getOrDefault("CORS_ORIGINS", "http://localhost:5500,http://127.0.0.1:5500").split(",")));
            x.setAllowedMethods(List.of("GET", "POST", "PATCH", "DELETE", "OPTIONS"));
            x.setAllowedHeaders(List.of("Authorization", "Content-Type"));
            return x;
        })).sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS)).exceptionHandling(e -> e
                .authenticationEntryPoint((r, p, z) -> {
                    p.setStatus(401);
                    p.setContentType("application/json");
                    p.getWriter().write(
                            "{\"erro\":\"Nao autenticado\"}");
                })
                .accessDeniedHandler((r, p, z) -> {
                    p.setStatus(403);
                    p.setContentType("application/json");
                    p.getWriter().write(
                            "{\"erro\":\"Acesso negado\"}");
                })).authorizeHttpRequests(
                        a -> a.requestMatchers("/api/health", "/api/v1/auth/login", "/api/v1/auth/refresh").permitAll()
                                .requestMatchers(org.springframework.http.HttpMethod.GET, "/api/v1/clientes",
                                        "/api/v1/clientes/*", "/api/v1/sync/**")
                                .authenticated().requestMatchers("/api/v1/auth/logout", "/api/v1/sync/confirmar", "/api/v1/sync/consultas-offline")
                                .authenticated().anyRequest().hasRole("GERENCIA"));
        h.addFilterBefore(new AuthRateLimitFilter(rateLimit, audit, addressResolver),
                UsernamePasswordAuthenticationFilter.class);
        h.addFilterBefore(new OncePerRequestFilter() {
            protected void doFilterInternal(HttpServletRequest r, HttpServletResponse p, FilterChain f)
                    throws java.io.IOException, ServletException {
                p.setHeader("Cache-Control", "no-store");
                String a = r.getHeader("Authorization");
                if (a != null && a.startsWith("Bearer ")) {
                    var rows = db.query(
                            "SELECT u.id,u.empresa_id,u.perfil FROM sessoes s JOIN usuarios u ON u.id=s.usuario_id JOIN empresas e ON e.id=u.empresa_id WHERE s.token_hash=? AND s.expira_em>now() AND u.ativo AND e.ativo",
                            (rs, i) -> new Sessao(rs.getLong(1), rs.getLong(2), rs.getString(3)), hash(a.substring(7)));
                    if (!rows.isEmpty()) {
                        var s = rows.get(0);
                        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(s,
                                null, List.of(new SimpleGrantedAuthority("ROLE_" + s.perfil()))));
                    }
                }
                f.doFilter(r, p);
            }
        }, UsernamePasswordAuthenticationFilter.class);
        return h.build();
    }

    public static Sessao atual() {
        return (Sessao) SecurityContextHolder.getContext().getAuthentication().getPrincipal();
    }
}
