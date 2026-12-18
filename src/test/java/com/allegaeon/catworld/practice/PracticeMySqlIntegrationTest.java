package com.allegaeon.catworld.practice;

import com.allegaeon.catworld.model.UserAccount;
import com.allegaeon.catworld.model.UserRole;
import com.allegaeon.catworld.repository.UserAccountRepository;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.AbstractMockHttpServletRequestBuilder;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

import static com.allegaeon.catworld.practice.PracticeRequestFilter.HANDLE_HEADER;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.when;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Run against a disposable MySQL server. The application reclaims all ten reserved practice databases. */
@EnabledIfEnvironmentVariable(named = "CATWORLD_PRACTICE_TEST_MYSQL_URL", matches = ".+")
@SpringBootTest(properties = {
        "spring.datasource.driver-class-name=com.mysql.cj.jdbc.Driver",
        "spring.jpa.hibernate.ddl-auto=validate",
        "spring.flyway.locations=classpath:db/migration,classpath:db/demo",
        "catworld.demo.enabled=true",
        "catworld.practice.max-runs=2",
        "catworld.security.username=practice-test-admin",
        "catworld.security.password=practice-test-password"
})
@AutoConfigureMockMvc
class PracticeMySqlIntegrationTest {
    private static final String PASSWORD = "practice-test-password";
    private static final String ADMIN = "practice-test-admin";
    private static final Instant START = Instant.parse("2026-06-15T12:00:00Z");
    private static final String SCENARIO = "/api/practice/runs/current/records";

    @Autowired MockMvc mvc;
    @Autowired PracticeRuns runs;
    @Autowired JdbcTemplate ordinary;
    @Autowired UserAccountRepository users;
    @Autowired PasswordEncoder encoder;
    @MockitoBean Clock clock;

