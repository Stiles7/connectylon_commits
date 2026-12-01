package com.connectylon.demo.integration;

import static org.junit.jupiter.api.Assertions.assertEquals;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

@SpringBootTest
@ActiveProfiles("test")
class AmbienteIntegracaoTest {

    @Autowired
    private JdbcTemplate db;

    @Test
    void deveConectarAoBancoDeTestes() {

        String banco = db.queryForObject(
            "SELECT current_database()",
            String.class
        );

        assertEquals("connectylon_test", banco);
    }

    @Test
    void devePossuirTabelaDeClientes() {

        Boolean existe = db.queryForObject(
            """
            SELECT EXISTS (
                SELECT 1
                FROM information_schema.tables
                WHERE table_schema = 'public'
                AND table_name = 'clientes'
            )
            """,
            Boolean.class
        );

        assertEquals(Boolean.TRUE, existe);
    }

    @Test
    void devePossuirTabelaDeImportacoes() {

        Boolean existe = db.queryForObject(
            """
            SELECT EXISTS (
                SELECT 1
                FROM information_schema.tables
                WHERE table_schema = 'public'
                AND table_name = 'importacoes'
            )
            """,
            Boolean.class
        );

        assertEquals(Boolean.TRUE, existe);
    }
}