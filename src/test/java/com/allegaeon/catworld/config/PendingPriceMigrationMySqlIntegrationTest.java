package com.allegaeon.catworld.config;

import com.allegaeon.catworld.CatworldApplication;
import com.allegaeon.catworld.security.StaffSessions;
import com.jayway.jsonpath.JsonPath;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.FlywayException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import javax.imageio.ImageIO;
import javax.sql.DataSource;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.CookieManager;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.ByteBuffer;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.ResultSetMetaData;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Predicate;

import static org.junit.jupiter.api.Assertions.*;

@EnabledIfEnvironmentVariable(named = "CATWORLD_MIGRATION_MYSQL_URL", matches = ".+")
class PendingPriceMigrationMySqlIntegrationTest {
    private static final String V13_ACCOUNT_PASSWORD = "fictional-pre-upgrade-password";
    private static final Map<String, Set<String>> LITTER_PRICING_COLUMNS = Map.of(
            "stays", Set.of("retained_litter_rate_per_kg"),
            "stay_cat", Set.of("litter_choice"),
            "stay_pricing_decisions", Set.of("litter_rate_per_kg", "litter_daily_half_kilos", "litter_choices"),
            "stay_agreed_amount_corrections", Set.of("litter_rate_per_kg", "litter_choices"));
    private static final Map<String, Set<String>> CONTACT_EDIT_VERSION_COLUMNS = Map.of(
            "owners", Set.of("edit_version"), "vets", Set.of("edit_version"));

    @TempDir Path temporary;
    private JdbcTemplate administrator;
    private JdbcTemplate jdbc;
    private DataSource dataSource;
    private String schema;

    @BeforeEach
    void createIsolatedSchema() {
        String url = System.getenv("CATWORLD_MIGRATION_MYSQL_URL");
        String username = System.getenv("CATWORLD_MIGRATION_MYSQL_USERNAME");
        String password = System.getenv("CATWORLD_MIGRATION_MYSQL_PASSWORD");
        administrator = new JdbcTemplate(new DriverManagerDataSource(url, username, password));
        assertTrue(administrator.queryForObject("select version()", String.class).startsWith("8."));
        String isolatedSchema = "cw453_migration_" + UUID.randomUUID().toString().replace("-", "");
        administrator.execute("create database `" + isolatedSchema + "`");
        schema = isolatedSchema;
        int queryStart = url.indexOf('?');
        String address = queryStart < 0 ? url : url.substring(0, queryStart);
        String options = queryStart < 0 ? "" : url.substring(queryStart);
        String schemaUrl = address.substring(0, address.lastIndexOf('/') + 1) + schema + options;
        dataSource = new DriverManagerDataSource(schemaUrl, username, password);
        jdbc = new JdbcTemplate(dataSource);
    }

    @AfterEach
    void removeIsolatedSchema() {
        if (schema != null) {
            assertTrue(schema.matches("cw453_migration_[a-f0-9]{32}"));
            administrator.execute("drop database `" + schema + "`");
        }
    }

    @ParameterizedTest
    @CsvSource({
            "13, false, false",
            "14, true, false",
            "16, false, true",
            "16, false, false",
            "16, true, false",
            "17, false, true"
    })
    void upgradesPopulatedHistoricalSchemasWithoutChangingTheirData(
            String startingVersion, boolean hasPendingPriceMigration, boolean hasGalleryMigration) throws Exception {
        boolean publishedV12 = "13".equals(startingVersion);
        boolean originalIntake = "17".equals(startingVersion);
        List<String> omittedVersions = new ArrayList<>();
        if (!hasPendingPriceMigration) omittedVersions.add("14");
        if (!hasGalleryMigration) omittedVersions.add("15");
        if (originalIntake) omittedVersions.add("16");
        Path initial = migrationFiles("initial", omittedVersions.toArray(String[]::new));
        Flyway.configure().dataSource(dataSource).locations(location(initial)).target(startingVersion).load().migrate();
        populate("16".equals(startingVersion), hasPendingPriceMigration);
        LegacyPortrait portrait = publishedV12 ? populateV13PortraitAndLogin() : null;
        Map<String, List<String>> before = dataSnapshot();
        List<Map<String, Object>> historyBefore = history();
        Map<String, List<String>> deceasedBefore = deceasedSnapshot();
        Flyway candidate = Flyway.configure().dataSource(dataSource).load();

        if (publishedV12 || "16".equals(startingVersion) || originalIntake) {
            try (var application = new SpringApplicationBuilder(CatworldApplication.class).run(
                    "--server.address=127.0.0.1", "--server.port=0",
                    "--server.servlet.session.cookie.secure=false",
                    "--spring.datasource.url=" + ((DriverManagerDataSource) dataSource).getUrl(),
                    "--spring.datasource.username=" + System.getenv("CATWORLD_MIGRATION_MYSQL_USERNAME"),
                    "--spring.datasource.password=" + System.getenv("CATWORLD_MIGRATION_MYSQL_PASSWORD"),
                    "--spring.datasource.driver-class-name=com.mysql.cj.jdbc.Driver",
                    "--spring.jpa.hibernate.ddl-auto=validate", "--spring.flyway.enabled=true",
                    "--catworld.security.username=fictional-admin",
                    "--catworld.security.password=fictional-password",
                    "--catworld.security.cors-allowed-origins=http://localhost:4200")) {
                assertTrue(application.isActive());
                assertNotNull(application.getBean(HistoricalMigrationConfig.class));
                if (portrait != null) {
                    int port = application.getEnvironment().getRequiredProperty("local.server.port", Integer.class);
                    assertV13AccountCanReadPortrait(port, portrait);
                }
            }
        } else {
            HistoricalMigrationConfig.migrate(candidate);
        }

        // Check the initialization of added columns separately from the preserved historical data.
        assertEquals(before, dataSnapshotAcrossV39(LITTER_PRICING_COLUMNS,
                "food_brand_id", "food_detail", "birth_year", "care_instructions",
                "breed_option_id", "coat_option_id", "color_option_id",
                "last_internal_dewormer_option_id", "last_external_dewormer_option_id", "food_variety_id",
                "litter_preference", "litter_detail", "litter_detail_option_id"));
        assertHistoricalContactEditVersions();
        assertEquals(0, jdbc.queryForObject("""
                select count(*) from cats where food_brand_id is not null or food_detail is not null
                """, Integer.class), "V23 must leave food brand references and diet details unset for historical cats");
        assertNewProfileFieldsUnset();
        assertHistoricalLitterDefaults();
        assertTrue(history().containsAll(historyBefore));
        assertEquals(1, jdbc.queryForObject(
                "select count(*) from flyway_schema_history where version = '14' and success = 1", Integer.class));
        assertEquals(1, jdbc.queryForObject(
                "select count(*) from flyway_schema_history where version = '15' and success = 1", Integer.class));
        assertEquals(1, jdbc.queryForObject(
                "select count(*) from flyway_schema_history where version = '16' and success = 1", Integer.class));
        assertEquals(1, jdbc.queryForObject(
                "select count(*) from flyway_schema_history where version = '17' and success = 1", Integer.class));
        assertEquals("YES", jdbc.queryForObject("""
                select is_nullable from information_schema.columns
                where table_schema = database() and table_name = 'stay_agreed_amount_corrections'
                  and column_name = 'new_agreed_amount'
                """, String.class));
        if ("16".equals(startingVersion)) {
            assertEquals(deceasedBefore, deceasedSnapshot());
            assertEquals(!hasGalleryMigration, installedRank("15") > installedRank("16"));
            if (!hasPendingPriceMigration) {
                assertTrue(installedRank("14") > installedRank("16"));
            }
        } else {
            assertEquals(0, jdbc.queryForObject("select count(*) from cats where deceased = true", Integer.class));
        }
        if (!hasGalleryMigration) {
            assertTrue(installedRank("14") < installedRank("15"));
        }
        assertTrue(installedRank("15") < installedRank("17"));
        if (originalIntake) {
            assertTrue(installedRank("14") > installedRank("17"));
            assertTrue(installedRank("16") > installedRank("14"));
        }
        assertEquals(hasPendingPriceMigration ? 1 : 0,
                jdbc.queryForObject("select count(*) from stays where price_pending = true", Integer.class));
        jdbc.update("""
                insert into cat_informational_photos (id, cat_id, created_at, content)
                values (?, ?, '2026-11-10 12:30:00', X'FFD8FFD9')
                """, id(51), id(4));

        jdbc.update("update stays set agreed_amount = null, price_pending = true where id = ?", id(7));
        jdbc.update("""
                insert into stay_agreed_amount_corrections
                    (id, stay_id, previous_agreed_amount, new_agreed_amount, decided_by_id, decided_at, reason)
                values (?, ?, 400, null, ?, '2026-11-10 12:30:00', 'Price to be confirmed')
                """, id(50), id(7), id(1));
        assertEquals(3, jdbc.queryForObject("select count(*) from stay_payments where stay_id = ?",
                Integer.class, id(7)));
        assertNull(jdbc.queryForObject("select agreed_amount from stays where id = ?", String.class, id(7)));
        assertEquals("0", jdbc.queryForObject("select agreed_amount from stays where id = ?",
                String.class, id(8)));

        jdbc.update("update owners set edit_version = 1");
        jdbc.update("update vets set edit_version = 2");
        List<Map<String, Object>> migratedHistory = history();
        Map<String, List<String>> migratedData = dataSnapshot();
        HistoricalMigrationConfig.migrate(Flyway.configure().dataSource(dataSource).load());
        assertEquals(migratedHistory, history());
        assertEquals(migratedData, dataSnapshot());
        assertEquals("FFD8FFD9", jdbc.queryForObject(
                "select hex(content) from cat_informational_photos where id = ?", String.class, id(51)));
        candidate.validate();
    }