    @DynamicPropertySource
    static void mysql(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> System.getenv("CATWORLD_PRACTICE_TEST_MYSQL_URL"));
        registry.add("spring.datasource.username", () -> System.getenv("CATWORLD_PRACTICE_TEST_MYSQL_USER"));
        registry.add("spring.datasource.password", () -> System.getenv("CATWORLD_PRACTICE_TEST_MYSQL_PASSWORD"));
        registry.add("catworld.practice.db-user", () -> System.getenv("CATWORLD_PRACTICE_TEST_DB_USER"));
        registry.add("catworld.practice.db-password", () -> System.getenv("CATWORLD_PRACTICE_TEST_DB_PASSWORD"));
    }

    @BeforeEach
    void setTime() {
        when(clock.instant()).thenReturn(START);
        when(clock.getZone()).thenReturn(ZoneId.of("America/Argentina/Buenos_Aires"));
    }

    @Test
    void routesTwoRunsForOneLoginWithoutTouchingOrdinaryDataOrDemoCounters() throws Exception {
        mvc.perform(get("/api/practice/status")).andExpect(status().isUnauthorized());
        mvc.perform(auth(get("/api/practice/status"))).andExpect(status().isOk())
                .andExpect(jsonPath("$.enabled").value(true));

        String liveName = "Ordinary " + UUID.randomUUID();
        String generation = ordinary.queryForObject("SELECT generation FROM demo_activity WHERE id = 1", String.class);
        mvc.perform(auth(post("/api/owners").header("X-CatWorld-Demo-Generation", generation)
                        .contentType(APPLICATION_JSON).content(owner(liveName))))
                .andExpect(status().isCreated());
        var demoBefore = ordinary.queryForMap("SELECT * FROM demo_activity WHERE id = 1");

        String first = allocate(null);
        String second = allocate(null);
        mvc.perform(auth(post("/api/practice/runs").contentType(APPLICATION_JSON).content("{}")))
                .andExpect(status().isTooManyRequests()).andExpect(jsonPath("$.code").value("PRACTICE_CAPACITY"));
        assertOwnerCount(first, liveName, 0);

        String firstOwner = value(mvc.perform(practice(post("/api/owners?practice=true"), first)
                        .contentType(APPLICATION_JSON).content(owner("Practice Ana")))
                .andExpect(status().isCreated()), "$.id");
        assertOwnerCount(first, "Practice Ana", 1);
        assertOwnerCount(second, "Practice Ana", 0);

        mvc.perform(auth(get("/api/owners/search").queryParam("q", "Practice Ana")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(0));
        mvc.perform(auth(get("/api/owners/search").queryParam("q", liveName)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(1));
        mvc.perform(auth(get("/api/owners/search?practice=true").queryParam("q", liveName)))
                .andExpect(status().isGone());
        mvc.perform(auth(get("/api/owners/search").header(HANDLE_HEADER, first).queryParam("q", liveName)))
                .andExpect(status().isGone());
        mvc.perform(practice(get("/api/owners/search?practice=true&practice=false"), first).queryParam("q", liveName))
                .andExpect(status().isGone());
        mvc.perform(practice(post("/api/cat-intake/invitations?practice=true"), first))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/intake/request?practice=true"))
                .andExpect(status().isForbidden());
        mvc.perform(auth(post(SCENARIO).contentType(APPLICATION_JSON)
                        .content("{\"families\":{},\"visits\":{}}")))
                .andExpect(status().isGone());

        String staff = "practice-staff-test-" + UUID.randomUUID();
        users.saveAndFlush(UserAccount.builder().username(staff).role(UserRole.STAFF)
                .passwordHash(encoder.encode(PASSWORD)).build());
        mvc.perform(get("/api/stays?practice=true").with(httpBasic(staff, PASSWORD)).header(HANDLE_HEADER, first))
                .andExpect(status().isGone());

        var cat = new MockMultipartFile("cat", "", "application/json", """
                {"name":"Luna","sex":"FEMALE","birthYear":2022,"ownerId":"%s",
                 "lastTripleFelineDate":"2026-06-01","lastRabiesDate":"2026-06-01"}
                """.formatted(firstOwner).getBytes(java.nio.charset.StandardCharsets.UTF_8));
        var attachment = new MockMultipartFile("photo", "photo.jpg", "image/jpeg", new byte[]{1, 2, 3});
        mvc.perform(practice(multipart("/api/cats?practice=true").file(cat).file(attachment), first))
                .andExpect(status().isForbidden());
        String catId = value(mvc.perform(practice(multipart("/api/cats?practice=true").file(cat), first))
                .andExpect(status().isCreated()), "$.id");
        // A resumed calendar search resolves its selected cat before the operator opens the filters.
        mvc.perform(practice(get("/api/cats/{id}?practice=true", catId), first))
                .andExpect(status().isOk()).andExpect(jsonPath("$.name").value("Luna"));
        mvc.perform(practice(get("/api/cats/{id}?practice=true", catId), second))
                .andExpect(status().isNotFound());
        String stay = value(book(first, catId, "2026-06-20T11:00", "2026-06-27T18:00")
                .andExpect(status().isCreated()), "$.stayId");
        book(first, catId, "2026-06-20T11:00", "2026-06-22T18:00")
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("STAY_DATES_OVERLAP"));
        book(first, catId, "2026-07-20T11:00", "2026-07-22T18:00").andExpect(status().isCreated());
        mvc.perform(practice(get("/api/stays/{id}/detail?practice=true", stay), first))
                .andExpect(status().isOk());
        mvc.perform(practice(get("/api/stays/{id}/detail?practice=true", stay), second))
                .andExpect(status().isNotFound());
        mvc.perform(practice(get("/api/operations/preparation?practice=true"), first))
                .andExpect(status().isOk());
        mvc.perform(practice(patch("/api/stays/{id}/cancel?practice=true", stay), first))
                .andExpect(status().isNoContent());

        String reconstructed = allocate(first);
        assertNotEquals(first, reconstructed);
        assertOwnerCount(reconstructed, "Practice Ana", 0);
        mvc.perform(practice(get("/api/stays?practice=true"), first))
                .andExpect(status().isGone()).andExpect(jsonPath("$.code").value("PRACTICE_EXPIRED"));
        mvc.perform(auth(delete("/api/practice/runs/current").header(HANDLE_HEADER, reconstructed)))
                .andExpect(status().isNoContent());
        mvc.perform(auth(delete("/api/practice/runs/current").header(HANDLE_HEADER, second)))
                .andExpect(status().isNoContent());
        assertEquals(demoBefore, ordinary.queryForMap("SELECT * FROM demo_activity WHERE id = 1"));
    }

    @Test
    void reclaimsAnIdleSlotAndReportsLostDatabaseAsExpired() throws Exception {
        String handle = allocate(null);
        when(clock.instant()).thenReturn(START.plus(30, ChronoUnit.MINUTES));
        mvc.perform(practice(get("/api/stays?practice=true"), handle)).andExpect(status().isGone());
        runs.reap();
        String replacement = allocate(null);
        assertNotEquals(handle, replacement);
        UUID accountId = users.findByUsername(ADMIN).orElseThrow().getId();
        try (var lease = runs.acquire(accountId, replacement);
             var connection = lease.dataSource().getConnection();
             var statement = connection.createStatement()) {
            String name = connection.getCatalog();
            assertTrue(PracticeDatabases.NAMES.contains(name));
            statement.executeUpdate("DROP DATABASE `" + name + "`");
        }
        mvc.perform(practice(get("/api/stays?practice=true"), replacement))
                .andExpect(status().isGone()).andExpect(jsonPath("$.code").value("PRACTICE_EXPIRED"));
        mvc.perform(auth(delete("/api/practice/runs/current").header(HANDLE_HEADER, replacement)))
                .andExpect(status().isNoContent());
    }

    private String allocate(String previous) throws Exception {
        var request = auth(post("/api/practice/runs").contentType(APPLICATION_JSON).content("{}"));
        if (previous != null) request.header(HANDLE_HEADER, previous);
        return value(mvc.perform(request).andExpect(status().isCreated()), "$.handle");
    }

    private void assertOwnerCount(String handle, String name, int count) throws Exception {
        mvc.perform(practice(get("/api/owners/search?practice=true"), handle).queryParam("q", name))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(count));
    }

    private ResultActions book(String handle, String catId, String startAt, String endAt) throws Exception {
        return mvc.perform(practice(post("/api/stays?practice=true"), handle).contentType(APPLICATION_JSON).content("""
                {"startAt":"%s","endAt":"%s","catIds":["%s"],"pricingDecision":{"pricePending":true}}
                """.formatted(startAt, endAt, catId)));
    }

    private <T extends AbstractMockHttpServletRequestBuilder<T>> T auth(T request) {
        return request.with(httpBasic(ADMIN, PASSWORD));
    }

    private <T extends AbstractMockHttpServletRequestBuilder<T>> T practice(T request, String handle) {
        return auth(request.header(HANDLE_HEADER, handle));
    }

    private String owner(String name) {
        return "{\"fullName\":\"" + name + "\",\"primaryPhone\":\"000\"}";
    }

    private String value(ResultActions result, String jsonPath) throws Exception {
        return JsonPath.read(result.andReturn().getResponse().getContentAsString(), jsonPath);
    }
}
