package com.allegaeon.catworld.config;

import com.allegaeon.catworld.security.DemoRequestFilter;
import com.allegaeon.catworld.security.StaffSessions;
import com.allegaeon.catworld.service.DemoActivityService;
import com.jayway.jsonpath.JsonPath;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {
        "catworld.demo.enabled=true",
        "catworld.public-site.enabled=true",
        "spring.datasource.url=jdbc:h2:mem:catworld_demo_test;DB_CLOSE_DELAY=-1;MODE=MySQL",
        "catworld.security.username=demo",
        "catworld.security.password=internal-demo-password"
})
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class DemoSecurityTest {
    private static final String GENERATION_HEADER = "X-CatWorld-Demo-Generation";

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private Clock clock;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private DemoActivityService demoActivity;

    @Autowired
    private StaffSessions staffSessions;

    @BeforeAll
    void applyDemoMigrations() {
        new ResourceDatabasePopulator(new ClassPathResource("db/demo/V32_1__add_demo_reset_controls.sql"),
                new ClassPathResource("db/demo/R__demo_activity.sql")).execute(jdbc.getDataSource());
    }

    @BeforeEach
    void clearActivity() {
        when(clock.instant()).thenReturn(Instant.parse("2026-11-25T22:00:00Z"));
        when(clock.getZone()).thenReturn(ZoneId.of("America/Argentina/Buenos_Aires"));
        jdbc.update("""
                UPDATE demo_activity
                SET generation = ?, pending_writes = 0, last_changed_at = NULL, photo_uploads = 0
                WHERE id = 1
                """, "45a8adf6-01b7-4da1-aa84-91f57426d242");
        jdbc.update("""
                UPDATE demo_reset_state
                SET queued_at = NULL, accepted_at = NULL, quota_day = NULL, accepted_count = 0
                WHERE id = 1
                """);
        jdbc.update("DELETE FROM demo_reset_ip_usage");
        jdbc.update("DELETE FROM user_accounts WHERE username IN ('demo-staff', 'another-admin')");
    }

    @Test
    void browserSessionEndpointIsUnavailableInTheDemo() throws Exception {
        var fixtureResponse = new MockHttpServletResponse();
        try {
            staffSessions.signIn("demo", "internal-demo-password", true,
                    new MockHttpServletRequest(), fixtureResponse);
        } finally {
            SecurityContextHolder.clearContext();
        }
        String cookieName = "CATWORLD_SESSION_REMEMBER";
        String setCookie = fixtureResponse.getHeaders(HttpHeaders.SET_COOKIE).stream()
                .filter(cookie -> cookie.startsWith(cookieName + "=")).findFirst().orElseThrow();
        var remembered = new Cookie(cookieName, setCookie.substring(cookieName.length() + 1, setCookie.indexOf(';')));

        mockMvc.perform(get("/api/auth/session").cookie(remembered))
                .andExpect(status().isUnauthorized())
                .andExpect(result -> assertNull(result.getRequest().getSession(false)));
        mockMvc.perform(put("/api/auth/session").cookie(remembered)
                        .with(httpBasic("demo", "internal-demo-password")))
                .andExpect(status().isForbidden())
                .andExpect(result -> assertNull(result.getRequest().getSession(false)));
        for (String endpoint : new String[]{StaffSessions.RECOVERY_EMAIL_PATH, StaffSessions.VERIFY_RECOVERY_EMAIL_PATH,
                StaffSessions.REQUEST_PASSWORD_RESET_PATH, StaffSessions.CONFIRM_PASSWORD_RESET_PATH}) {
            mockMvc.perform(post(endpoint).cookie(remembered).with(httpBasic("demo", "internal-demo-password"))
                            .contentType(MediaType.APPLICATION_JSON).content("{}"))
                    .andExpect(status().isForbidden());
        }
        mockMvc.perform(get("/api/owners").cookie(remembered))
                .andExpect(status().isUnauthorized())
                .andExpect(result -> assertNull(result.getRequest().getSession(false)));
        mockMvc.perform(post("/api/auth/login").cookie(remembered).with(httpBasic("demo", "internal-demo-password")))
                .andExpect(status().isOk())
                .andExpect(header().exists(GENERATION_HEADER))
                .andExpect(result -> assertNull(result.getRequest().getSession(false)));
    }

    @Test
    void demoPasswordEntryKeepsItsOwnAuthenticationPolicy() throws Exception {
        for (int failure = 0; failure < 6; failure++) {
            mockMvc.perform(post("/api/auth/login").with(httpBasic("demo", "wrong-fixture-password")))
                    .andExpect(status().isUnauthorized())
                    .andExpect(header().doesNotExist(HttpHeaders.RETRY_AFTER));
        }
        login();
    }

    @Test
    void practiceIsDisabledWithoutItsOwnCredentialsAndMarkedWritesDoNotReachDemo() throws Exception {
        mockMvc.perform(get("/api/practice/status").with(httpBasic("demo", "internal-demo-password")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.enabled").value(false));
        mockMvc.perform(post("/api/practice/runs").with(httpBasic("demo", "internal-demo-password"))
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.code").value("PRACTICE_UNAVAILABLE"));
        mockMvc.perform(post("/api/owners?practice=true").with(httpBasic("demo", "internal-demo-password"))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"fullName\":\"Unrouted\",\"primaryPhone\":\"000\"}"))
                .andExpect(status().isGone()).andExpect(jsonPath("$.code").value("PRACTICE_EXPIRED"));
        assertEquals(0, pendingWrites());
        assertNull(lastActivity());
    }

    @Test
    void demoAdminCannotAccessThePublicSiteEditorEvenWhenEnabled() throws Exception {
        String generation = login();
        mockMvc.perform(get("/api/admin/public-site").with(httpBasic("demo", "internal-demo-password")))
                .andExpect(status().isNotFound());
        mockMvc.perform(put("/api/admin/public-site/text").with(httpBasic("demo", "internal-demo-password"))
                        .header(GENERATION_HEADER, generation).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"descriptor":"Demo","introduction":"Demo",
                                 "placeTitle":"Demo","placeDescription":"Demo"}
                                """))
                .andExpect(status().isNotFound());
    }

    @Test
    void adminCanCreateAnAccountThatCanSignInButStaffCannotManageAccounts() throws Exception {
        String generation = login();

        mockMvc.perform(post("/api/users")
                        .with(httpBasic("demo", "internal-demo-password"))
                        .header(GENERATION_HEADER, generation)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"username":"demo-staff","password":"staff-fixture-password","role":"STAFF"}
                                """))
                .andExpect(status().isCreated());
        assertNotNull(lastActivity());
        assertEquals(0, pendingWrites());

        mockMvc.perform(post("/api/auth/login").with(httpBasic("demo-staff", "staff-fixture-password")))
                .andExpect(status().isOk())
                .andExpect(header().string(GENERATION_HEADER, generation))
                .andExpect(jsonPath("$.role").value("STAFF"));
        mockMvc.perform(get("/api/owners").with(httpBasic("demo-staff", "staff-fixture-password")))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/users").with(httpBasic("demo-staff", "staff-fixture-password")))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/demo/status").with(httpBasic("demo-staff", "staff-fixture-password")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hasAdditionalAccounts").value(true));
    }

    @Test
    void sharedAccountCannotBeChangedEvenByAnotherAdmin() throws Exception {
        String generation = login();
        mockMvc.perform(post("/api/users")
                        .with(httpBasic("demo", "internal-demo-password"))
                        .header(GENERATION_HEADER, generation)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"username":"another-admin","password":"admin-fixture-password","role":"ADMIN"}
                                """))
                .andExpect(status().isCreated());
        jdbc.update("UPDATE demo_activity SET last_changed_at = NULL WHERE id = 1");
        UUID sharedId = jdbc.queryForObject("SELECT id FROM user_accounts WHERE username = 'demo'", UUID.class);

        mockMvc.perform(patch("/api/users/{id}/role", sharedId)
                        .with(httpBasic("another-admin", "admin-fixture-password"))
                        .header(GENERATION_HEADER, generation)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"role\":\"STAFF\"}"))
                .andExpect(status().isForbidden());
        mockMvc.perform(patch("/api/users/{id}/enabled", sharedId)
                        .with(httpBasic("another-admin", "admin-fixture-password"))
                        .header(GENERATION_HEADER, generation)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"enabled\":false}"))
                .andExpect(status().isForbidden());
        mockMvc.perform(delete("/api/users/{id}", sharedId)
                        .with(httpBasic("another-admin", "admin-fixture-password"))
                        .header(GENERATION_HEADER, generation))
                .andExpect(status().isForbidden());
        assertNull(lastActivity());
        assertEquals(0, pendingWrites());
    }

    @Test
    void resetSkipsCleanDataAndCountsOnlyAcceptedRequests() throws Exception {
        mockMvc.perform(get("/api/demo/status")).andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/demo/reset").with(httpBasic("demo", "internal-demo-password")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hasAdditionalAccounts").value(false))
                .andExpect(jsonPath("$.resetState").value("CLEAN"))
                .andExpect(jsonPath("$.nextScheduledCheckAt").value("2026-11-25T23:00:00Z"))
                .andExpect(jsonPath("$.refreshAfterMs").value(3_600_000));

        jdbc.update("UPDATE demo_activity SET pending_writes = 1 WHERE id = 1");
        mockMvc.perform(post("/api/demo/reset").with(httpBasic("demo", "internal-demo-password")))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.resetState").value("QUEUED"));
        mockMvc.perform(post("/api/demo/reset").with(httpBasic("demo", "internal-demo-password")))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.resetState").value("QUEUED"));
        assertNull(lastActivity());
        assertEquals(1, pendingWrites());
        assertEquals(1,
                jdbc.queryForObject("SELECT accepted_count FROM demo_reset_state WHERE id = 1", Integer.class));

        jdbc.update("UPDATE demo_reset_state SET queued_at = NULL WHERE id = 1");
        mockMvc.perform(post("/api/demo/reset").with(httpBasic("demo", "internal-demo-password")))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.resetState").value("COOLDOWN"))
                .andExpect(jsonPath("$.resetAvailableAt").value("2026-11-25T22:02:00Z"))
                .andExpect(jsonPath("$.refreshAfterMs").value(120_000));
    }

    @Test
    void statusRefreshChecksTheHourlyBoundaryWhenItPrecedesCooldownExpiry() throws Exception {
        when(clock.instant()).thenReturn(Instant.parse("2026-11-25T22:59:30.125Z"));
        jdbc.update("UPDATE demo_activity SET pending_writes = 1 WHERE id = 1");
        jdbc.update("UPDATE demo_reset_state SET accepted_at = TIMESTAMP '2026-11-25 22:58:30' WHERE id = 1");

        mockMvc.perform(get("/api/demo/status").with(httpBasic("demo", "internal-demo-password")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.resetState").value("COOLDOWN"))
                .andExpect(jsonPath("$.nextScheduledCheckAt").value("2026-11-25T23:00:00Z"))
                .andExpect(jsonPath("$.resetAvailableAt").value("2026-11-25T23:00:30Z"))
                .andExpect(jsonPath("$.refreshAfterMs").value(29_875));
    }

    @Test
    void madridMidnightResetsIpQuota() throws Exception {
        jdbc.update("UPDATE demo_activity SET last_changed_at = CURRENT_TIMESTAMP WHERE id = 1");
        jdbc.update("UPDATE demo_reset_state SET quota_day = DATE '2026-11-25', accepted_count = 3 WHERE id = 1");
        jdbc.update("INSERT INTO demo_reset_ip_usage (client_ip, accepted_count) VALUES ('192.0.2.1', 3)");

        mockMvc.perform(post("/api/demo/reset").with(httpBasic("demo", "internal-demo-password"))
                        .header("X-CatWorld-Demo-Client-IP", "192.0.2.1"))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.resetState").value("LIMIT_REACHED"))
                .andExpect(jsonPath("$.resetAvailableAt").value("2026-11-25T23:00:00Z"))
                .andExpect(jsonPath("$.refreshAfterMs").value(3_600_000));

        mockMvc.perform(get("/api/demo/status").with(httpBasic("demo", "internal-demo-password"))
                        .header("X-CatWorld-Demo-Client-IP", "192.0.2.2"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.resetState").value("AVAILABLE"));
        jdbc.update("UPDATE demo_reset_state SET accepted_count = 6 WHERE id = 1");
        mockMvc.perform(post("/api/demo/reset").with(httpBasic("demo", "internal-demo-password"))
                        .header("X-CatWorld-Demo-Client-IP", "192.0.2.2"))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.resetState").value("LIMIT_REACHED"));

        when(clock.instant()).thenReturn(Instant.parse("2026-11-25T23:00:00Z"));
        mockMvc.perform(post("/api/demo/reset").with(httpBasic("demo", "internal-demo-password"))
                        .header("X-CatWorld-Demo-Client-IP", "192.0.2.1"))
                .andExpect(status().isAccepted());
        assertEquals(1,
                jdbc.queryForObject("SELECT accepted_count FROM demo_reset_state WHERE id = 1", Integer.class));
    }

    @Test
    void exhaustedPhotoQuotaAllowsCreatingCatsWithoutPhotos() throws Exception {
        String generation = login();
        mockMvc.perform(post("/api/owners").with(httpBasic("demo", "internal-demo-password"))
                        .header(GENERATION_HEADER, generation)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fullName":"Demo Cat Owner","primaryPhone":"123456789"}
                                """))
                .andExpect(status().isCreated());
        UUID ownerId = jdbc.queryForObject("SELECT id FROM owners WHERE full_name = 'Demo Cat Owner'", UUID.class);
        var cat = new MockMultipartFile("cat", "cat.json", MediaType.APPLICATION_JSON_VALUE, """
                {"name":"Demo Cat","birthYear":2020,"sex":"MALE","ownerId":"%s",
                 "expectedUpdatedAt":"2026-11-25T22:00:00Z"}
                """.formatted(ownerId).getBytes(StandardCharsets.UTF_8));
        jdbc.update("UPDATE demo_activity SET photo_uploads = 32 WHERE id = 1");

        mockMvc.perform(multipart("/api/cats").file(cat)
                        .with(httpBasic("demo", "internal-demo-password"))
                        .header(GENERATION_HEADER, generation))
                .andExpect(status().isCreated());
        UUID catId = jdbc.queryForObject("SELECT id FROM cats WHERE name = 'Demo Cat'", UUID.class);
        var photo = new MockMultipartFile("photo", "profile.jpg", "image/jpeg", new byte[]{1});
        var galleryPhoto = new MockMultipartFile("informationalPhotos", "gallery.jpg", "image/jpeg", new byte[]{2});
        mockMvc.perform(multipart("/api/cats").file(cat).file(galleryPhoto)
                        .with(httpBasic("demo", "internal-demo-password"))
                        .header(GENERATION_HEADER, generation))
                .andExpect(status().isTooManyRequests());
        mockMvc.perform(multipart(HttpMethod.PUT, "/api/cats/{id}", catId).file(cat).file(photo)
                        .with(httpBasic("demo", "internal-demo-password"))
                        .header(GENERATION_HEADER, generation))
                .andExpect(status().isTooManyRequests());
        mockMvc.perform(multipart("/api/cats/{id}/informational-photos", catId).file(photo)
                        .with(httpBasic("demo", "internal-demo-password"))
                        .header(GENERATION_HEADER, generation))
                .andExpect(status().isTooManyRequests());
        assertEquals(32, photoUploads());
    }

    @Test
    void photoQuotaOnlyCountsNonemptyUploadsAndStopsProcessingAtTheLimit() throws Exception {
        String generation = login();
        jdbc.update("UPDATE demo_activity SET photo_uploads = 31 WHERE id = 1");

        mockMvc.perform(multipart("/api/cats/photo-preview")
                        .file(new MockMultipartFile("photo", "empty.jpg", "image/jpeg", new byte[0]))
                        .with(httpBasic("demo", "internal-demo-password"))
                        .header(GENERATION_HEADER, generation))
                .andExpect(status().isBadRequest());
        assertEquals(31, photoUploads());

        MockMultipartFile invalidPhoto = new MockMultipartFile("photo", "invalid.jpg", "image/jpeg", new byte[]{1});
        mockMvc.perform(multipart("/api/cats/photo-preview").file(invalidPhoto)
                        .with(httpBasic("demo", "internal-demo-password"))
                        .header(GENERATION_HEADER, generation))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("CAT_PHOTO_UNSUPPORTED_FORMAT"));
        mockMvc.perform(multipart("/api/cats/photo-preview").file(invalidPhoto)
                        .with(httpBasic("demo", "internal-demo-password"))
                        .accept(MediaType.IMAGE_JPEG)
                        .header(GENERATION_HEADER, generation))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("DEMO_PHOTO_UPLOAD_LIMIT_REACHED"));
        assertEquals(32, photoUploads());
        assertNull(lastActivity());
        assertEquals(0, pendingWrites());
        mockMvc.perform(get("/api/demo/status").with(httpBasic("demo", "internal-demo-password")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.resetState").value("AVAILABLE"));
    }

    @Test
    void successfulHouseholdSubmissionRecordsDemoActivityWithoutAGenerationHeader() throws Exception {
        var invite = issueHouseholdLink();

        mockMvc.perform(get("/api/intake/request").header(HttpHeaders.AUTHORIZATION, invite.authorization()))
                .andExpect(status().isOk());
        mockMvc.perform(multipart("/api/intake/submissions").file(submissionPart("{\"cats\":[]}"))
                        .header(HttpHeaders.AUTHORIZATION, invite.authorization()))
                .andExpect(status().isBadRequest());
        assertNull(lastActivity());
        assertEquals(0, pendingWrites());

        jdbc.update("UPDATE demo_activity SET photo_uploads = 32 WHERE id = 1");
        var change = submissionPart("""
                {"cats":[{"catId":"%s","fields":{"careInstructions":"Offer food separately"}}]}
                """.formatted(invite.catId()));
        mockMvc.perform(multipart("/api/intake/submissions").file(change)
                        .header(HttpHeaders.AUTHORIZATION, invite.authorization()))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/intake/request").header(HttpHeaders.AUTHORIZATION, invite.authorization()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.cats[0].proposedFields.careInstructions").value("Offer food separately"));
        assertNotNull(lastActivity());
        assertEquals(0, pendingWrites());
        assertEquals(32, photoUploads());
    }

    @Test
    void householdPhotoPreviewAndSubmissionShareTheDemoQuota() throws Exception {
        var invite = issueHouseholdLink();
        jdbc.update("UPDATE demo_activity SET photo_uploads = 30 WHERE id = 1");
        var emptyPhoto = new MockMultipartFile("photo", "empty.jpg", "image/jpeg", new byte[0]);
        var invalidPhoto = new MockMultipartFile("photo", "invalid.jpg", "image/jpeg", new byte[]{1});
        mockMvc.perform(multipart("/api/intake/photo-preview").file(invalidPhoto)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + "a".repeat(43)))
                .andExpect(status().isNotFound());
        mockMvc.perform(multipart("/api/intake/photo-preview").file(emptyPhoto)
                        .header(HttpHeaders.AUTHORIZATION, invite.authorization()))
                .andExpect(status().isBadRequest());
        assertEquals(30, photoUploads());

        mockMvc.perform(multipart("/api/intake/photo-preview").file(invalidPhoto)
                        .header(HttpHeaders.AUTHORIZATION, invite.authorization()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("CAT_PHOTO_UNSUPPORTED_FORMAT"));
        assertEquals(31, photoUploads());

        var change = submissionPart("""
                {"cats":[{"catId":"%s","photoKeys":["evidence1","evidence2"]}]}
                """.formatted(invite.catId()));
        var first = new MockMultipartFile("evidence1", "first.jpg", "image/jpeg", new byte[]{1});
        var second = new MockMultipartFile("evidence2", "second.jpg", "image/jpeg", new byte[]{2});
        mockMvc.perform(multipart("/api/intake/submissions").file(change).file(first).file(second)
                        .header(HttpHeaders.AUTHORIZATION, invite.authorization()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("CAT_PHOTO_UNSUPPORTED_FORMAT"));
        assertEquals(32, photoUploads());

        mockMvc.perform(multipart("/api/intake/submissions").file(change).file(first).file(second)
                        .header(HttpHeaders.AUTHORIZATION, invite.authorization()))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("DEMO_PHOTO_UPLOAD_LIMIT_REACHED"));
        mockMvc.perform(multipart("/api/intake/photo-preview").file(invalidPhoto)
                        .header(HttpHeaders.AUTHORIZATION, invite.authorization()).accept(MediaType.IMAGE_JPEG))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("DEMO_PHOTO_UPLOAD_LIMIT_REACHED"));
        assertEquals(32, photoUploads());
        assertNull(lastActivity());
        assertEquals(0, pendingWrites());
    }

    @Test
    void onlySuccessfulCurrentGenerationWritesDelayAnHourlyReset() throws Exception {
        String generation = login();
        assertNull(lastActivity());
        assertEquals(0, pendingWrites());

        var stayPath = "/api/stays/" + UUID.randomUUID();
        var filter = new DemoRequestFilter(demoActivity);
        for (String previewPath : List.of(stayPath + "/pending-price-preview", "/api/stays/quote-preview",
                stayPath + "/first-price-preview")) {
            var preview = new MockHttpServletRequest("POST", previewPath);
            var response = new MockHttpServletResponse();
            filter.doFilter(preview, response, (request, result) -> assertEquals(0, pendingWrites()));
            assertEquals(200, response.getStatus());
            assertNull(lastActivity());
        }

        mockMvc.perform(post("/api/owners").with(httpBasic("demo", "internal-demo-password"))
                        .header(GENERATION_HEADER, "stale"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("DEMO_RELOAD_REQUIRED"));
        mockMvc.perform(post("/api/owners").with(httpBasic("demo", "internal-demo-password"))
                        .header(GENERATION_HEADER, generation)
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isBadRequest());
        assertNull(lastActivity());

        mockMvc.perform(post("/api/owners").with(httpBasic("demo", "internal-demo-password"))
                        .header(GENERATION_HEADER, generation)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fullName":"Demo Visitor","primaryPhone":"123456789"}
                                """))
                .andExpect(status().isCreated());
        assertNotNull(lastActivity());
        assertEquals(0, pendingWrites());
    }

    @Test
    void interruptedWriteLeavesDurableMarkerForTheResetProcess() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/owners");
        request.addHeader(GENERATION_HEADER, login());
        DemoRequestFilter filter = new DemoRequestFilter(demoActivity);
        assertThrows(ServletException.class, () -> filter.doFilter(request, new MockHttpServletResponse(),
                (incoming, response) -> { throw new ServletException("Interruption after a possible commit"); }));
        assertNull(lastActivity());
        assertEquals(1, pendingWrites());
    }

    @Test
    void loginUsesTheCurrentWorkspaceGeneration() throws Exception {
        assertEquals("45a8adf6-01b7-4da1-aa84-91f57426d242", login());
        jdbc.update("UPDATE demo_activity SET generation = ? WHERE id = 1", "331fcb6c-9ad4-402a-8f05-4638ce208b04");
        assertEquals("331fcb6c-9ad4-402a-8f05-4638ce208b04", login());
    }

    @Test
    void removedAccountWithStaleGenerationReceivesReloadRequiredOnlyWhenWriting() throws Exception {
        String generation = login();
        jdbc.update("UPDATE demo_activity SET generation = ? WHERE id = 1",
                "331fcb6c-9ad4-402a-8f05-4638ce208b04");
        var removedAccount = httpBasic("removed-account", "old-password");

        mockMvc.perform(post("/api/auth/login").with(removedAccount).header(GENERATION_HEADER, generation))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/owners").with(removedAccount).header(GENERATION_HEADER, generation))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/owners").with(removedAccount))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/owners").with(removedAccount).header(GENERATION_HEADER, generation))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("DEMO_RELOAD_REQUIRED"));
        assertNull(lastActivity());
        assertEquals(0, pendingWrites());
    }

    private String login() throws Exception {
        return mockMvc.perform(post("/api/auth/login").with(httpBasic("demo", "internal-demo-password")))
                .andExpect(status().isOk())
                .andExpect(header().exists(GENERATION_HEADER))
                .andReturn().getResponse().getHeader(GENERATION_HEADER);
    }

    private HouseholdLink issueHouseholdLink() throws Exception {
        when(clock.getZone()).thenReturn(ZoneId.of("Europe/Madrid"));
        String generation = login();
        String ownerResponse = mockMvc.perform(post("/api/owners").with(httpBasic("demo", "internal-demo-password"))
                        .header(GENERATION_HEADER, generation)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fullName":"Demo Household Owner","primaryPhone":"123456789"}
                                """))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String ownerId = JsonPath.read(ownerResponse, "$.id");
        var cat = new MockMultipartFile("cat", "cat.json", MediaType.APPLICATION_JSON_VALUE, """
                {"name":"Demo Household Cat","birthYear":2020,"sex":"MALE","ownerId":"%s"}
                """.formatted(ownerId).getBytes(StandardCharsets.UTF_8));
        String catResponse = mockMvc.perform(multipart("/api/cats").file(cat)
                        .with(httpBasic("demo", "internal-demo-password")).header(GENERATION_HEADER, generation))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String catId = JsonPath.read(catResponse, "$.id");
        String invitation = mockMvc.perform(post("/api/cat-intake/invitations")
                        .with(httpBasic("demo", "internal-demo-password")).header(GENERATION_HEADER, generation)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"ownerId":"%s","allowNewCats":false,"requests":[
                                  {"catId":"%s","fields":["careInstructions","lastRabiesDate","vaccineEvidence"]}
                                ]}
                                """.formatted(ownerId, catId)))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String url = JsonPath.read(invitation, "$.url");
        jdbc.update("UPDATE demo_activity SET last_changed_at = NULL WHERE id = 1");
        return new HouseholdLink(catId, "Bearer " + URI.create(url).getFragment().substring(6));
    }

    private MockMultipartFile submissionPart(String json) {
        return new MockMultipartFile("submission", "submission.json", MediaType.APPLICATION_JSON_VALUE,
                json.getBytes(StandardCharsets.UTF_8));
    }

    private record HouseholdLink(String catId, String authorization) {}

    private Object lastActivity() {
        return jdbc.queryForObject("SELECT last_changed_at FROM demo_activity WHERE id = 1", Object.class);
    }

    private int pendingWrites() {
        return jdbc.queryForObject("SELECT pending_writes FROM demo_activity WHERE id = 1", Integer.class);
    }

    private int photoUploads() {
        return jdbc.queryForObject("SELECT photo_uploads FROM demo_activity WHERE id = 1", Integer.class);
    }

}
