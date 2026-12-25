package com.allegaeon.catworld.practice;

import com.allegaeon.catworld.model.UserRole;
import com.zaxxer.hikari.HikariDataSource;
import org.flywaydb.core.Flyway;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import javax.sql.DataSource;
import java.net.URI;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.Semaphore;
import java.util.regex.Pattern;
import java.util.stream.IntStream;

@Component
class PracticeDatabases {
    static final List<String> NAMES = IntStream.rangeClosed(1, 10)
            .mapToObj(index -> String.format(Locale.ROOT, "catworld_practice_%02d", index))
            .toList();
    private static final Pattern MYSQL_URL = Pattern.compile("(jdbc:mysql://[^/?#]+)/([A-Za-z0-9_]+)(\\?[^#]*)?");

    // MySQL DDL competes for shared resources across schemas. Bound migration work, not active runs.
    private final Semaphore provisioning = new Semaphore(2, true);

    private final String server;
    private final String options;
    private final String username;
    private final String password;
    private final String businessZone;

    PracticeDatabases(@Value("${spring.datasource.url:}") String ordinaryUrl,
                      @Value("${spring.datasource.username:}") String ordinaryUser,
                      @Value("${catworld.practice.db-user}") String username,
                      @Value("${catworld.practice.db-password}") String password,
                      @Value("${spring.flyway.placeholders.catworld_business_zone}") String businessZone) {
        this.username = username;
        this.password = password;
        this.businessZone = businessZone;

        if (!StringUtils.hasText(username) || !StringUtils.hasText(password)) {
            server = null;
            options = "";
            return;
        }
        if (username.equals(ordinaryUser)) {
            throw new IllegalStateException("Practice requires its own MySQL account");
        }
        var matcher = MYSQL_URL.matcher(ordinaryUrl);
        if (!matcher.matches() || NAMES.contains(matcher.group(2).toLowerCase(Locale.ROOT))) {
            throw new IllegalStateException("Practice requires an ordinary MySQL database outside the reserved practice names");
        }
        server = matcher.group(1) + "/";
        var uri = URI.create(server.substring("jdbc:".length()));
        if (uri.getHost() == null || uri.getRawUserInfo() != null) {
            throw new IllegalStateException("Practice requires a single MySQL server in the datasource URL");
        }
        options = matcher.group(3) == null ? "" : matcher.group(3);
    }

    boolean enabled() {
        return server != null;
    }

    HikariDataSource create(String name) throws SQLException {
        try {
            provisioning.acquire();
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new SQLException("Interrupted while waiting to provision a practice database", interrupted);
        }
        try {
            return provision(name);
        } finally {
            provisioning.release();
        }
    }

    private HikariDataSource provision(String name) throws SQLException {
        drop(name);
        execute("CREATE DATABASE " + identifier(name) + " CHARACTER SET utf8mb4");
        var dataSource = new HikariDataSource();
        try {
            dataSource.setPoolName(name);
            dataSource.setJdbcUrl(server + name + options);
            dataSource.setUsername(username);
            dataSource.setPassword(password);
            dataSource.setMinimumIdle(0);
            dataSource.setMaximumPoolSize(4);
            Flyway.configure().dataSource(dataSource).defaultSchema(name)
                    .locations("classpath:db/migration")
                    .placeholders(Map.of("catworld_business_zone", businessZone))
                    .load().migrate();
            seedActors(dataSource);
            return dataSource;
        } catch (SQLException | RuntimeException failure) {
            dataSource.close();
            throw failure;
        }
    }

    void drop(String name) throws SQLException {
        execute("DROP DATABASE IF EXISTS " + identifier(name));
    }

    private String identifier(String name) {
        if (!NAMES.contains(name)) throw new IllegalArgumentException("Invalid practice database name");
        return "`" + name + "`";
    }

    private void execute(String sql) throws SQLException {
        try (var connection = DriverManager.getConnection(server + options, username, password);
             var statement = connection.createStatement()) {
            statement.executeUpdate(sql);
        }
    }

    private void seedActors(DataSource dataSource) throws SQLException {
        try (var connection = dataSource.getConnection();
             var statement = connection.prepareStatement("""
                     INSERT INTO user_accounts (id, username, password_hash, role, enabled, created_at, updated_at)
                     VALUES (UUID_TO_BIN(UUID()), ?, 'disabled', ?, FALSE, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6))
                     """)) {
            for (var role : UserRole.values()) {
                statement.setString(1, PracticeContext.usernameFor(role));
                statement.setString(2, role.name());
                statement.addBatch();
            }
            statement.executeBatch();
        }
    }
}