    private LegacyPortrait populateV13PortraitAndLogin() throws IOException, NoSuchAlgorithmException {
        var image = new BufferedImage(32, 24, BufferedImage.TYPE_INT_RGB);
        image.setRGB(1, 1, 0xE69648);
        var jpeg = new ByteArrayOutputStream();
        assertTrue(ImageIO.write(image, "jpeg", jpeg));
        byte[] bytes = jpeg.toByteArray();
        String sha256 = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        jdbc.update("""
                insert into cat_photos (cat_id, content, width, height, byte_size, sha256)
                values (?, ?, ?, ?, ?, ?)
                """, id(4), bytes, image.getWidth(), image.getHeight(), bytes.length, sha256);

        String passwordHash = "{bcrypt}" + new BCryptPasswordEncoder().encode(V13_ACCOUNT_PASSWORD);
        jdbc.update("update user_accounts set password_hash = ? where id = ?", passwordHash, id(1));
        return new LegacyPortrait(bytes, sha256);
    }

    private static void assertV13AccountCanReadPortrait(int port, LegacyPortrait portrait) throws Exception {
        URI origin = URI.create("http://127.0.0.1:" + port);
        URI session = origin.resolve(StaffSessions.PATH);
        try (var client = HttpClient.newBuilder().cookieHandler(new CookieManager()).build()) {
            var anonymous = client.send(HttpRequest.newBuilder(session).GET().build(),
                    HttpResponse.BodyHandlers.ofString());
            assertEquals(200, anonymous.statusCode(), anonymous.body());
            String csrf = JsonPath.read(anonymous.body(), "$.csrfToken");
            var signIn = client.send(HttpRequest.newBuilder(session)
                    .header("Content-Type", "application/json")
                    .header(StaffSessions.CSRF_HEADER, csrf)
                    .POST(HttpRequest.BodyPublishers.ofString("""
                            {"username":"fictional-admin","password":"%s","rememberMe":false}
                            """.formatted(V13_ACCOUNT_PASSWORD)))
                    .build(), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, signIn.statusCode(), signIn.body());
            String accountId = JsonPath.read(signIn.body(), "$.user.accountId");
            assertEquals(new UUID(0, 1).toString(), accountId);
            assertEquals("ADMIN", JsonPath.read(signIn.body(), "$.user.role"));

            var photo = client.send(HttpRequest.newBuilder(origin.resolve("/api/cats/" + new UUID(0, 4) + "/photo"))
                    .header(StaffSessions.ACCOUNT_HEADER, accountId)
                    .GET().build(), HttpResponse.BodyHandlers.ofByteArray());
            assertEquals(200, photo.statusCode());
            assertEquals("image/jpeg", photo.headers().firstValue("Content-Type").orElseThrow());
            assertArrayEquals(portrait.bytes(), photo.body());
            assertEquals("\"" + portrait.sha256() + "\"", photo.headers().firstValue("ETag").orElseThrow());
            // The profile client centers portraits when no framing header is present.
            assertTrue(photo.headers().firstValue("X-Cat-Photo-Frame").isEmpty());
        }
    }

    private record LegacyPortrait(byte[] bytes, String sha256) {}

    @Test
    void upgradesAnAgreedAndPaidMultiCatStayThroughV28() {
        Flyway.configure().dataSource(dataSource).target("26.1").load().migrate();
        populate(false, false);
        jdbc.update("update cats set litter_brand = 'Usa las de CatWorld' where id = ?", id(4));
        var before = dataSnapshot();
        var historyBefore = history();

        Flyway candidate = Flyway.configure().dataSource(dataSource).target("27").load();
        HistoricalMigrationConfig.migrate(candidate);

        assertEquals(before, dataSnapshot(LITTER_PRICING_COLUMNS,
                "litter_preference", "litter_detail", "litter_detail_option_id"));
        assertTrue(history().containsAll(historyBefore));
        assertEquals(1, jdbc.queryForObject(
                "select count(*) from flyway_schema_history where version = '27' and success = 1", Integer.class));
        assertHistoricalLitterDefaults();
        assertEquals(List.of("OWN", "OWN"), jdbc.queryForList(
                "select litter_choice from stay_cat where stay_id = ?", String.class, id(7)));
        candidate.validate();

        jdbc.update("update stays set price_pending = true where id = ?", id(9));
        jdbc.update("insert into stay_cat (stay_id, cat_id, litter_choice) values (?, ?, 'OWN'), (?, ?, 'HALF')",
                id(9), id(4), id(9), id(5));
        jdbc.update("update stays set agreed_amount = null, price_pending = true where id = ?", id(8));
        jdbc.update("""
                insert into stay_agreed_amount_corrections
                    (id, stay_id, previous_agreed_amount, new_agreed_amount, decided_by_id, decided_at, reason)
                values (?, ?, 0, null, ?, '2026-11-10 13:00:00', 'Reopened')
                """, id(32), id(8), id(1));
        jdbc.update("update stay_cat set litter_choice = 'ONE' where stay_id = ? and cat_id = ?", id(7), id(5));
        jdbc.update("update stays set retained_litter_rate_per_kg = 4000 where id = ?", id(7));
        var beforeV28 = dataSnapshot(LITTER_PRICING_COLUMNS);

        HistoricalMigrationConfig.migrate(Flyway.configure().dataSource(dataSource).load());

        assertEquals(beforeV28, dataSnapshotAcrossV39(LITTER_PRICING_COLUMNS));
        assertHistoricalContactEditVersions();
        assertNull(jdbc.queryForObject("select litter_choice from stay_cat where stay_id = ? and cat_id = ?",
                String.class, id(9), id(4)));
        assertEquals("HALF", jdbc.queryForObject("select litter_choice from stay_cat where stay_id = ? and cat_id = ?",
                String.class, id(9), id(5)));
        assertNull(jdbc.queryForObject("select retained_litter_rate_per_kg from stays where id = ?", String.class, id(9)));
        assertEquals("OWN", jdbc.queryForObject("select litter_choice from stay_cat where stay_id = ?", String.class, id(8)));
        assertEquals(List.of("OWN", "ONE"), jdbc.queryForList(
                "select litter_choice from stay_cat where stay_id = ? order by cat_id", String.class, id(7)));
        assertEquals("4000", jdbc.queryForObject(
                "select retained_litter_rate_per_kg from stays where id = ?", String.class, id(7)));
        assertEquals("400", jdbc.queryForObject(
                "select agreed_amount from stays where id = ? and not price_pending", String.class, id(7)));
        assertEquals("125", jdbc.queryForObject(
                "select sum(amount) from stay_payments where stay_id = ? and not annulled", String.class, id(7)));
    }

