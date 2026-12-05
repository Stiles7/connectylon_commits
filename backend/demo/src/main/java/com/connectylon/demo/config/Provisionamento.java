
package com.connectylon.demo.config;

import java.nio.charset.StandardCharsets;

import org.springframework.boot.CommandLineRunner;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Component;

import com.connectylon.demo.dto.LoginRequest;

import jakarta.validation.Validator;

@Component
public class Provisionamento implements CommandLineRunner {

    private final JdbcTemplate db;
    private final BCryptPasswordEncoder encoder;
    private final Environment environment;
    private final Validator validator;

    public Provisionamento(JdbcTemplate db,
                            BCryptPasswordEncoder encoder,
                            Environment environment,
                            Validator validator) {
        this.db = db;
        this.encoder = encoder;
        this.environment = environment;
        this.validator = validator;
    }

    @Override
    public void run(String... args) {

        System.out.println("[BOOTSTRAP] Iniciando provisionamento...");

        String c = environment.getProperty("BOOTSTRAP_CNPJ");
        String e = environment.getProperty("BOOTSTRAP_EMAIL");
        String p = environment.getProperty("BOOTSTRAP_PASSWORD");

        if (c == null && e == null && p == null) {
            System.out.println("[BOOTSTRAP] Nenhuma variável configurada.");
            return;
        }

        LoginRequest credenciais = new LoginRequest(c, e, p).normalizado();
        if (!validator.validate(credenciais).isEmpty()
                || p.length() < 12
                || p.getBytes(StandardCharsets.UTF_8).length > 72) {

            throw new IllegalStateException(
                "Configuração bootstrap inválida"
            );
        }

        // Busca a empresa no banco de dados
        var ids = db.queryForList(
            "SELECT id FROM empresas WHERE cnpj=? AND ativo",
            Long.class,
            credenciais.empresa()
        );

        if (ids.size() != 1) {
            throw new IllegalStateException(
                "Empresa bootstrap não encontrada"
            );
        }

        System.out.println("[BOOTSTRAP] Empresa encontrada.");

        // Cadastra o gerente com senha criptograficamente hasheada
        int resultado = db.update(
            """
            INSERT INTO usuarios
                (empresa_id, nome, email, senha_hash, perfil)
            VALUES (?, ?, ?, ?, 'GERENCIA')
            ON CONFLICT (empresa_id, email) DO NOTHING
            """,
            ids.get(0),
            "Gerência",
            credenciais.email(),
            encoder.encode(credenciais.senha())
        );

        if (resultado > 0) {
            System.out.println("[BOOTSTRAP] Gerente cadastrado com sucesso!");
        } else {
            System.out.println("[BOOTSTRAP] Usuário já cadastrado.");
        }
    }
}
