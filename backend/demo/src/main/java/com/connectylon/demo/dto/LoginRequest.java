package com.connectylon.demo.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record LoginRequest(
        @NotBlank @Pattern(regexp = "\\d{14}") @Size(max = 14) String empresa,
        @NotBlank @Email @Size(max = 254) String email,
        @NotBlank @Size(max = 72) String senha) {

    public LoginRequest normalizado() {
        return new LoginRequest(
                empresa == null ? null : empresa.trim(),
                email == null ? null : email.trim().toLowerCase(java.util.Locale.ROOT),
                senha);
    }
}