    @Test
    void preservesExactBirthDatesAndEnforcesPrecisionWhenUpgradingV23() {
        Flyway.configure().dataSource(dataSource).target("23").load().migrate();
        populate(false, false);
        Flyway.configure().dataSource(dataSource).target("24").load().migrate();

        assertEquals("2020-01-01", jdbc.queryForObject("select birth_date from cats where id = ?", String.class, id(4)));
        assertNull(jdbc.queryForObject("select birth_year from cats where id = ?", Integer.class, id(4)));
        assertNull(jdbc.queryForObject("select care_instructions from cats where id = ?", String.class, id(4)));
        var missing = assertThrows(DataAccessException.class,
                () -> jdbc.update("update cats set birth_date = null where id = ?", id(4)));
        assertTrue(missing.getMessage().contains("chk_cats_birth_precision"));
        var both = assertThrows(DataAccessException.class,
                () -> jdbc.update("update cats set birth_year = 2020 where id = ?", id(4)));
        assertTrue(both.getMessage().contains("chk_cats_birth_precision"));
        jdbc.update("update cats set birth_date = null, birth_year = 2020 where id = ?", id(4));
        assertNull(jdbc.queryForObject("select birth_date from cats where id = ?", String.class, id(4)));
        assertEquals(2020, jdbc.queryForObject("select birth_year from cats where id = ?", Integer.class, id(4)));
    }

    @Test
    void preservesPopulatedHouseholdDataWhenUpgradingV23() {
        Flyway.configure().dataSource(dataSource).target("23").load().migrate();
        populate(false, false);
        jdbc.update("""
                insert into food_brands (id, name, normalized_key)
                values (?, 'Fictional approved brand', cast('fictional approved brand' as binary))
                """, id(60));
        jdbc.update("""
                update cats
                set food_brand_id = ?, food_brand = 'Fictional approved brand', food_detail = 'Fictional diet',
                    breed = 'Fictional breed', coat = 'Fictional coat', color = 'Fictional color',
                    last_internal_dewormer_name = 'Fictional internal treatment',
                    last_external_dewormer_name = 'Fictional external treatment'
                where id = ?
                """, id(60), id(4));
        populateHousehold();

        var dataBefore = dataSnapshot();
        var householdBefore = householdSnapshot();
        var historyBefore = history();
        Flyway candidate = Flyway.configure().dataSource(dataSource).target("26").load();
        HistoricalMigrationConfig.migrate(candidate);

        assertEquals(dataBefore, dataSnapshot("birth_year", "care_instructions", "breed_option_id",
                "coat_option_id", "color_option_id", "last_internal_dewormer_option_id",
                "last_external_dewormer_option_id"));
        assertNewProfileFieldsUnset();
        assertEquals(householdBefore, householdSnapshot("dismissed_at"));
        assertEquals(0, jdbc.queryForObject(
                "select count(*) from cat_intake_reviews where dismissed_at is not null", Integer.class));
        assertEquals(0, jdbc.queryForObject("select count(*) from cat_profile_options", Integer.class));
        assertEquals(historyBefore, history().subList(0, historyBefore.size()));
        assertEquals("26", candidate.info().current().getVersion().getVersion());
        candidate.validate();

        var catsBeforeVarieties = dataSnapshot();
        var reviewsBeforeVarieties = householdSnapshot();
        Flyway withVarieties = Flyway.configure().dataSource(dataSource).target("26.1").load();
        HistoricalMigrationConfig.migrate(withVarieties);
        assertEquals("26.1", withVarieties.info().current().getVersion().getVersion());
        assertEquals(catsBeforeVarieties, dataSnapshot("food_variety_id"));
        assertEquals(reviewsBeforeVarieties, householdSnapshot("proposed_option_ids", "proposed_food_detail_brand"));
        assertEquals(0, jdbc.queryForObject("select count(*) from food_varieties", Integer.class));
        assertNull(jdbc.queryForObject("select food_variety_id from cats where id = ?", byte[].class, id(4)));
        assertNull(jdbc.queryForObject("select proposed_option_ids from cat_intake_reviews where id = ?",
                String.class, id(62)));

        jdbc.update("""
                insert into food_brands (id, name, normalized_key)
                values (?, 'Another brand', cast('another brand' as binary))
                """, id(67));
        jdbc.update("""
                insert into food_varieties (id, brand_id, name, normalized_key)
                values (?, ?, 'Another variety', cast('another variety' as binary))
                """, id(68), id(67));
        assertThrows(DataAccessException.class,
                () -> jdbc.update("update cats set food_variety_id = ? where id = ?", id(68), id(4)));
        assertThrows(DataAccessException.class,
                () -> jdbc.update("update cats set food_brand_id = null, food_variety_id = ? where id = ?", id(68), id(4)));
        withVarieties.validate();

        jdbc.update("""
                insert into cat_profile_options (id, category, name, normalized_key)
                values (?, 'breed', '  COMUN  ', X'636F6D756E')
                """, id(69));
        jdbc.update("update cats set breed_option_id = ? where id = ?", id(69), id(4));
        var catsBeforeBreeds = dataSnapshot();
        var reviewsBeforeBreeds = householdSnapshot();
        Flyway withBreeds = Flyway.configure().dataSource(dataSource).target("26.2").load();
        HistoricalMigrationConfig.migrate(withBreeds);
        assertEquals("26.2", withBreeds.info().current().getVersion().getVersion());
        assertEquals(Set.of("  COMUN  ", "Siamés", "Persa"), new HashSet<>(jdbc.queryForList(
                "select name from cat_profile_options where category = 'breed'", String.class)));
        assertArrayEquals(HexFormat.of().parseHex("7369616dc3a973"), jdbc.queryForObject(
                "select normalized_key from cat_profile_options where id = ?", byte[].class,
                HexFormat.of().parseHex("d58827db0efe488f84b393e7ad1d9a8a")));
        assertEquals(catsBeforeBreeds, dataSnapshot());
        assertEquals(reviewsBeforeBreeds, householdSnapshot());
        assertArrayEquals(id(69), jdbc.queryForObject("select breed_option_id from cats where id = ?",
                byte[].class, id(4)));
        withBreeds.validate();
    }

