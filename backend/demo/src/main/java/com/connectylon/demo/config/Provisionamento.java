
package com.connectylon.demo.config;

import java.nio.charset.StandardCharsets;
import java.util.Locale;

import org.springframework.boot.CommandLineRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Component;

@Component
public class Provisionamento implements CommandLineRunner {

    private final JdbcTemplate db;
    private final BCryptPasswordEncoder encoder;

    public Provisionamento(JdbcTemplate db,
                            BCryptPasswordEncoder encoder) {
        this.db = db;
        this.encoder = encoder;
    }

    @Override
    public void run(String... args) {

        System.out.println("[BOOTSTRAP] Iniciando provisionamento...");

        String c = System.getenv("BOOTSTRAP_CNPJ");
        String e = System.getenv("BOOTSTRAP_EMAIL");
        String p = System.getenv("BOOTSTRAP_PASSWORD");

        // Verifica se as variáveis foram configuradas
        System.out.println("[BOOTSTRAP] CNPJ configurado: " + (c != null));
        System.out.println("[BOOTSTRAP] Email configurado: " + (e != null));
        System.out.println("[BOOTSTRAP] Senha configurada: " + (p != null));

        if (c == null && e == null && p == null) {
            System.out.println("[BOOTSTRAP] Nenhuma variável configurada.");
            return;
        }

        // Valida as informações recebidas
        if (c == null || !c.matches("\\d{14}")
                || e == null || e.isBlank()
                || p == null || p.length() < 12
                || p.getBytes(StandardCharsets.UTF_8).length > 72) {

            throw new IllegalStateException(
                "Configuração bootstrap inválida"
            );
        }

        // Busca a empresa no banco de dados
        var ids = db.queryForList(
            "SELECT id FROM empresas WHERE cnpj=? AND ativo",
            Long.class,
            c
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
            e.toLowerCase(Locale.ROOT),
            encoder.encode(p)
        );

        if (resultado > 0) {
            System.out.println("[BOOTSTRAP] Gerente cadastrado com sucesso!");
        } else {
            System.out.println("[BOOTSTRAP] Usuário já cadastrado.");
        }
    }
}
