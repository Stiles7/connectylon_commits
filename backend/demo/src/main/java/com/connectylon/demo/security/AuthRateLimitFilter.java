package com.connectylon.demo.security;

import java.io.IOException;

import org.springframework.http.HttpMethod;
import org.springframework.web.filter.OncePerRequestFilter;

import com.connectylon.demo.service.AuthAuditService;
import com.connectylon.demo.service.AuthRateLimitExceededException;
import com.connectylon.demo.service.AuthRateLimitService;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

public class AuthRateLimitFilter extends OncePerRequestFilter {

    private final AuthRateLimitService rateLimit;
    private final AuthAuditService audit;
    private final ClientAddressResolver addressResolver;

    public AuthRateLimitFilter(
            AuthRateLimitService rateLimit,
            AuthAuditService audit,
            ClientAddressResolver addressResolver) {
        this.rateLimit = rateLimit;
        this.audit = audit;
        this.addressResolver = addressResolver;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String caminho = request.getRequestURI();
        String contextPath = request.getContextPath();
        if (contextPath != null && !contextPath.isEmpty() && caminho.startsWith(contextPath)) {
            caminho = caminho.substring(contextPath.length());
        }
        return !HttpMethod.POST.matches(request.getMethod())
                || !"/api/v1/auth/login".equals(caminho);
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain) throws ServletException, IOException {
        try {
            rateLimit.admitirEndereco(addressResolver.resolver(request));
        } catch (AuthRateLimitExceededException e) {
            if (e.primeiroBloqueio()) {
                audit.registrarIndependente("RATE_LIMIT_IP", null, null);
            }
            response.setStatus(429);
            response.setHeader("Retry-After", Integer.toString(e.retryAfterSeconds()));
            response.setHeader("Cache-Control", "no-store");
            response.setContentType("application/json");
            response.getWriter().write("{\"codigo\":429,\"mensagem\":\"Muitas tentativas. Tente novamente mais tarde.\"}");
            return;
        }
        filterChain.doFilter(request, response);
    }
}