    @Test
    void admitsOwnLitterOptionsWhenUpgradingTheExistingCatalog() {
        Flyway.configure().dataSource(dataSource).target("26.3").load().migrate();
        String insert = "insert into cat_profile_options (id, category, name, normalized_key) values (?, ?, ?, ?)";
        var existingCategories = List.of("breed", "coat", "color",
                "lastInternalDewormerName", "lastExternalDewormerName");
        for (int index = 0; index < existingCategories.size(); index++) {
            jdbc.update(insert, id(index + 1), existingCategories.get(index), "Fictional option", new byte[]{1});
        }
        var existingOptions = snapshotRows("cat_profile_options", Set.of());

        Flyway.configure().dataSource(dataSource).target("26.4").load().migrate();

        assertEquals(existingOptions, snapshotRows("cat_profile_options", Set.of()));
        assertEquals(1, jdbc.update(insert, id(10), "litterDetail", "Fictional litter", new byte[]{1}));
        for (String invalidCategory : List.of("litterdetail", "litterDetail ", "unsupported")) {
            var invalid = assertThrows(DataAccessException.class,
                    () -> jdbc.update(insert, id(11), invalidCategory, "Fictional invalid option", new byte[]{2}));
            assertTrue(invalid.getMessage().contains("ck_cat_profile_option_category"));
        }
    }

    @Test
    void upgradesV33WithoutRewritingRecordedHistory() {
        Flyway.configure().dataSource(dataSource).target("33").load().migrate();
        populate(false, true);
        populateHousehold();
        jdbc.update("update cat_intake_invitations set expires_at = '2099-01-17 12:00:00' where id = ?", id(61));
        jdbc.update("""
                insert into cat_intake_invitations
                    (id, owner_id, token_hash, allow_new_cats, scope_snapshot, expires_at, revoked_at)
                values (?, ?, repeat('b', 64), false, '{}', '2026-10-17 12:00:00', null),
                       (?, ?, repeat('c', 64), true, '{}', '2099-01-17 12:00:00', '2026-11-11 12:00:00')
                """, id(66), id(2), id(67), id(2));
        jdbc.update("""
                update stays set movement_status = 'CHECKED_OUT', movement_revision = 3,
                                 retained_litter_rate_per_kg = 4000 where id = ?
                """, id(7));
        jdbc.update("update stays set movement_status = 'CHECKED_OUT' where id = ?", id(8));
        legacyMovement(7, "DEPARTURE", "2026-11-12 12:30:00.654321", 2);
        jdbc.update("update stay_actual_movements set registered_at_utc = '2026-11-12 12:35:00.123456'");
        jdbc.update("update stay_cat set litter_choice = 'OWN' where stay_id = ? and cat_id = ?", id(7), id(4));
        jdbc.update("update stay_cat set litter_choice = 'HALF' where stay_id = ? and cat_id = ?", id(7), id(5));
        jdbc.update("""
                update stay_pricing_decisions set litter_rate_per_kg = 4000, litter_daily_half_kilos = 1,
                    litter_choices = '00000000-0000-0000-0000-000000000004=OWN,00000000-0000-0000-0000-000000000005=HALF'
                where id = ?
                """, id(31));
        jdbc.update("""
                update stay_agreed_amount_corrections set litter_rate_per_kg = 4000,
                    litter_choices = '00000000-0000-0000-0000-000000000004=OWN,00000000-0000-0000-0000-000000000005=HALF'
                where id = ?
                """, id(30));
        legacyStay(10, LocalDateTime.parse("2026-11-17T10:00"), LocalDateTime.parse("2026-11-19T10:00"), null);
        legacyStay(11, LocalDateTime.parse("2026-11-20T10:00"), LocalDateTime.parse("2026-11-22T10:00"), null);
        jdbc.update("update stays set price_pending = true, retained_nightly_rate = 8000 where id = ?", id(10));
        jdbc.update("""
                insert into stay_payments
                    (id, stay_id, amount, payment_date, note, annulled, registered_by_id, created_at, updated_at)
                values (?, ?, 50, '2026-11-10', 'Deposit', false, ?, '2026-11-10 12:00:00', '2026-11-10 12:00:00')
                """, id(44), id(9), id(1));
        jdbc.update("""
                insert into stay_agreed_amount_corrections
                    (id, stay_id, previous_agreed_amount, new_agreed_amount, decided_by_id, decided_at, reason)
                values (?, ?, 12000, null, ?, '2026-11-10 13:30:00', 'Reopened')
                """, id(32), id(10), id(1));
        jdbc.update("""
                insert into nightly_reference_rate_changes
                    (id, category, previous_nightly_rate, new_nightly_rate, changed_by_id, changed_at)
                values (?, 'ONE_CAT', 8000, 9000, ?, '2026-11-10 12:40:00')
                """, id(33), id(1));

        var oldHistory = history();
        var oldRows = v33Snapshot(Map.of());
        var candidate = Flyway.configure().dataSource(dataSource).load();
        HistoricalMigrationConfig.migrate(candidate);

        assertEquals(oldHistory, history().subList(0, oldHistory.size()));
        assertEquals(oldRows, v33Snapshot(CONTACT_EDIT_VERSION_COLUMNS));
        assertHistoricalContactEditVersions();
        assertEquals(List.of("1000-01-01"), jdbc.queryForList(
                "select distinct effective_from from nightly_reference_rates", String.class));
        assertEquals("1000-01-01", jdbc.queryForObject(
                "select effective_from from nightly_reference_rate_changes where id = ?", String.class, id(33)));
        assertEquals(0, jdbc.queryForObject("""
                select count(*) from stays where quote_price_captured or retained_pricing_nights is not null
                    or retained_transfer_contribution is not null
                """, Integer.class));
        assertEquals(0, jdbc.queryForObject("""
                select count(*) from stay_pricing_decisions where quoted_start_at is not null
                    or previous_nightly_reference is not null or previous_transfer_reference is not null
                """, Integer.class));
        assertEquals(0, jdbc.queryForObject(
                "select count(*) from cat_intake_invitations where explicit_requests", Integer.class));
        assertEquals(1, jdbc.update("""
                insert into nightly_reference_rates (category, nightly_rate, created_at, updated_at, effective_from)
                values ('ONE_CAT', 10000, now(), now(), '2027-01-01')
                """));
        candidate.validate();
    }

