package com.connectylon.demo.integration;

import java.sql.SQLException;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.testcontainers.postgresql.PostgreSQLContainer;

import com.connectylon.demo.integration.support.PostgreSqlTestContainerConfiguration;

@SpringBootTest
@ActiveProfiles("test")
@Import(PostgreSqlTestContainerConfiguration.class)
class AmbienteIT {

    @Autowired
    private JdbcTemplate db;

    @Autowired
    private PostgreSQLContainer postgreSqlContainer;

    @Test
    void deveConectarAoPostgreSqlTemporario() throws SQLException {
        assertTrue(postgreSqlContainer.isRunning());
        String banco = db.queryForObject(
            "SELECT current_database()",
            String.class
        );

        assertEquals("connectylon_it", banco);
        try (var connection = db.getDataSource().getConnection()) {
            assertEquals(postgreSqlContainer.getJdbcUrl(), connection.getMetaData().getURL());
        }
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

    @Test
    void deveAplicarAsMigrationsV1AV6() {
        List<String> versoes = db.queryForList(
            "SELECT version FROM flyway_schema_history WHERE success ORDER BY installed_rank",
            String.class
        );

        assertEquals(List.of("1", "2", "3", "4", "5", "6"), versoes);
    }
}