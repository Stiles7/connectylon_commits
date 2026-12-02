package com.connectylon.demo.integration.support;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

@TestConfiguration(proxyBeanMethods = false)
public class PostgreSqlTestContainerConfiguration {

    static final String IMAGE = "postgres:17.12-alpine3.24";

    @Bean
    @ServiceConnection
    PostgreSQLContainer postgreSqlContainer() {
        return new PostgreSQLContainer(DockerImageName.parse(IMAGE))
                .withDatabaseName("connectylon_it")
                .withUsername("connectylon_it")
                .withPassword("connectylon_it_only");
    }
}