    @ParameterizedTest
    @ValueSource(strings = {"12", "16", "17"})
    void rejectsAnAppliedChecksumMismatchBeforeApplyingLateMigrations(String changedVersion) throws IOException {
        boolean originalIntake = "17".equals(changedVersion);
        Path initial = migrationFiles("initial", "14", originalIntake ? "16" : "15");
        Flyway.configure().dataSource(dataSource).locations(location(initial))
                .target(originalIntake ? "17" : "16").load().migrate();
        populate(!originalIntake, false);
        Map<String, List<String>> before = dataSnapshot();
        List<Map<String, Object>> historyBefore = history();
        Path altered = migrationFiles("altered");
        try (var scripts = Files.list(altered)) {
            Path script = scripts.filter(path -> path.getFileName().toString().startsWith("V" + changedVersion + "__"))
                    .findFirst().orElseThrow();
            Files.writeString(script, Files.readString(script) + "\nSELECT 'changed applied migration';\n");
        }

        var failure = assertThrows(FlywayException.class, () -> HistoricalMigrationConfig.migrate(
                Flyway.configure().dataSource(dataSource).locations(location(altered)).load()));

        assertTrue(failure.getMessage().contains("Migration checksum mismatch for migration version " + changedVersion));
        assertEquals(before, dataSnapshot());
        assertEquals(historyBefore, history());
        assertEquals(0, jdbc.queryForObject("""
                select count(*) from information_schema.columns
                where table_schema = database() and table_name = 'stays' and column_name = 'price_pending'
                """, Integer.class));
        assertEquals(originalIntake ? 1 : 0, jdbc.queryForObject("""
                select count(*) from information_schema.tables
                where table_schema = database() and table_name = 'cat_informational_photos'
                """, Integer.class));
    }

    @Test
    void rejectsLateV16OutsideThePublishedV17History() throws IOException {
        Flyway.configure().dataSource(dataSource).locations(location(migrationFiles("initial", "16")))
                .target("17").load().migrate();
        var before = history();

        assertThrows(FlywayException.class, () -> HistoricalMigrationConfig.migrate(
                Flyway.configure().dataSource(dataSource).load()));
        assertEquals(before, history());
    }

    @Test
    void resumesThePublishedV17UpgradeAfterLateV14() throws IOException {
        Flyway.configure().dataSource(dataSource).locations(location(migrationFiles("initial", "14", "16")))
                .target("17").load().migrate();
        Flyway.configure().dataSource(dataSource).outOfOrder(true).target("14").load().migrate();
        var before = history();

        HistoricalMigrationConfig.migrate(Flyway.configure().dataSource(dataSource).load());

        assertTrue(history().containsAll(before));
        assertEquals(16, installedRank("14"));
        assertEquals(17, installedRank("16"));
    }

    @Test
    void rejectsAnUnexpectedV16ScriptEvenInThePublishedV17History() throws IOException {
        Flyway.configure().dataSource(dataSource).locations(location(migrationFiles("initial", "14", "16")))
                .target("17").load().migrate();
        var before = history();
        Path altered = migrationFiles("altered", "16");
        Files.writeString(altered.resolve("V16__unapproved_migration.sql"), "CREATE TABLE unexpected (id INT);");

        assertThrows(FlywayException.class, () -> HistoricalMigrationConfig.migrate(
                Flyway.configure().dataSource(dataSource).locations(location(altered)).load()));
        assertEquals(before, history());
    }

    @Test
    void rejectsAnotherIgnoredVersionInsteadOfEnablingGeneralOutOfOrderMigration() throws IOException {
        Flyway.configure().dataSource(dataSource).locations(location(migrationFiles("initial", "14", "15")))
                .target("16").load().migrate();
        List<Map<String, Object>> historyBefore = history();
        Path extra = migrationFiles("extra");
        Files.writeString(extra.resolve("V14_1__unapproved_migration.sql"), "CREATE TABLE unexpected (id INT);");
        assertThrows(FlywayException.class, () -> HistoricalMigrationConfig.migrate(
                Flyway.configure().dataSource(dataSource).locations(location(extra)).load()));
        assertEquals(historyBefore, history());
        assertEquals(0, jdbc.queryForObject("""
                select count(*) from information_schema.tables
                where table_schema = database() and table_name = 'unexpected'
                """, Integer.class));
    }

    @ParameterizedTest
    @CsvSource({"true, true, true", "true, true, false", "true, false, false", "false, true, true"})
    void accommodatesCatalogsAndLitterPricingInEitherOrder(
            boolean pricingFirst, boolean breedSeedsPresent, boolean catalogManagerPresent)
            throws IOException {
        var initial = catalogMigrationFiles("catalog-initial", catalogManagerPresent, !pricingFirst,
                breedSeedsPresent, pricingFirst);
        var initialFlyway = Flyway.configure().dataSource(dataSource).locations(location(initial));
        initialFlyway.target(pricingFirst ? (breedSeedsPresent ? "28" : "27") : "26.4");
        initialFlyway.load().migrate();
        populate(false, false);
        var dataBefore = dataSnapshot("litter_preference", "litter_detail", "litter_detail_option_id");
        var historyBefore = history();

        var combined = catalogMigrationFiles("catalog-combined", true, true, true, true);
        var startup = Flyway.configure().dataSource(dataSource).locations(location(combined))
                .target("28").load();
        HistoricalMigrationConfig.migrate(startup);

        for (String table : List.of("cat_profile_options", "food_brands", "food_varieties")) {
            assertEquals(1, jdbc.queryForObject("""
                    select count(*) from information_schema.columns
                    where table_schema = database() and table_name = ? and column_name = 'active'
                    """, Integer.class, table));
        }
        assertEquals(dataBefore, dataSnapshot("litter_preference", "litter_detail", "litter_detail_option_id"));
        assertEquals(0, jdbc.queryForObject("""
                select count(*) from cats
                where litter_preference is not null or litter_detail is not null or litter_detail_option_id is not null
                """, Integer.class));
        assertThrows(DataAccessException.class, () -> jdbc.update(
                "update cats set litter_preference = 'SHARED', litter_detail = 'Pellets' where id = ?", id(4)));
        assertTrue(history().containsAll(historyBefore));
        assertEquals(pricingFirst && !catalogManagerPresent, installedRank("27") < installedRank("26.3"));
        assertEquals(pricingFirst, installedRank("27") < installedRank("26.4"));
        assertTrue(installedRank("26.2") < installedRank("26.3"));
        assertTrue(installedRank("26.3") < installedRank("26.4"));
        assertTrue(installedRank("27") < installedRank("28"));
        startup.validate();
    }

    @Test
    void rejectsPricingChecksumMismatchBeforeRunningLateCatalogMigration() throws IOException {
        var initial = catalogMigrationFiles("catalog-initial", false, false, true, true);
        Flyway.configure().dataSource(dataSource).locations(location(initial)).target("28").load().migrate();
        var historyBefore = history();

        var combined = catalogMigrationFiles("catalog-combined", true, true, true, true);
        Files.writeString(combined.resolve("V27__add_stay_litter_pricing.sql"), "SELECT 'bad checksum';");
        var startup = Flyway.configure().dataSource(dataSource).locations(location(combined))
                .target("28").load();
        assertThrows(FlywayException.class, () -> HistoricalMigrationConfig.migrate(startup));

        assertEquals(historyBefore, history());
    }

