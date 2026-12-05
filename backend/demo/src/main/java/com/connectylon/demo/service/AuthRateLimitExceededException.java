package com.connectylon.demo.service;

public class AuthRateLimitExceededException extends RuntimeException {

    private final int retryAfterSeconds;
    private final boolean primeiroBloqueio;

    public AuthRateLimitExceededException(int retryAfterSeconds, boolean primeiroBloqueio) {
        super("Limite de tentativas excedido");
        this.retryAfterSeconds = Math.max(1, retryAfterSeconds);
        this.primeiroBloqueio = primeiroBloqueio;
    }

    public int retryAfterSeconds() {
        return retryAfterSeconds;
    }

    public boolean primeiroBloqueio() {
        return primeiroBloqueio;
    }
}
