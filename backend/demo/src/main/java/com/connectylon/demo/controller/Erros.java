package com.connectylon.demo.controller;

import java.util.Map;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.server.ResponseStatusException;

import com.connectylon.demo.service.AuthRateLimitExceededException;

@RestControllerAdvice
public class Erros {

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<?> status(ResponseStatusException e) {
        return ResponseEntity.status(e.getStatusCode()).body(Map.of("codigo", e.getStatusCode().value(), "mensagem", e.getReason() == null ? "Requisição recusada" : e.getReason()));
    }

    @ExceptionHandler(AuthRateLimitExceededException.class)
    ResponseEntity<?> limite(AuthRateLimitExceededException e) {
        return ResponseEntity.status(429)
                .header("Retry-After", Integer.toString(e.retryAfterSeconds()))
                .header("Cache-Control", "no-store")
                .body(Map.of("codigo", 429, "mensagem", "Muitas tentativas. Tente novamente mais tarde."));
    }

    @ExceptionHandler(org.springframework.dao.DataIntegrityViolationException.class)
    ResponseEntity<?> conflito() {
        return ResponseEntity.status(409).body(Map.of("codigo", 409, "mensagem", "Registro duplicado ou restrição de integridade"));
    }

    @ExceptionHandler({IllegalArgumentException.class, ArithmeticException.class})
    ResponseEntity<?> invalido() {
        return ResponseEntity.badRequest().body(Map.of("codigo", 400, "mensagem", "Dados inválidos"));
    }
}