    private Path catalogMigrationFiles(String name, boolean catalogs, boolean ownLitter, boolean breeds, boolean pricing)
            throws IOException {
        var directory = migrationFiles(name, "26_2", "26_3", "26_4", "27", "28", "29");
        if (catalogs) {
            String script = "V26_3__manage_cat_profile_catalogs.sql";
            Files.copy(Path.of("src/main/resources/db/migration").resolve(script), directory.resolve(script));
        }
        if (ownLitter) {
            String script = "V26_4__add_own_litter_catalog.sql";
            Files.copy(Path.of("src/main/resources/db/migration").resolve(script), directory.resolve(script));
        }
        if (breeds) {
            Files.writeString(directory.resolve("V26_2__seed_common_breeds.sql"), "SELECT 'breed seed fixture';");
        }
        if (pricing) {
            Files.writeString(directory.resolve("V27__add_stay_litter_pricing.sql"), "SELECT 'pricing fixture';");
            Files.writeString(directory.resolve("V28__allow_unconfirmed_stay_litter.sql"), "SELECT 'pricing follow-up fixture';");
        }
        return directory;
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void backfillsAtActivationAndPreservesOriginalMovementRows(boolean originalMovementHistory) throws IOException {
        Path initial = originalMovementHistory
                ? migrationFiles("initial", "14", "15", "16", "17")
                : migrationFiles("initial", "21");
        Flyway.configure().dataSource(dataSource).locations(location(initial))
                .target(originalMovementHistory ? "21" : "28").load().migrate();
        jdbc.update("""
                insert into user_accounts(id, username, password_hash, role, enabled, created_at, updated_at)
                values (?, 'historical-operator', 'unused', 'ADMIN', true, now(), now())
                """, id(1));
        jdbc.update("""
                insert into owners(id, full_name, primary_phone, created_by_id, created_at, updated_at)
                values (?, 'Historical owner', '555-0100', ?, now(), now())
                """, id(2), id(1));

        var zone = ZoneId.of("Pacific/Kiritimati");
        var localNow = LocalDateTime.now(zone).withNano(0);
        legacyStay(50, localNow.minusDays(3), localNow.minusDays(2), null);
        legacyStay(51, localNow.minusDays(1), localNow.plusDays(1), null);
        legacyStay(52, localNow.plusDays(1), localNow.plusDays(2), null);
        legacyStay(53, localNow.minusDays(2), localNow.minusDays(1), localNow.minusDays(2));
        legacyStay(54, localNow.minusDays(2), localNow.plusDays(1), null);
        legacyStay(55, localNow.plusDays(1), localNow.plusDays(2), null);
        // The instant is ongoing in the configured zone but still reserved with the default zone.
        legacyStay(56, localNow.minusHours(1), localNow.plusDays(1), null);

        List<String> originalRows = List.of();
        if (originalMovementHistory) {
            legacyMovement(50, "ARRIVAL", "2026-11-11 10:30:00.123456", 3);
            legacyMovement(53, "ARRIVAL", "2026-11-11 10:30:00.234567", 9);
            legacyMovement(54, "DEPARTURE", "2026-11-13 10:30:00.345678", 1);
            legacyMovement(55, "ARRIVAL", "2026-11-11 10:30:00.456789", 2);
            originalRows = snapshotRows("stay_actual_movements", Set.of());
        }

        var previousHistory = history();
        var startup = Flyway.configure().dataSource(dataSource)
                .placeholders(Map.of("catworld_business_zone", zone.getId())).load();
        HistoricalMigrationConfig.migrate(startup);

        assertTrue(history().containsAll(previousHistory));
        assertTrue(installedRank("29") < installedRank("30"));
        if (originalMovementHistory) {
            assertTrue(installedRank("21") < installedRank("14"));
            assertTrue(installedRank("17") < installedRank("29"));
        } else {
            assertTrue(installedRank("28") < installedRank("21"));
            assertTrue(installedRank("21") < installedRank("29"));
        }
        assertEquals(originalRows, snapshotRows("stay_actual_movements", Set.of("registered_at_utc")));
        assertEquals(0, jdbc.queryForObject(
                "select count(*) from stay_actual_movements where registered_at_utc is not null", Integer.class));
        assertEquals(List.of("CHECKED_OUT", "CHECKED_IN", "RESERVED", "CANCELLED",
                        originalMovementHistory ? "CHECKED_OUT" : "CHECKED_IN",
                        originalMovementHistory ? "CHECKED_IN" : "RESERVED", "CHECKED_IN"),
                jdbc.queryForList("""
                        select if(cancelled_at is null, movement_status, 'CANCELLED')
                        from stays order by id
                        """, String.class));
        assertEquals(List.of(0L), jdbc.queryForList("select distinct movement_revision from stays", Long.class));
        assertEquals(0, jdbc.queryForObject("select count(*) from stay_arrival_resets", Integer.class));
        var applied = history();
        HistoricalMigrationConfig.migrate(startup);
        assertEquals(applied, history());
    }

    @Test
    void retainsOnlyDocumentedPricingNightsAcrossAnUpgrade() {
        Flyway.configure().dataSource(dataSource).target("13").load().migrate();
        populate(false, false);
        // The tagged writer could store a late departure on the next day. Its
        // price decision still has the two nights agreed before a correction.
        jdbc.update("update stays set end_at = '2026-11-14 00:45:00' where id = ?", id(7));
        Flyway.configure().dataSource(dataSource).target("39").load().migrate();

        var arrival = LocalDateTime.parse("2027-01-03T11:00");
        for (int stay = 11; stay <= 19; stay++) {
            legacyStay(stay, arrival, arrival.plusDays(3), null);
            jdbc.update("update stays set retained_nightly_rate = 100, agreed_amount = 200 where id = ?", id(stay));
            recordedNights(100 + stay, stay, 2, "2026-12-01 10:00:00");
        }
        recordedNights(211, 11, 4, "2026-12-02 10:00:00");
        recordedNights(212, 12, 4, "2026-12-01 10:00:00"); // No unique latest decision.
        jdbc.update("update stays set retained_pricing_nights = 1 where id = ?", id(13));
        jdbc.update("update stays set quote_price_captured = true where id = ?", id(14));
        jdbc.update("update stays set retained_nightly_rate = 150 where id = ?", id(15));

        // A manual agreement can have no reference rate on either record.
        jdbc.update("update stays set retained_nightly_rate = null where id in (?, ?)", id(16), id(17));
        jdbc.update("update stay_pricing_decisions set retained_nightly_rate = null where stay_id = ?", id(16));
        // Only a prior agreement distinguishes a reopened price from a first pending price.
        jdbc.update("update stays set agreed_amount = null, price_pending = true where id in (?, ?)", id(18), id(19));
        jdbc.update("""
                insert into stay_agreed_amount_corrections
                    (id, stay_id, previous_agreed_amount, new_agreed_amount, decided_by_id, decided_at, reason)
                values (?, ?, 200, null, ?, '2026-12-03 10:00:00', 'Reopened')
                """, id(218), id(18), id(1));

        var before = dataSnapshot();
        var originalStays = snapshotRows("stays", Set.of("retained_pricing_nights"));
        var candidate = Flyway.configure().dataSource(dataSource).load();
        HistoricalMigrationConfig.migrate(candidate);

        assertEquals(List.of("7:2", "11:4", "13:1", "16:2", "18:2"), jdbc.query("""
                select id, retained_pricing_nights from stays where retained_pricing_nights is not null order by id
                """, (row, index) -> ByteBuffer.wrap(row.getBytes("id")).getLong(8)
                        + ":" + row.getLong("retained_pricing_nights")));
        assertEquals(originalStays, snapshotRows("stays", Set.of("retained_pricing_nights")));
        assertEquals(before, dataSnapshot());
        candidate.validate();
    }

    private void recordedNights(int decision, int stay, long nights, String time) {
        jdbc.update("""
                insert into stay_pricing_decisions
                    (id, stay_id, retained_nightly_rate, new_number_of_nights, new_agreed_amount, decided_by_id, decided_at)
                values (?, ?, 100, ?, 200, ?, ?)
                """, id(decision), id(stay), nights, id(1), time);
    }

    private void legacyStay(int number, LocalDateTime start, LocalDateTime end, LocalDateTime cancelled) {
        jdbc.update("""
                insert into stays(id, owner_id, created_by_id, start_at, end_at,
                                  cancelled_at, created_at, updated_at)
                values (?, ?, ?, ?, ?, ?, now(), now())
                """, id(number), id(2), id(1), start, end, cancelled);
    }

    private void legacyMovement(int stay, String movementType, String occurred, int version) {
        jdbc.update("""
                insert into stay_actual_movements
                    (stay_id, movement_type, occurred_at_utc, recorded_by_id, recorded_by,
                     corrected_by_id, corrected_by, version)
                values (?, ?, ?, ?, 'historical-recorder', ?, 'historical-corrector', ?)
                """, id(stay), movementType, occurred, id(3), id(4), version);
    }

    private Path migrationFiles(String name, String... omittedVersions) throws IOException {
        Path directory = Files.createDirectory(temporary.resolve(name));
        var omitted = Set.of(omittedVersions);
        try (var scripts = Files.list(Path.of("src/main/resources/db/migration"))) {
            for (Path script : scripts.toList()) {
                String filename = script.getFileName().toString();
                if (filename.endsWith(".sql")
                        && omitted.stream().noneMatch(version -> filename.startsWith("V" + version + "__"))) {
                    Files.copy(script, directory.resolve(filename));
                }
            }
        }
        return directory;
    }

    private int installedRank(String version) {
        return jdbc.queryForObject(
                "select installed_rank from flyway_schema_history where version = ?", Integer.class, version);
    }

    private String location(Path path) {
        return "filesystem:" + path.toAbsolutePath().toString().replace('\\', '/');
    }

    private List<Map<String, Object>> history() {
        return jdbc.queryForList("""
                select installed_rank, version, description, type, script, checksum, installed_by,
                       installed_on, execution_time, success
                from flyway_schema_history order by installed_rank
                """);
    }

    private Map<String, List<String>> deceasedSnapshot() {
        if (jdbc.queryForObject("""
                select count(*) from information_schema.columns
                where table_schema = database() and table_name = 'cats' and column_name = 'deceased'
                """, Integer.class) == 0) {
            return Map.of();
        }
        return Map.of("owners", jdbc.queryForList("select concat(hex(id), ':', deceased) from owners order by id", String.class),
                "cats", jdbc.queryForList("select concat(hex(id), ':', deceased) from cats order by id", String.class));
    }

    private Map<String, List<String>> householdSnapshot(String... excludedReviewColumns) {
        return Map.of(
                "food_brands", snapshotRows("food_brands", Set.of()),
                "cat_intake_invitations", snapshotRows("cat_intake_invitations", Set.of("explicit_requests")),
                "cat_intake_reviews", snapshotRows("cat_intake_reviews", Set.of(excludedReviewColumns)),
                "cat_intake_photos", snapshotRows("cat_intake_photos", Set.of()),
                "cat_informational_photos", snapshotRows("cat_informational_photos", Set.of()));
    }

    private Map<String, List<String>> v33Snapshot(Map<String, Set<String>> excludedNewColumns) {
        var result = dataSnapshot(excludedNewColumns);
        result.putAll(householdSnapshot());
        result.put("stay_states", jdbc.queryForList("""
                select concat_ws('|', hex(id), price_pending, movement_status, movement_revision) from stays order by id
                """, String.class));
        result.put("stay_actual_movements", snapshotRows("stay_actual_movements", Set.of()));
        result.put("stay_arrival_resets", snapshotRows("stay_arrival_resets", Set.of()));
        result.put("nightly_reference_rate_changes",
                snapshotRows("nightly_reference_rate_changes", Set.of("effective_from")));
        return result;
    }

    private void assertNewProfileFieldsUnset() {
        assertEquals(0, jdbc.queryForObject("""
                select count(*) from cats where birth_year is not null or care_instructions is not null
                """, Integer.class), "V24 must preserve exact dates and leave care instructions unset for historical cats");
        assertEquals(0, jdbc.queryForObject("""
                select count(*) from cats
                where breed_option_id is not null or coat_option_id is not null or color_option_id is not null
                   or last_internal_dewormer_option_id is not null or last_external_dewormer_option_id is not null
                """, Integer.class), "V25 must leave option references unset for historical cats");
    }

    private void assertHistoricalLitterDefaults() {
        assertNull(jdbc.queryForObject("select litter_rate_per_kg from litter_rates where id = 1", String.class));
        assertEquals(0, jdbc.queryForObject(
                "select count(*) from stays where retained_litter_rate_per_kg is not null", Integer.class));
        assertEquals(0, jdbc.queryForObject(
                "select count(*) from stay_cat where litter_choice is null or litter_choice <> 'OWN'", Integer.class));
        assertEquals(0, jdbc.queryForObject("""
                select count(*) from stay_pricing_decisions
                where litter_rate_per_kg is not null or litter_daily_half_kilos <> 0 or litter_choices is not null
                """, Integer.class));
        assertEquals(0, jdbc.queryForObject("""
                select count(*) from stay_agreed_amount_corrections
                where litter_rate_per_kg is not null or litter_choices is not null
                """, Integer.class));
    }

    private void assertHistoricalContactEditVersions() {
        assertEquals(List.of(0L), jdbc.queryForList("select distinct edit_version from owners", Long.class));
        assertEquals(List.of(0L), jdbc.queryForList("select distinct edit_version from vets", Long.class));
    }

    private Map<String, List<String>> dataSnapshotAcrossV39(Map<String, Set<String>> excludedNewColumns,
                                                          String... excludedCatColumns) {
        var excludedColumns = new LinkedHashMap<>(excludedNewColumns);
        excludedColumns.putAll(CONTACT_EDIT_VERSION_COLUMNS);
        return dataSnapshot(excludedColumns, excludedCatColumns);
    }

    private Map<String, List<String>> dataSnapshot(String... excludedCatColumns) {
        return dataSnapshot(Map.of(), excludedCatColumns);
    }

    private Map<String, List<String>> dataSnapshot(Map<String, Set<String>> excludedNewColumns,
                                                  String... excludedCatColumns) {
        Set<String> excludedCatColumnNames = new HashSet<>(List.of(excludedCatColumns));
        excludedCatColumnNames.add("deceased");
        Map<String, List<String>> result = new LinkedHashMap<>();
        for (String table : List.of("user_accounts", "owners", "vets", "cats", "stays", "stay_cat",
                "nightly_reference_rates", "stay_pricing_decisions", "stay_agreed_amount_corrections",
                "stay_payments", "stay_payment_annulments", "sensitive_stay_contexts", "sensitive_stay_context_cats")) {
            Set<String> excludedColumns = new HashSet<>(switch (table) {
                case "cats" -> excludedCatColumnNames;
                case "owners" -> Set.of("deceased");
                case "stays" -> Set.of("price_pending", "movement_status", "movement_revision", "quote_price_captured",
                        "retained_pricing_nights", "retained_transfer_contribution");
                case "nightly_reference_rates" -> Set.of("effective_from");
                case "stay_pricing_decisions" -> Set.of("previous_nightly_reference", "previous_transfer_reference");
                default -> Set.of();
            });
            excludedColumns.addAll(excludedNewColumns.getOrDefault(table, Set.of()));
            result.put(table, snapshotRows(table, name -> excludedColumns.contains(name)
                    || (table.equals("stay_pricing_decisions") && name.startsWith("quoted_"))));
        }
        return result;
    }

    private List<String> snapshotRows(String table, Set<String> excludedColumns) {
        return snapshotRows(table, excludedColumns::contains);
    }

    private List<String> snapshotRows(String table, Predicate<String> excludedColumn) {
        return jdbc.query("select * from " + table, (row, index) -> {
            ResultSetMetaData columns = row.getMetaData();
            List<String> values = new ArrayList<>();
            for (int column = 1; column <= columns.getColumnCount(); column++) {
                String name = columns.getColumnName(column);
                if (excludedColumn.test(name)) continue;
                Object value = row.getObject(column);
                values.add(name + "=" + (value instanceof byte[] bytes
                        ? HexFormat.of().formatHex(bytes) : Objects.toString(value, "null")));
            }
            return String.join("|", values);
        }).stream().sorted().toList();
    }

    private void populateHousehold() {
        jdbc.update("""
                insert into cat_intake_invitations
                    (id, owner_id, token_hash, allow_new_cats, scope_snapshot, requested_fields_snapshot, expires_at)
                values (?, ?, ?, true, ?, ?, '2026-11-17 12:00:00')
                """, id(61), id(2), "a".repeat(64),
                """
                {"00000000-0000-0000-0000-000000000004":{"birthDate":"2020-01-01"},
                 "00000000-0000-0000-0000-000000000005":{"birthDate":"2020-01-01"}}
                """.strip(),
                """
                {"00000000-0000-0000-0000-000000000004":["lastRabiesDate"],
                 "00000000-0000-0000-0000-000000000005":["litterBrand"]}
                """.strip());
        jdbc.update("""
                insert into cat_intake_reviews
                    (id, invitation_id, cat_id, cat_name, original_fields, proposed_fields,
                     submitted_at, approved_at, revision)
                values (?, ?, ?, 'Fictional cat 4', '{"birthDate":"2020-01-01"}',
                        '{"birthDate":"2020-02-20","lastRabiesDate":"2026-11-10"}',
                        '2026-11-10 13:00:00', null, 2),
                       (?, ?, ?, 'Fictional cat 5', '{}', '{"litterBrand":"Fictional approved litter"}',
                        '2026-11-10 14:00:00', '2026-11-10 15:00:00', 1)
                """, id(62), id(61), id(4), id(63), id(61), id(5));
        jdbc.update("""
                insert into cat_intake_photos (id, review_id, content)
                values (?, ?, X'FFD8FFE1FFD9')
                """, id(64), id(62));
        jdbc.update("""
                insert into cat_informational_photos (id, cat_id, created_at, content)
                values (?, ?, '2026-11-10 12:30:00', X'FFD8FFE0FFD9')
                """, id(65), id(4));
    }

    private void populate(boolean deceased, boolean pending) {
        jdbc.update("""
                insert into user_accounts(id, username, password_hash, role, enabled, created_at, updated_at)
                values (?, 'fictional-admin', 'unused', 'ADMIN', true, '2026-11-10 12:00:00', '2026-11-10 12:00:00')
                """, id(1));
        for (int number = 2; number <= 3; number++) {
            jdbc.update("""
                    insert into owners(id, full_name, primary_phone, created_by_id, created_at, updated_at)
                    values (?, ?, '555-0100', ?, '2026-11-10 12:00:00', '2026-11-10 12:00:00')
                    """, id(number), "Fictional owner " + number, id(1));
        }
        jdbc.update("""
                insert into vets(id, name, created_by_id, created_at, updated_at)
                values (?, 'Fictional veterinarian', ?, '2026-11-10 12:00:00', '2026-11-10 12:00:00')
                """, id(10), id(1));
        for (int number = 4; number <= 6; number++) {
            jdbc.update("""
                    insert into cats(id, name, birth_date, sex, food_brand, litter_brand, notes,
                                     owner_id, vet_id, created_by_id, created_at, updated_at)
                    values (?, ?, '2020-01-01', 'FEMALE', ?, ?, ?, ?, ?, ?,
                            '2026-11-10 12:00:00', '2026-11-10 12:00:00')
                    """, id(number), "Fictional cat " + number, "Fictional food " + number,
                    "Fictional litter " + number, "Fictional cat notes " + number, id(number == 6 ? 3 : 2), id(10), id(1));
        }
        for (int number = 7; number <= 9; number++) {
            Integer agreement = switch (number) {
                case 7 -> 400;
                case 8 -> 0;
                default -> null;
            };
            jdbc.update("""
                    insert into stays(id, owner_id, created_by_id, start_at, end_at, retained_nightly_rate,
                                      agreed_amount, created_at, updated_at)
                    values (?, ?, ?, '2026-11-11 10:00:00', '2026-11-13 10:00:00', 100, ?,
                            '2026-11-10 12:00:00', '2026-11-10 12:00:00')
                    """, id(number), id(number == 8 ? 3 : 2), id(1), agreement);
        }
        jdbc.update("insert into stay_cat (stay_id, cat_id) values (?, ?), (?, ?), (?, ?)",
                id(7), id(4), id(7), id(5), id(8), id(6));
        jdbc.update("update nightly_reference_rates set nightly_rate = 9000 where category = 'ONE_CAT'");
        jdbc.update("""
                insert into sensitive_stay_contexts
                    (id, stay_id, owner_id, owner_full_name, stay_start_at, stay_end_at)
                values (?, ?, ?, 'Fictional owner 2', '2026-11-11 10:00:00', '2026-11-13 10:00:00')
                """, id(20), id(7), id(2));
        jdbc.update("insert into sensitive_stay_context_cats values (?, ?, 'Fictional cat 4'), (?, ?, 'Fictional cat 5')",
                id(20), id(4), id(20), id(5));
        jdbc.update("""
                insert into stay_agreed_amount_corrections
                    (id, stay_id, previous_agreed_amount, new_agreed_amount, decided_by_id, decided_at, reason, sensitive_context_id)
                values (?, ?, 350, 400, ?, '2026-11-10 12:15:00', 'Fictional correction', ?)
                """, id(30), id(7), id(1), id(20));
        jdbc.update("""
                insert into stay_pricing_decisions
                    (id, stay_id, retained_nightly_rate, new_number_of_nights, new_agreed_amount, decided_by_id, decided_at)
                values (?, ?, 100, 2, 350, ?, '2026-11-10 12:00:00')
                """, id(31), id(7), id(1));
        for (int number = 40; number <= 42; number++) {
            jdbc.update("""
                    insert into stay_payments
                        (id, stay_id, amount, payment_date, note, annulled, registered_by_id, created_at, updated_at)
                    values (?, ?, ?, '2026-11-10', 'Fictional instalment', ?, ?,
                            '2026-11-10 12:00:00', '2026-11-10 12:00:00')
                    """, id(number), id(7), number == 40 ? 100 : 25, number == 42, id(1));
        }
        jdbc.update("""
                insert into stay_payment_annulments(id, stay_id, payment_id, annulled_by_id, annulled_at, reason)
                values (?, ?, ?, ?, '2026-11-10 12:20:00', 'Fictional duplicate')
                """, id(43), id(7), id(42), id(1));
        if (deceased) {
            jdbc.update("update owners set deceased = true where id = ?", id(2));
            jdbc.update("update cats set deceased = true where id = ?", id(4));
        }
        if (pending) {
            jdbc.update("update stays set agreed_amount = null, price_pending = true where id = ?", id(9));
        }
    }

    private byte[] id(int number) {
        return ByteBuffer.allocate(16).putLong(0).putLong(number).array();
    }
}
