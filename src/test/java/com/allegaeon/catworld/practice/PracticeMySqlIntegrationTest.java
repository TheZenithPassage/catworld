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
import org.springframework.http.HttpMethod;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.AbstractMockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

import static com.allegaeon.catworld.practice.PracticeRequestFilter.HANDLE_HEADER;
import static org.hamcrest.Matchers.containsInAnyOrder;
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
    private static final String SCENARIO_FIXTURE = "/api/practice/runs/current/scenario";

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
    void recoversAnUnacknowledgedStartAtCapacityAndReleasesOnlyItsOwnSlot() throws Exception {
        String attempt = "{\"attemptId\":\"" + UUID.randomUUID() + "\"}";
        String first = value(mvc.perform(auth(post("/api/practice/runs"))
                        .contentType(APPLICATION_JSON).content(attempt))
                .andExpect(status().isCreated()), "$.handle");
        String second = allocate(null);
        assertNotEquals(first, second);

        String other = "practice-reload-test-" + UUID.randomUUID();
        users.saveAndFlush(UserAccount.builder().username(other).role(UserRole.STAFF)
                .passwordHash(encoder.encode(PASSWORD)).build());
        try {
            mvc.perform(post("/api/practice/runs").with(httpBasic(other, PASSWORD))
                            .contentType(APPLICATION_JSON).content(attempt))
                    .andExpect(status().isTooManyRequests());
            mvc.perform(delete("/api/practice/runs/current").with(httpBasic(other, PASSWORD))
                            .contentType(APPLICATION_JSON).content(attempt))
                    .andExpect(status().isGone());
            String resumed = value(mvc.perform(auth(post("/api/practice/runs"))
                            .contentType(APPLICATION_JSON).content(attempt))
                    .andExpect(status().isCreated()), "$.handle");
            assertEquals(first, resumed);

            mvc.perform(auth(delete("/api/practice/runs/current"))
                            .contentType(APPLICATION_JSON).content(attempt))
                    .andExpect(status().isNoContent());
            mvc.perform(practice(get("/api/stays?practice=true"), first))
                    .andExpect(status().isGone());
            assertOwnerCount(second, "Practice Ana", 0);

            String replacement = allocate(null);
            assertNotEquals(first, replacement);
            mvc.perform(practice(delete("/api/practice/runs/current"), replacement))
                    .andExpect(status().isNoContent());
        } finally {
            mvc.perform(practice(delete("/api/practice/runs/current"), first));
            mvc.perform(practice(delete("/api/practice/runs/current"), second));
        }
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
        var createdCat = mvc.perform(practice(multipart("/api/cats?practice=true").file(cat), first))
                .andExpect(status().isCreated());
        String catId = value(createdCat, "$.id");
        var catEdit = new MockMultipartFile("cat", "", "application/json", """
                {"name":"Luna","sex":"FEMALE","birthYear":2022,"ownerId":"%s","expectedUpdatedAt":"%s",
                 "lastTripleFelineDate":"2026-06-02","lastRabiesDate":"2026-06-02"}
                """.formatted(firstOwner, value(createdCat, "$.updatedAt"))
                .getBytes(java.nio.charset.StandardCharsets.UTF_8));
        mvc.perform(practice(multipart(HttpMethod.PUT, "/api/cats/{id}?practice=true", catId)
                        .file(catEdit).file(attachment), first))
                .andExpect(status().isForbidden());
        mvc.perform(practice(multipart(HttpMethod.PUT, "/api/cats/{id}?practice=true", catId)
                        .file(catEdit).param("removePhoto", "true"), first))
                .andExpect(status().isForbidden());
        mvc.perform(practice(multipart(HttpMethod.PUT, "/api/cats/{id}?practice=true", catId)
                        .file(catEdit), first))
                .andExpect(status().isOk()).andExpect(jsonPath("$.lastRabiesDate").value("2026-06-02"));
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

        String quote = """
                {"startAt":"2026-06-20T11:00","endAt":"2026-06-27T18:00","catCount":1,
                 "specialNightlyAmount":1000,"litterMode":"OMITTED"}
                """;
        mvc.perform(practice(post("/api/stays/quote-preview?practice=true"), first)
                        .contentType(APPLICATION_JSON).content(quote))
                .andExpect(status().isOk());
        mvc.perform(practice(post("/api/stays/{id}/payments?practice=true", stay), first)
                        .contentType(APPLICATION_JSON).content("""
                        {"amount":2000,"paymentDate":"2026-06-15"}
                        """))
                .andExpect(status().isCreated());
        String quoteVersion = value(mvc.perform(practice(post("/api/stays/{id}/first-price-preview?practice=true", stay), first)
                        .contentType(APPLICATION_JSON).content(quote)).andExpect(status().isOk()), "$.version");
        mvc.perform(practice(patch("/api/stays/{id}/first-price?practice=true", stay), first)
                        .contentType(APPLICATION_JSON).content("""
                        {"quote":%s,"quoteVersion":"%s","pricingDecision":{"agreedAmount":7000}}
                        """.formatted(quote, quoteVersion)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.pricePending").value(false));
        mvc.perform(practice(post("/api/stays/{id}/payments?practice=true", stay), first)
                        .contentType(APPLICATION_JSON).content("""
                        {"amount":5000,"paymentDate":"2026-06-15"}
                        """))
                .andExpect(status().isCreated());
        mvc.perform(practice(get("/api/payments/received?practice=true").queryParam("month", "2026-06"), first))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalAmount").value("7000"));
        mvc.perform(practice(get("/api/payments/received?practice=true").queryParam("month", "2026-06"), second))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalAmount").value("0"));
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
    void preservesSpringRolesAndAttributesPracticeTasksToTheirSyntheticActor() throws Exception {
        String staff = "practice-staff-test-" + UUID.randomUUID();
        users.saveAndFlush(UserAccount.builder().username(staff).role(UserRole.STAFF)
                .passwordHash(encoder.encode(PASSWORD)).build());
        String staffHandle = value(mvc.perform(post("/api/practice/runs").with(httpBasic(staff, PASSWORD))
                        .contentType(APPLICATION_JSON).content("{}")).andExpect(status().isCreated()), "$.handle");
        String adminHandle = allocate(null);
        try {
            for (String restricted : new String[]{"/api/users?practice=true", "/api/cat-intake/review?practice=true",
                    "/api/payments/outstanding?practice=true&month=2026-06", "/api/sensitive-economic-activity?practice=true",
                    "/api/cat-profile-options/manage?practice=true"}) {
                mvc.perform(get(restricted).with(httpBasic(staff, PASSWORD))
                                .header(HANDLE_HEADER, staffHandle))
                        .andExpect(status().isForbidden()).andExpect(jsonPath("$.error").value("Forbidden"));
                mvc.perform(practice(get(restricted), adminHandle)).andExpect(status().isOk());
            }
            mvc.perform(practice(get("/api/users?practice=true"), adminHandle))
                    .andExpect(status().isOk()).andExpect(jsonPath("$[*].username",
                            containsInAnyOrder("practice-admin", "practice-staff")));
            mvc.perform(practice(post("/api/users?practice=true"), adminHandle))
                    .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("PRACTICE_FORBIDDEN"));
            mvc.perform(practice(put("/api/transfer-rate?practice=true"), adminHandle))
                    .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("PRACTICE_FORBIDDEN"));
            mvc.perform(practice(post("/api/demo/reset?practice=true"), adminHandle))
                    .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("PRACTICE_FORBIDDEN"));

            String description = "Practice task " + UUID.randomUUID();
            String task = value(mvc.perform(post("/api/operations/tasks?practice=true").with(httpBasic(staff, PASSWORD))
                            .header(HANDLE_HEADER, staffHandle).contentType(APPLICATION_JSON)
                            .content("""
                                    {"description":"%s","dueDate":"2026-06-17"}
                                    """.formatted(description)))
                    .andExpect(status().isCreated()).andExpect(jsonPath("$.created.username").value("practice-staff")),
                    "$.id");
            mvc.perform(put("/api/operations/tasks/{id}/resolution?practice=true", task).with(httpBasic(staff, PASSWORD))
                            .header(HANDLE_HEADER, staffHandle).contentType(APPLICATION_JSON)
                            .content("{\"resolved\":true,\"revision\":0}"))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.bucket").value("RESOLVED"))
                    .andExpect(jsonPath("$.lastTransition.username").value("practice-staff"));
            mvc.perform(put("/api/operations/tasks/{id}/resolution?practice=true", task).with(httpBasic(staff, PASSWORD))
                            .header(HANDLE_HEADER, staffHandle).contentType(APPLICATION_JSON)
                            .content("{\"resolved\":false,\"revision\":1}"))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.bucket").value("UPCOMING"));
            mvc.perform(practice(get("/api/operations/tasks?practice=true"), adminHandle))
                    .andExpect(status().isOk()).andExpect(jsonPath("$").isEmpty());
            assertEquals(0, ordinary.queryForObject("SELECT COUNT(*) FROM operations_tasks WHERE description = ?",
                    Integer.class, description));
        } finally {
            mvc.perform(delete("/api/practice/runs/current").with(httpBasic(staff, PASSWORD))
                    .header(HANDLE_HEADER, staffHandle)).andExpect(status().isNoContent());
            mvc.perform(auth(delete("/api/practice/runs/current").header(HANDLE_HEADER, adminHandle)))
                    .andExpect(status().isNoContent());
        }
    }

    @Test
    void preparesTheSameIsolatedDeskForStaffAcrossRetries() throws Exception {
        String staff = "practice-fixture-test-" + UUID.randomUUID();
        users.saveAndFlush(UserAccount.builder().username(staff).role(UserRole.STAFF)
                .passwordHash(encoder.encode(PASSWORD)).build());
        var credentials = httpBasic(staff, PASSWORD);
        String path = SCENARIO_FIXTURE;
        String fixture = """
                {"referenceDate":"2026-06-15","scenario":"desk"}
                """;
        mvc.perform(post(path).with(credentials).contentType(APPLICATION_JSON).content(fixture))
                .andExpect(status().isGone());
        String handle = value(mvc.perform(post("/api/practice/runs").with(credentials))
                .andExpect(status().isCreated()), "$.handle");
        try {
            var prepared = mvc.perform(post(path + "?practice=true").with(credentials).header(HANDLE_HEADER, handle)
                            .contentType(APPLICATION_JSON).content(fixture))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.arrivalDate").value("2026-06-17"))
                    .andExpect(jsonPath("$.departureDate").value("2026-06-20"))
                    .andExpect(jsonPath("$.rateChangeDate").value("2026-06-25"));
            var expected = prepared.andReturn().getResponse().getContentAsString();
            mvc.perform(post(path + "?practice=true").with(credentials).header(HANDLE_HEADER, handle)
                            .contentType(APPLICATION_JSON).content(fixture))
                    .andExpect(status().isOk()).andExpect(content().json(expected));

            String stayId = value(prepared, "$.stayId");
            mvc.perform(get("/api/stays/{id}/detail?practice=true", stayId).with(credentials)
                            .header(HANDLE_HEADER, handle))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("RESERVED"))
                    .andExpect(jsonPath("$.numberOfNights").value(3));
            mvc.perform(get("/api/nightly-reference-rates/periods?practice=true").with(credentials)
                            .header(HANDLE_HEADER, handle))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(2));
            String task = value(prepared, "$.taskId");
            mvc.perform(get("/api/operations/tasks?practice=true").with(credentials).header(HANDLE_HEADER, handle))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.length()").value(2))
                    .andExpect(jsonPath("$[?(@.id == '%s')].created.username".formatted(task))
                            .value(containsInAnyOrder("practice-staff")));
            mvc.perform(get("/api/owners/search?practice=true").with(credentials).header(HANDLE_HEADER, handle)
                            .queryParam("q", "Lucía Benítez"))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(1));
            mvc.perform(auth(get("/api/owners/search").queryParam("q", "Lucía Benítez")))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(0));
            mvc.perform(fixture("reply").with(credentials).header(HANDLE_HEADER, handle))
                    .andExpect(status().isForbidden());
            var household = mvc.perform(fixture("family").with(credentials).header(HANDLE_HEADER, handle))
                    .andExpect(status().isOk());
            String catId = value(household, "$.catId");
            String secondCatId = value(household, "$.secondCatId");
            var vaccineDate = value(household, "$.vaccineDate");
            mvc.perform(fixture("family-second").with(credentials).header(HANDLE_HEADER, handle))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.catId").value(catId));
            mvc.perform(get("/api/cats/{id}?practice=true", catId).with(credentials).header(HANDLE_HEADER, handle))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.lastRabiesDate").value(vaccineDate));
            mvc.perform(get("/api/cats/{id}?practice=true", secondCatId).with(credentials).header(HANDLE_HEADER, handle))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.lastRabiesDate").isEmpty());
            mvc.perform(fixture("family-complete").with(credentials).header(HANDLE_HEADER, handle))
                    .andExpect(status().isOk());
            mvc.perform(get("/api/cats/{id}?practice=true", secondCatId).with(credentials).header(HANDLE_HEADER, handle))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.lastRabiesDate").value(vaccineDate));
        } finally {
            mvc.perform(delete("/api/practice/runs/current").with(credentials).header(HANDLE_HEADER, handle))
                    .andExpect(status().isNoContent());
        }
    }

    @Test
    void restoresPracticeFinanceWithoutAppendingDuplicatePayments() throws Exception {
        String handle = allocate(null);
        try {
            var initial = mvc.perform(practice(fixture("finance"), handle)).andExpect(status().isOk());
            String stayId = value(initial, "$.stayId");
            String historyStayId = value(initial, "$.historyStayId");
            mvc.perform(practice(get("/api/stays/{id}?practice=true", stayId), handle))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.firstPricePending").value(true))
                    .andExpect(jsonPath("$.payments").isEmpty());
            mvc.perform(practice(get("/api/stays/{id}?practice=true", historyStayId), handle))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.agreedAmount").value("18000"))
                    .andExpect(jsonPath("$.remainingAmount").value("11000"));

            var deposit = mvc.perform(practice(fixture("deposit"), handle)).andExpect(status().isOk());
            String depositAmount = value(deposit, "$.depositAmount");
            mvc.perform(practice(fixture("deposit"), handle))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.stayId").value(stayId));
            mvc.perform(practice(get("/api/stays/{id}?practice=true", stayId), handle))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.totalPaid").value(depositAmount))
                    .andExpect(jsonPath("$.payments.length()").value(1));

            var agreement = mvc.perform(practice(fixture("agreed"), handle)).andExpect(status().isOk());
            String agreedAmount = value(agreement, "$.agreedAmount");
            mvc.perform(practice(get("/api/stays/{id}?practice=true", stayId), handle))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.pricePending").value(false))
                    .andExpect(jsonPath("$.agreedAmount").value(agreedAmount));
            mvc.perform(practice(fixture("settled"), handle)).andExpect(status().isOk());
            mvc.perform(practice(fixture("settled"), handle))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.historyStayId").value(historyStayId));
            mvc.perform(practice(get("/api/stays/{id}?practice=true", stayId), handle))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.remainingAmount").value("0"))
                    .andExpect(jsonPath("$.payments.length()").value(2));
            mvc.perform(auth(get("/api/stays/{id}", stayId))).andExpect(status().isNotFound());
        } finally {
            mvc.perform(auth(delete("/api/practice/runs/current").header(HANDLE_HEADER, handle)))
                    .andExpect(status().isNoContent());
        }
    }

    @Test
    void restoresEachPracticeFamilyReviewWithPrivateEvidence() throws Exception {
        String handle = allocate(null);
        try {
            var reply = mvc.perform(practice(fixture("reply"), handle)).andExpect(status().isOk());
            String first = value(reply, "$.reviewId");
            String second = value(reply, "$.secondReviewId");
            String date = value(reply, "$.vaccineDate");
            var review = mvc.perform(practice(get("/api/cat-intake/review/{id}?practice=true", first), handle))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.proposed.lastRabiesDate").value(date));
            String photoId = value(review, "$.photos[0].id");
            mvc.perform(practice(get("/api/cat-intake/review/{id}/photos/{photoId}?practice=true", first, photoId),
                            handle))
                    .andExpect(status().isOk()).andExpect(content().contentType("image/jpeg"));
            mvc.perform(auth(get("/api/cat-intake/review/{id}/photos/{photoId}", first, photoId)))
                    .andExpect(status().isNotFound());

            mvc.perform(practice(fixture("reply"), handle))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.reviewId").value(first));
            mvc.perform(practice(get("/api/cat-intake/review?practice=true"), handle))
                    .andExpect(status().isOk()).andExpect(jsonPath("$[*].id").value(containsInAnyOrder(first, second)));
            mvc.perform(practice(fixture("review-second"), handle)).andExpect(status().isOk());
            mvc.perform(practice(get("/api/cat-intake/review?practice=true"), handle))
                    .andExpect(status().isOk()).andExpect(jsonPath("$[*].id").value(containsInAnyOrder(second)));
            mvc.perform(practice(fixture("family-complete"), handle)).andExpect(status().isOk());
            mvc.perform(practice(get("/api/cat-intake/review?practice=true"), handle))
                    .andExpect(status().isOk()).andExpect(jsonPath("$").isEmpty());
            mvc.perform(practice(get("/api/cats/{id}?practice=true", value(reply, "$.secondCatId")), handle))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.lastRabiesDate").value(date));
        } finally {
            mvc.perform(auth(delete("/api/practice/runs/current").header(HANDLE_HEADER, handle)))
                    .andExpect(status().isNoContent());
        }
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
        try (var lease = runs.acquire(new PracticeRuns.Owner(accountId, null), replacement);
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

    private MockHttpServletRequestBuilder fixture(String scenario) {
        return post(SCENARIO_FIXTURE + "?practice=true").contentType(APPLICATION_JSON).content("""
                {"referenceDate":"2026-06-15","scenario":"%s"}
                """.formatted(scenario));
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
