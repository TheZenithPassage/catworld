package com.allegaeon.catworld.config;

import com.allegaeon.catworld.model.UserAccount;
import com.allegaeon.catworld.model.UserRole;
import com.allegaeon.catworld.repository.OwnerRepository;
import com.allegaeon.catworld.repository.StaffRememberedSessionRepository;
import com.allegaeon.catworld.repository.UserAccountRepository;
import com.allegaeon.catworld.security.DatabaseUserDetailsService;
import com.allegaeon.catworld.security.StaffSessionRequestFilter;
import com.allegaeon.catworld.security.StaffSessions;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mail.MailSendException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.support.TransactionTemplate;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.Base64;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "server.address=127.0.0.1",
        "spring.datasource.url=jdbc:h2:mem:catworld_staff_session_test;DB_CLOSE_DELAY=-1;MODE=MySQL",
        "server.servlet.session.cookie.name=STAFF_SESSION_TEST",
        "server.servlet.session.cookie.secure=true",
        "spring.mail.host=localhost",
        "catworld.recovery.admin-origin=https://admin.example.test",
        "catworld.recovery.mail-from=catworld@example.test"
})
@ActiveProfiles("test")
class StaffSessionsHttpTest {
    private static final String COOKIE_NAME = "STAFF_SESSION_TEST";
    private static final String REMEMBER_COOKIE = COOKIE_NAME + "_REMEMBER";
    private static final String SESSION = StaffSessions.PATH;
    private static final String CHANGE_PASSWORD = StaffSessions.PASSWORD_PATH;
    private static final String RECOVERY_EMAIL = StaffSessions.RECOVERY_EMAIL_PATH;
    private static final String VERIFY_EMAIL = StaffSessions.VERIFY_RECOVERY_EMAIL_PATH;
    private static final String REQUEST_RESET = StaffSessions.REQUEST_PASSWORD_RESET_PATH;
    private static final String CONFIRM_RESET = StaffSessions.CONFIRM_PASSWORD_RESET_PATH;
    private static final String ACCOUNT = StaffSessions.ACCOUNT_HEADER;
    private static final String CSRF = StaffSessions.CSRF_HEADER;
    private static final String PASSWORD = "fixture-password";
    private static final Instant START = Instant.parse("2026-03-20T10:00:00Z");
    private static final String OWNER = """
            {"fullName":"Session fixture","primaryPhone":"000"}
            """;

    @LocalServerPort
    private int port;
    @Autowired
    private UserAccountRepository accounts;
    @Autowired
    private OwnerRepository owners;
    @Autowired
    private PasswordEncoder passwords;
    @Autowired
    private JdbcTemplate jdbc;
    @Autowired
    private TransactionTemplate transactions;
    @Autowired
    private StaffRememberedSessionRepository rememberedSessions;
    @Autowired
    private StaffSessions staffSessions;
    @Autowired
    private DatabaseUserDetailsService accountDetails;
    @Autowired
    private SessionClock clock;
    @MockitoBean
    private JavaMailSender mail;

    private final HttpClient http = HttpClient.newHttpClient();

    @BeforeEach
    void resetClock() {
        clock.now().set(START);
    }

    @Test
    void rotatingCookieAndCsrfTokenProtectSignInDataWritesAndSignOut() throws Exception {
        var admin = createAccount(UserRole.ADMIN);
        var anonymous = send("GET", SESSION, null, null);
        assertEquals(200, anonymous.statusCode());
        assertNull(JsonPath.read(anonymous.body(), "$.user"));
        assertNull(accountRevision(anonymous));
        assertFalse(accessRevoked(anonymous));
        assertNull(idleRemainingMillis(anonymous));
        assertNull(idleTimeoutMillis(anonymous));
        assertEquals("no-store", header(anonymous, "Cache-Control"));
        var sessionCookie = sessionCookie(anonymous);
        var attributes = sessionCookie.toLowerCase(Locale.ROOT);
        assertTrue(attributes.contains("path=/api"));
        assertTrue(attributes.contains("httponly"));
        assertTrue(attributes.contains("secure"));
        assertTrue(attributes.contains("samesite=lax"));
        assertFalse(attributes.contains("domain="));
        assertFalse(attributes.contains("max-age="));
        var anonymousCookie = cookieValue(sessionCookie);
        var anonymousToken = csrf(anonymous);

        assertError(403, "CSRF_INVALID", send("POST", SESSION, anonymousCookie, login(admin, PASSWORD)));
        assertError(401, "Unauthorized", send("POST", SESSION, anonymousCookie, login(admin, "wrong"),
                CSRF, anonymousToken));

        var signedIn = send("POST", SESSION, anonymousCookie, login(admin, PASSWORD), CSRF, anonymousToken);
        assertEquals(200, signedIn.statusCode());
        var cookie = cookieValue(sessionCookie(signedIn));
        assertNotEquals(anonymousCookie, cookie);
        assertEquals(admin.getId().toString(), accountId(signedIn));
        var expectedRevision = accounts.findById(admin.getId()).orElseThrow().getUpdatedAt().toString();
        assertEquals(expectedRevision, accountRevision(signedIn));
        assertFalse(accessRevoked(signedIn));
        assertEquals(Duration.ofHours(1).toMillis(), idleRemainingMillis(signedIn));
        assertEquals(Duration.ofHours(1).toMillis(), idleTimeoutMillis(signedIn));
        var restored = send("GET", SESSION, cookie, null);
        assertEquals(admin.getId().toString(), accountId(restored));
        assertEquals(expectedRevision, accountRevision(restored));
        assertEquals(401, send("GET", "/api/owners", anonymousCookie, null, ACCOUNT,
                admin.getId().toString()).statusCode());

        var before = owners.count();
        var id = admin.getId().toString();
        var token = csrf(signedIn);
        assertError(403, "CSRF_INVALID", send("POST", "/api/owners", cookie, OWNER, ACCOUNT, id,
                CSRF, anonymousToken));
        assertError(401, "Unauthorized", send("POST", "/api/owners", cookie, OWNER, ACCOUNT, id,
                "Authorization", basic(admin)));
        assertEquals(before, owners.count());
        assertEquals(201, send("POST", "/api/owners", cookie, OWNER, ACCOUNT, id, CSRF, token).statusCode());
        assertEquals(before + 1, owners.count());

        assertError(403, "CSRF_INVALID", send("DELETE", SESSION, cookie, null, ACCOUNT, id));
        assertEquals(200, send("GET", "/api/owners", cookie, null, ACCOUNT, id).statusCode());
        var signedOut = send("DELETE", SESSION, cookie, null, ACCOUNT, id, CSRF, token);
        assertEquals(204, signedOut.statusCode());
        assertTrue(sessionCookie(signedOut).contains("Max-Age=0"));
        assertError(401, "Unauthorized", send("POST", "/api/owners", cookie, OWNER, ACCOUNT, id, CSRF, token));
        assertNull(JsonPath.read(send("GET", SESSION, cookie, null).body(), "$.user"));
    }

    @Test
    void otherTabsCannotReadWriteOrSignOutTheCurrentAccount() throws Exception {
        var administrator = createAccount(UserRole.ADMIN);
        var original = openSession(administrator);
        var staff = createAccount(UserRole.STAFF);
        assertError(409, "SESSION_ALREADY_ACTIVE", send("POST", SESSION, original.cookie(), login(staff, PASSWORD),
                CSRF, original.csrf()));
        assertEquals(administrator.getId().toString(), accountId(send("GET", SESSION, original.cookie(), null)));
        assertEquals(204, send("DELETE", SESSION, original.cookie(), null, ACCOUNT, original.id(),
                CSRF, original.csrf()).statusCode());
        var staffTab = openSession(staff);
        var before = owners.count();

        assertError(401, "Unauthorized", send("GET", "/api/owners", staffTab.cookie(), null));
        assertError(401, "Unauthorized", send("GET", "/api/owners", staffTab.cookie(), null, ACCOUNT, original.id()));
        assertError(401, "Unauthorized", send("POST", "/api/owners", staffTab.cookie(), OWNER,
                ACCOUNT, original.id(), CSRF, staffTab.csrf()));
        assertError(401, "Unauthorized", send("DELETE", SESSION, staffTab.cookie(), null,
                ACCOUNT, original.id(), CSRF, staffTab.csrf()));
        assertEquals(before, owners.count());

        assertEquals(200, send("GET", "/api/owners", staffTab.cookie(), null, ACCOUNT, staffTab.id()).statusCode());
        assertError(403, "Forbidden", send("GET", "/api/users", staffTab.cookie(), null, ACCOUNT, staffTab.id()));
    }

    @Test
    void browserAndBasicSharePasswordAttemptLimitsWithoutEndingExistingSessions() throws Exception {
        var staff = createAccount(UserRole.STAFF);
        var current = openSession(staff);
        var remembered = openSession(staff, true);
        var guest = send("GET", SESSION, null, null);
        var guestCookie = cookieValue(sessionCookie(guest));
        var guestToken = csrf(guest);
        var wrong = login(staff, "wrong");
        var alternateName = "  " + staff.getUsername().toUpperCase(Locale.ROOT) + "  ";
        var wrongBasic = basic(alternateName, "wrong");

        assertError(403, "CSRF_INVALID", send("POST", SESSION, guestCookie, wrong));
        for (int pair = 0; pair < 2; pair++) {
            assertError(401, "Unauthorized", send("POST", SESSION, guestCookie, wrong, CSRF, guestToken));
            assertError(401, "Unauthorized", send("GET", "/api/owners", null, null, "Authorization", wrongBasic));
        }
        assertThrottled("300", send("POST", SESSION, guestCookie, wrong, CSRF, guestToken));
        assertThrottled("300", send("GET", "/api/owners", null, null, "Authorization", basic(staff)));

        assertEquals(200, send("GET", "/api/owners", current.cookie(), null, ACCOUNT, current.id()).statusCode());
        assertEquals(remembered.id(), accountId(send("GET", SESSION, remembered.rememberCookie(), null)));
        var other = createAccount(UserRole.ADMIN);
        assertEquals(200, send("GET", "/api/owners", null, null, "Authorization", basic(other)).statusCode());

        clock.advance(Duration.ofMillis(298_100));
        assertThrottled("2", send("POST", SESSION, guestCookie, wrong, CSRF, guestToken));
        clock.advance(Duration.ofMillis(1_800));
        assertThrottled("1", send("GET", "/api/owners", null, null, "Authorization", wrongBasic));
        clock.advance(Duration.ofMillis(100));
        var signedIn = send("POST", SESSION, guestCookie, login(staff, PASSWORD), CSRF, guestToken);
        assertEquals(200, signedIn.statusCode());
        assertEquals(current.id(), accountId(signedIn));
    }

    @Test
    void disabledAndUnknownNamesReceiveTheSamePasswordFailureAndPauseResponses() throws Exception {
        var disabled = createAccount(UserRole.STAFF);
        transactions.executeWithoutResult(status ->
                accounts.updateEnabled(disabled.getId(), false, disabled.getUpdatedAt().plusSeconds(10)));
        var unknown = "unknown-" + UUID.randomUUID();
        var guest = send("GET", SESSION, null, null);
        var guestCookie = cookieValue(sessionCookie(guest));
        var guestToken = csrf(guest);

        for (int failure = 1; failure <= 5; failure++) {
            var disabledResult = send("POST", SESSION, guestCookie, login(disabled, PASSWORD), CSRF, guestToken);
            var unknownResult = send("POST", SESSION, guestCookie,
                    login(unknown, PASSWORD, false), CSRF, guestToken);
            assertEquals(disabledResult.body(), unknownResult.body());
            if (failure < 5) {
                assertError(401, "Unauthorized", disabledResult);
                assertError(401, "Unauthorized", unknownResult);
            } else {
                assertThrottled("300", disabledResult);
                assertThrottled("300", unknownResult);
            }
        }
    }

    @Test
    void simultaneousLoginsWithTheSameAnonymousCookieCannotReplaceEachOther() throws Exception {
        var admin = createAccount(UserRole.ADMIN);
        var staff = createAccount(UserRole.STAFF);
        var anonymous = send("GET", SESSION, null, null);
        var cookie = cookieValue(sessionCookie(anonymous));
        var token = csrf(anonymous);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var adminLogin = pool.submit(() -> send("POST", SESSION, cookie, login(admin, PASSWORD), CSRF, token));
            var staffLogin = pool.submit(() -> send("POST", SESSION, cookie, login(staff, PASSWORD), CSRF, token));
            var adminResponse = adminLogin.get(10, TimeUnit.SECONDS);
            var staffResponse = staffLogin.get(10, TimeUnit.SECONDS);
            var winner = adminResponse.statusCode() == 200 ? adminResponse : staffResponse;
            var loser = winner == adminResponse ? staffResponse : adminResponse;
            assertEquals(200, winner.statusCode(), winner.body());
            assertError(403, "CSRF_INVALID", loser);
            assertTrue(loser.headers().allValues("Set-Cookie").isEmpty());
            var restored = send("GET", SESSION, cookieValue(sessionCookie(winner)), null);
            assertEquals(accountId(winner), accountId(restored));
        }
    }

    @Test
    void backgroundReadsAndSessionChecksDoNotKeepAnOrdinarySessionAlive() throws Exception {
        var session = openSession(createAccount(UserRole.ADMIN));
        clock.advance(Duration.ofMinutes(40));
        assertEquals(200, send("GET", "/api/owners", session.cookie(), null, ACCOUNT, session.id()).statusCode());
        clock.advance(Duration.ofMinutes(50));
        assertEquals(200, send("GET", "/api/owners", session.cookie(), null, ACCOUNT, session.id(),
                StaffSessions.BACKGROUND_HEADER, "true").statusCode());
        var status = send("GET", SESSION, session.cookie(), null);
        assertEquals(session.id(), accountId(status));
        assertEquals(Duration.ofMinutes(10).toMillis(), idleRemainingMillis(status));

        clock.advance(Duration.ofMinutes(10));
        var expired = send("GET", SESSION, session.cookie(), null);
        assertNull(JsonPath.read(expired.body(), "$.user"));
        assertFalse(accessRevoked(expired));
        assertError(401, "Unauthorized", send("GET", "/api/owners", session.cookie(), null, ACCOUNT, session.id(),
                StaffSessions.BACKGROUND_HEADER, "true"));
    }

    @Test
    void quotePreviewCalculatesWithoutRenewingTheOrdinarySession() throws Exception {
        var session = openSession(createAccount(UserRole.ADMIN));
        var previewPath = "/api/stays/quote-preview";
        var quote = """
                {"startAt":"2026-03-21T10:00","endAt":"2026-03-23T10:00","catCount":2,"specialNightlyAmount":"53000"}
                """;

        clock.advance(Duration.ofMinutes(40));
        var before = owners.count();
        assertEquals(201, send("POST", "/api/owners", session.cookie(), OWNER, ACCOUNT, session.id(),
                CSRF, session.csrf(), StaffSessions.BACKGROUND_HEADER, "true").statusCode());
        assertEquals(before + 1, owners.count());
        assertEquals(Duration.ofHours(1).toMillis(), idleRemainingMillis(send("GET", SESSION, session.cookie(), null)));

        clock.advance(Duration.ofMinutes(50));
        assertError(401, "Unauthorized", send("POST", previewPath, null, quote));
        assertError(401, "Unauthorized", send("POST", previewPath, session.cookie(), quote,
                ACCOUNT, UUID.randomUUID().toString(), CSRF, session.csrf()));
        assertError(403, "CSRF_INVALID", send("POST", previewPath, session.cookie(), quote,
                ACCOUNT, session.id()));
        var preview = send("POST", previewPath, session.cookie(), quote, ACCOUNT, session.id(), CSRF, session.csrf());
        assertEquals(200, preview.statusCode(), preview.body());
        assertEquals("106000", JsonPath.read(preview.body(), "$.total"));
        assertEquals(Duration.ofMinutes(10).toMillis(), idleRemainingMillis(send("GET", SESSION, session.cookie(), null)));

        clock.advance(Duration.ofMinutes(10));
        assertError(401, "Unauthorized", send("POST", previewPath, session.cookie(), quote,
                ACCOUNT, session.id(), CSRF, session.csrf()));
    }

    @Test
    void explicitActivityRequiresTheCurrentBrowserSessionAccountAndCsrfToken() throws Exception {
        var admin = createAccount(UserRole.ADMIN);
        var session = openSession(admin);
        clock.advance(Duration.ofMinutes(55));

        assertError(401, "Unauthorized", send("PUT", SESSION, null, null));
        assertError(401, "Unauthorized", send("PUT", SESSION, null, null, "Authorization", basic(admin)));
        assertError(401, "Unauthorized", send("PUT", SESSION, session.cookie(), null,
                ACCOUNT, session.id(), CSRF, session.csrf(), "Authorization", basic(admin)));
        assertError(401, "Unauthorized", send("PUT", SESSION, session.cookie(), null, CSRF, session.csrf()));
        assertError(401, "Unauthorized", send("PUT", SESSION, session.cookie(), null,
                ACCOUNT, UUID.randomUUID().toString(), CSRF, session.csrf()));
        assertError(403, "CSRF_INVALID", send("PUT", SESSION, session.cookie(), null, ACCOUNT, session.id()));
        assertError(403, "CSRF_INVALID", send("PUT", SESSION, session.cookie(), null,
                ACCOUNT, session.id(), CSRF, "invalid"));
        assertEquals(Duration.ofMinutes(5).toMillis(), idleRemainingMillis(send("GET", SESSION, session.cookie(), null)));

        var renewed = send("PUT", SESSION, session.cookie(), null, ACCOUNT, session.id(), CSRF, session.csrf());
        assertEquals(200, renewed.statusCode(), renewed.body());
        assertEquals("no-store", header(renewed, "Cache-Control"));
        assertEquals(session.id(), accountId(renewed));
        assertEquals(session.accountRevision(), accountRevision(renewed));
        assertFalse(accessRevoked(renewed));
        assertEquals(Duration.ofHours(1).toMillis(), idleRemainingMillis(renewed));
        assertEquals(Duration.ofHours(1).toMillis(), idleTimeoutMillis(renewed));
        assertTrue(renewed.headers().allValues("Set-Cookie").isEmpty());

        clock.advance(Duration.ofMinutes(5));
        var status = send("GET", SESSION, session.cookie(), null);
        assertEquals(session.id(), accountId(status));
        assertEquals(Duration.ofMinutes(55).toMillis(), idleRemainingMillis(status));
        assertEquals(Duration.ofHours(1).toMillis(), idleTimeoutMillis(status));

        clock.advance(Duration.ofMinutes(55));
        assertError(401, "Unauthorized", send("PUT", SESSION, session.cookie(), null,
                ACCOUNT, session.id(), CSRF, csrf(renewed)));
        var locked = send("GET", SESSION, session.cookie(), null);
        assertNull(JsonPath.read(locked.body(), "$.user"));
        assertNull(accountRevision(locked));
        assertNull(idleRemainingMillis(locked));
        var signedIn = send("POST", SESSION, cookieValue(sessionCookie(locked)), login(admin, PASSWORD),
                CSRF, csrf(locked));
        assertEquals(session.id(), accountId(signedIn));
        assertEquals(session.accountRevision(), accountRevision(signedIn));
        assertEquals(Duration.ofHours(1).toMillis(), idleRemainingMillis(signedIn));
    }

    @Test
    void anOrdinaryRequestCompletingAtTheDeadlineDoesNotRenewTheSession() throws Exception {
        var admin = createAccount(UserRole.ADMIN);
        var request = new MockHttpServletRequest("GET", "/api/owners");
        request.addHeader(ACCOUNT, admin.getId().toString());
        var response = new MockHttpServletResponse();
        try {
            staffSessions.signIn(admin.getUsername(), PASSWORD, false, request, response);
            clock.advance(Duration.ofMinutes(59));

            var filter = new StaffSessionRequestFilter(staffSessions, accountDetails, clock);
            filter.doFilter(request, response, (incoming, outgoing) -> {
                assertTrue(staffSessions.isCurrent(request, admin.getId()));
                clock.advance(Duration.ofMinutes(1));
            });

            assertEquals(200, response.getStatus());
            assertFalse(staffSessions.isCurrent(request, admin.getId()));
        } finally {
            SecurityContextHolder.clearContext();
        }
    }

    @Test
    void overlappingRequestsRenewFromTheMostRecentActivityStart() throws Exception {
        var admin = createAccount(UserRole.ADMIN);
        var first = new MockHttpServletRequest("GET", "/api/owners");
        first.addHeader(ACCOUNT, admin.getId().toString());
        var firstResponse = new MockHttpServletResponse();
        try {
            staffSessions.signIn(admin.getUsername(), PASSWORD, false, first, firstResponse);
            var second = new MockHttpServletRequest("GET", "/api/owners");
            second.addHeader(ACCOUNT, admin.getId().toString());
            second.setSession(first.getSession(false));

            var filter = new StaffSessionRequestFilter(staffSessions, accountDetails, clock);
            clock.advance(Duration.ofMinutes(15));
            filter.doFilter(first, firstResponse, (incoming, outgoing) -> {
                clock.advance(Duration.ofMinutes(20));
                filter.doFilter(second, new MockHttpServletResponse(), (later, response) ->
                        clock.advance(Duration.ofMinutes(5)));
                clock.advance(Duration.ofMinutes(10));
            });

            assertEquals(Duration.ofMinutes(45).toMillis(), staffSessions.idleRemainingMillis(first));
            clock.advance(Duration.ofMinutes(45));
            assertFalse(staffSessions.isCurrent(first, admin.getId()));
        } finally {
            SecurityContextHolder.clearContext();
        }
    }

    @Test
    void rememberedSessionRestoresFromThePersistentCookieAndDoesNotExtendItsThirtyDays() throws Exception {
        var account = createAccount(UserRole.ADMIN);
        var original = openSession(account, true);
        var stored = rememberedSessions.findAll().stream()
                .filter(session -> session.getAccount().getId().equals(account.getId())).findFirst().orElseThrow();
        assertEquals(START.plus(Duration.ofDays(30)), stored.getExpiresAt());
        assertEquals(11, START.atZone(clock.getZone()).getHour());
        assertEquals(12, stored.getExpiresAt().atZone(clock.getZone()).getHour());
        assertNotEquals(original.rememberCookie().substring(REMEMBER_COOKIE.length() + 1), stored.getTokenHash());

        clock.advance(Duration.ofDays(29));
        var restored = send("GET", SESSION, original.rememberCookie(), null);
        assertEquals(200, restored.statusCode(), restored.body());
        assertEquals(original.id(), accountId(restored));
        assertEquals(original.accountRevision(), accountRevision(restored));
        assertNull(idleRemainingMillis(restored));
        assertNull(idleTimeoutMillis(restored));
        assertTrue(restored.headers().allValues("Set-Cookie").stream()
                .noneMatch(cookie -> cookie.startsWith(REMEMBER_COOKIE + "=")));
        var restoredCookie = cookieValue(sessionCookie(restored)) + "; " + original.rememberCookie();
        assertError(401, "Unauthorized", send("PUT", SESSION, original.rememberCookie(), null,
                ACCOUNT, original.id(), CSRF, csrf(restored)));
        var activity = send("PUT", SESSION, restoredCookie, null, ACCOUNT, original.id(), CSRF, csrf(restored));
        assertEquals(200, activity.statusCode(), activity.body());
        assertEquals(original.id(), accountId(activity));
        assertNull(idleRemainingMillis(activity));
        assertNull(idleTimeoutMillis(activity));
        assertTrue(activity.headers().allValues("Set-Cookie").isEmpty());
        assertError(403, "CSRF_INVALID", send("POST", "/api/owners", restoredCookie, OWNER,
                ACCOUNT, original.id(), CSRF, original.csrf()));
        assertEquals(201, send("POST", "/api/owners", restoredCookie, OWNER,
                ACCOUNT, original.id(), CSRF, csrf(restored)).statusCode());

        clock.advance(Duration.ofDays(1));
        assertError(401, "Unauthorized", send("GET", "/api/owners", restoredCookie, null,
                ACCOUNT, original.id()));
        assertNull(JsonPath.read(send("GET", SESSION, original.rememberCookie(), null).body(), "$.user"));
    }

    @Test
    void signOutAfterRestorationRevokesAllSessionsBackedByTheRememberedCookie() throws Exception {
        var original = openSession(createAccount(UserRole.ADMIN), true);
        clock.advance(Duration.ofHours(2));
        var restored = send("GET", SESSION, original.rememberCookie(), null);
        assertEquals(original.id(), accountId(restored));
        var restoredCookies = cookieValue(sessionCookie(restored)) + "; " + original.rememberCookie();
        var signedOut = send("DELETE", SESSION, restoredCookies, null, ACCOUNT, original.id(), CSRF, csrf(restored));
        assertEquals(204, signedOut.statusCode());
        assertTrue(cookieHeader(signedOut, REMEMBER_COOKIE).contains("Max-Age=0"));
        assertError(401, "Unauthorized", send("GET", "/api/owners", original.cookie(), null, ACCOUNT, original.id()));
        assertNull(JsonPath.read(send("GET", SESSION, original.rememberCookie(), null).body(), "$.user"));
    }

    @ParameterizedTest
    @EnumSource(AccountChange.class)
    void accountChangesRevokeExistingSessions(AccountChange change) throws Exception {
        var administrator = createAccount(UserRole.ADMIN);
        var ordinary = openSession(administrator);
        var open = openSession(administrator, true);
        var updatedAt = administrator.getUpdatedAt().plusSeconds(10);
        switch (change) {
            case DEMOTE -> transactions.executeWithoutResult(status ->
                    accounts.updateRole(administrator.getId(), UserRole.STAFF, updatedAt));
            case DISABLE -> transactions.executeWithoutResult(status ->
                    accounts.updateEnabled(administrator.getId(), false, updatedAt));
            case REENABLE -> {
                transactions.executeWithoutResult(status ->
                        accounts.updateEnabled(administrator.getId(), false, updatedAt));
                transactions.executeWithoutResult(status ->
                        accounts.updateEnabled(administrator.getId(), true, updatedAt.plusSeconds(10)));
            }
            case CHANGE_PASSWORD -> jdbc.update("update user_accounts set password_hash = ? where username = ?",
                    passwords.encode("changed-fixture-password"), administrator.getUsername());
            case REUSE_NAME -> {
                accounts.deleteById(administrator.getId());
                createAccount(administrator.getUsername(), UserRole.ADMIN);
            }
        }

        if (change == AccountChange.REENABLE) {
            clock.advance(Duration.ofHours(1));
        }
        var revoked = send("GET", SESSION, ordinary.cookie(), null);
        assertEquals(200, revoked.statusCode(), revoked.body());
        assertNull(JsonPath.read(revoked.body(), "$.user"));
        assertNull(accountRevision(revoked));
        assertTrue(accessRevoked(revoked));
        assertFalse(accessRevoked(send("GET", SESSION, ordinary.cookie(), null)));

        assertError(401, "Unauthorized", send("GET", "/api/owners", open.cookie(), null, ACCOUNT, open.id()));
        assertNull(JsonPath.read(send("GET", SESSION, open.cookie(), null).body(), "$.user"));
        assertNull(JsonPath.read(send("GET", SESSION, open.rememberCookie(), null).body(), "$.user"));
        if (change == AccountChange.REENABLE) {
            var reopened = openSession(administrator);
            assertEquals(open.id(), reopened.id());
            assertNotEquals(open.accountRevision(), reopened.accountRevision());
        }
    }

    @Test
    void resetRequestDisclosesNoAccountStateAndOneConfirmationRevokesOnlyThatAccount() throws Exception {
        var staff = createAccount(UserRole.STAFF);
        var configured = openSession(staff, true);
        var ordinary = openSession(staff);
        var other = openSession(createAccount(UserRole.ADMIN), true);
        var pendingOnly = createAccount(UserRole.STAFF);
        var pendingSession = openSession(pendingOnly);
        var disabled = createAccount(UserRole.STAFF);
        var disabledSession = openSession(disabled);
        var addresses = new String[]{"recover@example.test", "pending@example.test", "disabled@example.test"};
        assertEquals(200, requestEmail(configured, addresses[0]).statusCode());
        assertEquals(200, requestEmail(pendingSession, addresses[1]).statusCode());
        assertEquals(200, requestEmail(disabledSession, addresses[2]).statusCode());
        var verificationMail = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(mail, times(3)).send(verificationMail.capture());
        var firstLink = deliveredLink(verificationMail.getAllValues().getFirst(), addresses[0]);
        var disabledLink = deliveredLink(verificationMail.getAllValues().getLast(), addresses[2]);
        assertEquals(204, send("POST", VERIFY_EMAIL, null, verification(firstLink)).statusCode());
        assertEquals(204, send("POST", VERIFY_EMAIL, null, verification(disabledLink)).statusCode());
        transactions.executeWithoutResult(status -> accounts.updateEnabled(disabled.getId(), false, disabled.getUpdatedAt().plusSeconds(10)));
        clearInvocations(mail);

        for (String username : new String[]{"unknown-fixture", pendingOnly.getUsername(), disabled.getUsername(), staff.getUsername()}) {
            var response = send("POST", REQUEST_RESET, null, resetRequest(username));
            assertEquals(202, response.statusCode());
            assertEquals("", response.body());
            assertEquals("no-store", header(response, "Cache-Control"));
            assertTrue(response.headers().allValues("Set-Cookie").isEmpty());
        }
        var resetMail = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(mail, timeout(3000)).send(resetMail.capture());
        var link = resetLink(resetMail.getValue(), addresses[0]);
        var beforeReset = accounts.findById(staff.getId()).orElseThrow();
        assertEquals(staff.getPasswordHash(), beforeReset.getPasswordHash());
        assertEquals(configured.accountRevision(), beforeReset.getUpdatedAt().toString());
        var rejected = send("POST", CONFIRM_RESET, null, resetPassword(link, "short"));
        assertEquals(400, rejected.statusCode());
        assertEquals("PASSWORD_TOO_SHORT", JsonPath.read(rejected.body(), "$.password"));

        var newPassword = "  nueva frase de recepción  ";
        try (var concurrent = Executors.newFixedThreadPool(2)) {
            var first = concurrent.submit(() -> send("POST", CONFIRM_RESET, null, resetPassword(link, newPassword)));
            var second = concurrent.submit(() -> send("POST", CONFIRM_RESET, null, resetPassword(link, newPassword)));
            var results = java.util.stream.Stream.of(first.get(8, TimeUnit.SECONDS), second.get(8, TimeUnit.SECONDS))
                    .map(HttpResponse::statusCode).sorted().toList();
            assertEquals(java.util.List.of(204, 400), results);
        }
        assertNull(JsonPath.read(send("GET", SESSION, configured.rememberCookie(), null).body(), "$.user"));
        assertTrue(accessRevoked(send("GET", SESSION, ordinary.cookie(), null)));
        assertEquals(other.id(), accountId(send("GET", SESSION, other.rememberCookie(), null)));
        var visitor = send("GET", SESSION, null, null);
        var cookie = cookieValue(sessionCookie(visitor));
        assertError(401, "Unauthorized", send("POST", SESSION, cookie, login(staff, PASSWORD), CSRF, csrf(visitor)));
        var signedInAfterReset = send("POST", SESSION, cookie, login(staff, newPassword), CSRF, csrf(visitor));
        assertEquals(staff.getId().toString(), accountId(signedInAfterReset));
        var newRevision = accountRevision(signedInAfterReset);
        assertEquals(accounts.findById(staff.getId()).orElseThrow().getUpdatedAt().toString(), newRevision);
        assertNotEquals(configured.accountRevision(), newRevision);
    }

    @Test
    void resetRequestDoesNotRetryFailedMailOrChangeEitherPassword() throws Exception {
        var first = createAccount(UserRole.STAFF);
        var second = createAccount(UserRole.STAFF);
        var firstAddress = "failed-reset@example.test";
        var secondAddress = "next-reset@example.test";
        assertEquals(200, requestEmail(openSession(first), firstAddress).statusCode());
        assertEquals(200, requestEmail(openSession(second), secondAddress).statusCode());
        var verification = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(mail, times(2)).send(verification.capture());
        assertEquals(204, send("POST", VERIFY_EMAIL, null,
                verification(deliveredLink(verification.getAllValues().getFirst(), firstAddress))).statusCode());
        assertEquals(204, send("POST", VERIFY_EMAIL, null,
                verification(deliveredLink(verification.getAllValues().getLast(), secondAddress))).statusCode());
        clearInvocations(mail);
        doThrow(new MailSendException("Synthetic timeout")).when(mail).send(any(SimpleMailMessage.class));

        assertEquals(202, send("POST", REQUEST_RESET, null, resetRequest(first.getUsername())).statusCode());
        assertEquals(202, send("POST", REQUEST_RESET, null, resetRequest(first.getUsername())).statusCode());
        assertEquals(202, send("POST", REQUEST_RESET, null, resetRequest(second.getUsername())).statusCode());
        var attempted = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(mail, timeout(3000).times(2)).send(attempted.capture());
        assertArrayEquals(new String[]{firstAddress}, attempted.getAllValues().getFirst().getTo());
        assertArrayEquals(new String[]{secondAddress}, attempted.getAllValues().getLast().getTo());
        assertEquals(first.getPasswordHash(), accounts.findById(first.getId()).orElseThrow().getPasswordHash());
        assertEquals(second.getPasswordHash(), accounts.findById(second.getId()).orElseThrow().getPasswordHash());
    }

    @Test
    void resetLinksExpireAndAreInvalidatedWhenTheVerifiedEmailChanges() throws Exception {
        var staff = createAccount(UserRole.STAFF);
        var session = openSession(staff);
        var firstAddress = "original-reset@example.test";
        var secondAddress = "replacement-reset@example.test";
        assertEquals(200, requestEmail(session, firstAddress).statusCode());
        var delivery = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(mail).send(delivery.capture());
        assertEquals(204, send("POST", VERIFY_EMAIL, null, verification(deliveredLink(delivery.getValue(), firstAddress))).statusCode());
        clearInvocations(mail);

        assertEquals(202, send("POST", REQUEST_RESET, null, resetRequest(staff.getUsername())).statusCode());
        var firstReset = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(mail, timeout(3000)).send(firstReset.capture());
        var expired = resetLink(firstReset.getValue(), firstAddress);
        clock.advance(Duration.ofMinutes(20));
        var newPassword = "updated reset fixture password";
        assertError(400, "PASSWORD_RESET_LINK_INVALID", send("POST", CONFIRM_RESET, null, resetPassword(expired, newPassword)));
        clearInvocations(mail);

        assertEquals(202, send("POST", REQUEST_RESET, null, resetRequest(staff.getUsername())).statusCode());
        var beforeChange = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(mail, timeout(3000)).send(beforeChange.capture());
        var obsolete = resetLink(beforeChange.getValue(), firstAddress);
        clearInvocations(mail);
        assertEquals(200, requestEmail(session, secondAddress).statusCode());
        var secondVerification = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(mail).send(secondVerification.capture());
        assertEquals(204, send("POST", VERIFY_EMAIL, null, verification(deliveredLink(secondVerification.getValue(), secondAddress))).statusCode());
        assertError(400, "PASSWORD_RESET_LINK_INVALID", send("POST", CONFIRM_RESET, null, resetPassword(obsolete, newPassword)));
        assertEquals(staff.getPasswordHash(), accounts.findById(staff.getId()).orElseThrow().getPasswordHash());
    }

    @Test
    void recoveryEmailRequiresFreshProofAndRemainsPendingUntilTheLinkIsConfirmed() throws Exception {
        var administrator = createAccount(UserRole.ADMIN);
        var session = openSession(administrator, true);
        var addresses = new String[]{"fixture@example.test", "updated@example.test"};
        assertError(401, "Unauthorized", send("GET", RECOVERY_EMAIL, null, null, "Authorization", basic(administrator)));
        var initial = send("GET", RECOVERY_EMAIL, session.cookie(), null, ACCOUNT, session.id());
        assertEquals(200, initial.statusCode());
        assertTrue(JsonPath.<Boolean>read(initial.body(), "$.available"));
        assertNull(JsonPath.read(initial.body(), "$.address.verifiedEmail"));

        var incorrect = send("POST", RECOVERY_EMAIL, session.cookie(), recoveryEmail(addresses[0], "wrong"),
                ACCOUNT, session.id(), CSRF, session.csrf());
        assertEquals(400, incorrect.statusCode());
        assertEquals("CURRENT_PASSWORD_INCORRECT", JsonPath.read(incorrect.body(), "$.currentPassword"));
        verifyNoInteractions(mail);

        var issued = send("POST", RECOVERY_EMAIL, session.cookie(), recoveryEmail(addresses[0], PASSWORD),
                ACCOUNT, session.id(), CSRF, session.csrf());
        assertEquals(200, issued.statusCode(), issued.body());
        assertEquals(addresses[0], JsonPath.read(issued.body(), "$.address.pendingEmail"));
        assertNull(JsonPath.read(issued.body(), "$.address.verifiedEmail"));
        var delivered = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(mail).send(delivered.capture());
        var uri = deliveredLink(delivered.getValue(), addresses[0]);
        assertFalse(issued.body().contains(uri.getFragment()));
        assertEquals(204, send("POST", VERIFY_EMAIL, null, verification(uri)).statusCode());
        assertError(400, "RECOVERY_EMAIL_LINK_INVALID", send("POST", VERIFY_EMAIL, null, verification(uri)));
        var verified = send("GET", RECOVERY_EMAIL, session.cookie(), null, ACCOUNT, session.id());
        assertEquals(addresses[0], JsonPath.read(verified.body(), "$.address.verifiedEmail"));
        assertNull(JsonPath.read(verified.body(), "$.address.pendingEmail"));
        assertEquals(administrator.getPasswordHash(), accounts.findById(administrator.getId()).orElseThrow().getPasswordHash());

        var tooSoon = send("POST", RECOVERY_EMAIL, session.cookie(), recoveryEmail(addresses[1], PASSWORD),
                ACCOUNT, session.id(), CSRF, session.csrf());
        assertError(429, "RECOVERY_EMAIL_COOLDOWN", tooSoon);
        assertEquals("60", header(tooSoon, "Retry-After"));
        clock.advance(Duration.ofMinutes(1));
        var replacement = send("POST", RECOVERY_EMAIL, session.cookie(), recoveryEmail(addresses[1], PASSWORD),
                ACCOUNT, session.id(), CSRF, session.csrf());
        assertEquals(addresses[0], JsonPath.read(replacement.body(), "$.address.verifiedEmail"));
        assertEquals(addresses[1], JsonPath.read(replacement.body(), "$.address.pendingEmail"));
        var messages = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(mail, times(2)).send(messages.capture());
        var replacementLink = deliveredLink(messages.getAllValues().getLast(), addresses[1]);

        var nextPassword = "private new fixture password";
        assertEquals(204, send("POST", CHANGE_PASSWORD, session.cookie(), passwordChange(PASSWORD, nextPassword, nextPassword),
                ACCOUNT, session.id(), CSRF, session.csrf()).statusCode());
        assertError(400, "RECOVERY_EMAIL_LINK_INVALID", send("POST", VERIFY_EMAIL, null, verification(replacementLink)));
    }

    @Test
    void uncertainEmailDeliveryDoesNotVerifyTheAddressOrSendAgainOnStatusRead() throws Exception {
        var staff = createAccount(UserRole.STAFF);
        var session = openSession(staff);
        doThrow(new MailSendException("Synthetic timeout")).when(mail).send(any(SimpleMailMessage.class));
        var request = send("POST", RECOVERY_EMAIL, session.cookie(), recoveryEmail("uncertain@example.test", PASSWORD),
                ACCOUNT, session.id(), CSRF, session.csrf());
        assertError(502, "RECOVERY_MAIL_UNCONFIRMED", request);
        var visible = send("GET", RECOVERY_EMAIL, session.cookie(), null, ACCOUNT, session.id());
        assertEquals("uncertain@example.test", JsonPath.read(visible.body(), "$.address.pendingEmail"));
        assertNull(JsonPath.read(visible.body(), "$.address.verifiedEmail"));
        var delivery = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(mail).send(delivery.capture());
        var link = deliveredLink(delivery.getValue(), "uncertain@example.test");
        clock.advance(Duration.ofMinutes(20));
        assertError(400, "RECOVERY_EMAIL_LINK_INVALID", send("POST", VERIFY_EMAIL, null, verification(link)));
    }

    @Test
    void changingOwnPasswordRequiresCurrentProofAndRevokesOnlyThatAccountsAccess() throws Exception {
        var staff = createAccount(UserRole.STAFF);
        var original = openSession(staff, true);
        var remembered = openSession(staff, true);
        var ordinary = openSession(staff);
        var other = openSession(createAccount(UserRole.STAFF), true);
        var cookies = original.cookie() + "; " + original.rememberCookie();
        var newPassword = "  después cuidamos a la gata  ";
        var correct = passwordChange(PASSWORD, newPassword, newPassword);

        assertError(401, "Unauthorized", send("POST", CHANGE_PASSWORD, null, correct, "Authorization", basic(staff)));
        assertError(401, "Unauthorized", send("POST", CHANGE_PASSWORD, cookies, correct, ACCOUNT, other.id(),
                CSRF, original.csrf()));
        assertError(403, "CSRF_INVALID", send("POST", CHANGE_PASSWORD, cookies, correct, ACCOUNT, original.id()));
        var invalidNew = send("POST", CHANGE_PASSWORD, cookies, passwordChange(PASSWORD, "short", "short"),
                ACCOUNT, original.id(), CSRF, original.csrf());
        assertEquals(400, invalidNew.statusCode());
        assertEquals("PASSWORD_TOO_SHORT", JsonPath.read(invalidNew.body(), "$.password"));
        var mismatch = send("POST", CHANGE_PASSWORD, cookies, passwordChange(PASSWORD, newPassword, "different"),
                ACCOUNT, original.id(), CSRF, original.csrf());
        assertEquals(400, mismatch.statusCode());
        assertEquals("PASSWORDS_DO_NOT_MATCH", JsonPath.read(mismatch.body(), "$.confirmation"));
        var wrong = send("POST", CHANGE_PASSWORD, cookies, passwordChange("wrong", newPassword, newPassword),
                ACCOUNT, original.id(), CSRF, original.csrf());
        assertEquals(400, wrong.statusCode());
        assertEquals("CURRENT_PASSWORD_INCORRECT", JsonPath.read(wrong.body(), "$.currentPassword"));
        assertEquals(staff.getPasswordHash(), accounts.findById(staff.getId()).orElseThrow().getPasswordHash());
        assertEquals(ordinary.id(), accountId(send("GET", SESSION, ordinary.cookie(), null)));

        var changed = send("POST", CHANGE_PASSWORD, cookies, correct, ACCOUNT, original.id(), CSRF, original.csrf());
        assertEquals(204, changed.statusCode(), changed.body());
        assertTrue(cookieHeader(changed, REMEMBER_COOKIE).contains("Max-Age=0"));
        assertNull(JsonPath.read(send("GET", SESSION, original.cookie(), null).body(), "$.user"));
        assertNull(JsonPath.read(send("GET", SESSION, remembered.rememberCookie(), null).body(), "$.user"));
        assertTrue(accessRevoked(send("GET", SESSION, ordinary.cookie(), null)));
        assertEquals(other.id(), accountId(send("GET", SESSION, other.rememberCookie(), null)));

        var anonymous = send("GET", SESSION, null, null);
        var anonymousCookie = cookieValue(sessionCookie(anonymous));
        assertError(401, "Unauthorized", send("POST", SESSION, anonymousCookie, login(staff, PASSWORD),
                CSRF, csrf(anonymous)));
        var reopened = send("POST", SESSION, anonymousCookie, login(staff, newPassword), CSRF, csrf(anonymous));
        assertEquals(200, reopened.statusCode(), reopened.body());
        assertEquals(staff.getId().toString(), accountId(reopened));
    }

    @Test
    void passwordChangeAndSignInShareTheSameAttemptPause() throws Exception {
        var staff = createAccount(UserRole.STAFF);
        var original = openSession(staff);
        var anonymous = send("GET", SESSION, null, null);
        var anonymousCookie = cookieValue(sessionCookie(anonymous));
        for (int attempt = 0; attempt < 4; attempt++) {
            assertError(401, "Unauthorized", send("POST", SESSION, anonymousCookie, login(staff, "wrong"),
                    CSRF, csrf(anonymous)));
        }

        var newPassword = "cuidado de gata tranquila";
        var wrong = send("POST", CHANGE_PASSWORD, original.cookie(), passwordChange("wrong", newPassword, newPassword),
                ACCOUNT, original.id(), CSRF, original.csrf());
        assertThrottled("300", wrong);
        clock.advance(Duration.ofSeconds(30));
        var paused = send("POST", CHANGE_PASSWORD, original.cookie(), passwordChange(PASSWORD, newPassword, newPassword),
                ACCOUNT, original.id(), CSRF, original.csrf());
        assertThrottled("270", paused);
        assertEquals(staff.getPasswordHash(), accounts.findById(staff.getId()).orElseThrow().getPasswordHash());
        assertEquals(original.id(), accountId(send("GET", SESSION, original.cookie(), null)));
    }

    @Test
    void basicRemainsStatelessAndIntakeAndPracticeKeepTheirGuards() throws Exception {
        var admin = createAccount(UserRole.ADMIN);
        var basicRequest = send("GET", "/api/owners", null, null, "Authorization", basic(admin));
        assertEquals(200, basicRequest.statusCode());
        assertTrue(basicRequest.headers().allValues("Set-Cookie").isEmpty());
        assertEquals(401, send("GET", "/api/owners", null, null).statusCode());

        var session = openSession(admin, true);
        var intake = send("GET", "/api/intake/request", session.rememberCookie(), null);
        assertEquals(404, intake.statusCode());
        assertTrue(intake.headers().allValues("Set-Cookie").isEmpty());
        var preview = send("POST", "/api/intake/photo-preview", session.rememberCookie(), null);
        assertEquals(404, preview.statusCode());
        assertTrue(preview.headers().allValues("Set-Cookie").isEmpty());
        assertError(401, "Unauthorized", send("GET", "/api/practice/status", session.rememberCookie(),
                null, ACCOUNT, session.id()));
        var before = owners.count();
        var practice = send("POST", "/api/owners?practice=true", session.cookie() + "; " + session.rememberCookie(), OWNER,
                ACCOUNT, session.id(), CSRF, session.csrf());
        assertEquals(410, practice.statusCode());
        assertEquals("PRACTICE_EXPIRED", JsonPath.read(practice.body(), "$.code"));
        assertEquals(before, owners.count());
    }

    private SignedIn openSession(UserAccount account) throws Exception {
        return openSession(account, false);
    }

    private SignedIn openSession(UserAccount account, boolean remember) throws Exception {
        var anonymous = send("GET", SESSION, null, null);
        var signIn = send("POST", SESSION, cookieValue(sessionCookie(anonymous)), login(account, PASSWORD, remember),
                CSRF, csrf(anonymous));
        assertEquals(200, signIn.statusCode(), signIn.body());
        String rememberedCookie = null;
        if (remember) {
            assertNull(idleRemainingMillis(signIn));
            var issued = cookieHeader(signIn, REMEMBER_COOKIE);
            assertTrue(issued.contains("Max-Age=2592000"));
            assertTrue(issued.contains("HttpOnly"));
            rememberedCookie = cookieValue(issued);
        }
        return new SignedIn(cookieValue(sessionCookie(signIn)), csrf(signIn), accountId(signIn),
                rememberedCookie, accountRevision(signIn));
    }

    private HttpResponse<String> send(String method, String path, String cookie, String body, String... headers)
            throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path));
        if (cookie != null) {
            request.header("Cookie", cookie);
        }
        if (headers.length > 0) {
            request.headers(headers);
        }
        var publisher = HttpRequest.BodyPublishers.noBody();
        if (body != null) {
            request.header("Content-Type", "application/json");
            publisher = HttpRequest.BodyPublishers.ofString(body);
        }
        return http.send(request.method(method, publisher).build(), HttpResponse.BodyHandlers.ofString());
    }

    private UserAccount createAccount(UserRole role) {
        return createAccount("session-" + UUID.randomUUID(), role);
    }

    private UserAccount createAccount(String username, UserRole role) {
        return accounts.saveAndFlush(UserAccount.builder().username(username)
                .passwordHash(passwords.encode(PASSWORD)).role(role).build());
    }

    private static String login(UserAccount account, String password) {
        return login(account, password, false);
    }

    private static String login(UserAccount account, String password, boolean remember) {
        return login(account.getUsername(), password, remember);
    }

    private static String login(String username, String password, boolean remember) {
        return """
                {"username":"%s","password":"%s","rememberMe":%s}
                """.formatted(username, password, remember);
    }

    private static String passwordChange(String current, String password, String confirmation) {
        return """
                {"currentPassword":"%s","password":"%s","confirmation":"%s"}
                """.formatted(current, password, confirmation);
    }

    private static String recoveryEmail(String email, String currentPassword) {
        return """
                {"email":"%s","currentPassword":"%s","language":"en"}
                """.formatted(email, currentPassword);
    }

    private static URI deliveredLink(SimpleMailMessage message, String address) {
        return deliveredLink(message, address, "/login/verify-recovery-email");
    }

    private static URI resetLink(SimpleMailMessage message, String address) {
        return deliveredLink(message, address, "/login/reset-password");
    }

    private static URI deliveredLink(SimpleMailMessage message, String address, String path) {
        assertArrayEquals(new String[]{address}, message.getTo());
        var link = URI.create(message.getText().lines().filter(line -> line.startsWith("https://")).findFirst().orElseThrow());
        assertEquals("admin.example.test", link.getHost());
        assertEquals(path, link.getPath());
        assertNull(link.getQuery());
        assertEquals(43, link.getFragment().length());
        return link;
    }

    private static String verification(URI link) {
        return "{\"token\":\"" + link.getFragment() + "\"}";
    }

    private HttpResponse<String> requestEmail(SignedIn session, String address) throws Exception {
        return send("POST", RECOVERY_EMAIL, session.cookie(), recoveryEmail(address, PASSWORD),
                ACCOUNT, session.id(), CSRF, session.csrf());
    }

    private static String resetRequest(String username) {
        return "{\"username\":\"" + username + "\",\"language\":\"en\"}";
    }

    private static String resetPassword(URI link, String password) {
        return """
                {"token":"%s","password":"%s","confirmation":"%s"}
                """.formatted(link.getFragment(), password, password);
    }

    private static String basic(UserAccount account) {
        return basic(account.getUsername(), PASSWORD);
    }

    private static String basic(String username, String password) {
        return "Basic " + Base64.getEncoder().encodeToString(
                (username + ":" + password).getBytes(StandardCharsets.UTF_8));
    }

    private static String header(HttpResponse<?> response, String name) {
        return response.headers().firstValue(name).orElseThrow();
    }

    private static String sessionCookie(HttpResponse<?> response) {
        return cookieHeader(response, COOKIE_NAME);
    }

    private static String cookieHeader(HttpResponse<?> response, String name) {
        return response.headers().allValues("Set-Cookie").stream()
                .filter(cookie -> cookie.startsWith(name + "="))
                .findFirst().orElseThrow();
    }

    private static String cookieValue(String setCookie) {
        return setCookie.substring(0, setCookie.indexOf(';'));
    }

    private static String csrf(HttpResponse<String> response) {
        return JsonPath.read(response.body(), "$.csrfToken");
    }

    private static String accountId(HttpResponse<String> response) {
        return JsonPath.read(response.body(), "$.user.accountId");
    }

    private static String accountRevision(HttpResponse<String> response) {
        return JsonPath.read(response.body(), "$.accountRevision");
    }

    private static boolean accessRevoked(HttpResponse<String> response) {
        return JsonPath.read(response.body(), "$.accessRevoked");
    }

    private static Long idleRemainingMillis(HttpResponse<String> response) {
        Number value = JsonPath.read(response.body(), "$.idleRemainingMillis");
        return value == null ? null : value.longValue();
    }

    private static Long idleTimeoutMillis(HttpResponse<String> response) {
        Number value = JsonPath.read(response.body(), "$.idleTimeoutMillis");
        return value == null ? null : value.longValue();
    }

    private static void assertError(int status, String code, HttpResponse<String> response) {
        assertEquals(status, response.statusCode(), response.body());
        assertEquals(code, JsonPath.read(response.body(), "$.error"));
    }

    private static void assertThrottled(String retryAfter, HttpResponse<String> response) {
        assertError(429, "SIGN_IN_THROTTLED", response);
        assertEquals(retryAfter, header(response, "Retry-After"));
        assertEquals("no-store", header(response, "Cache-Control"));
        assertTrue(response.headers().allValues("Set-Cookie").isEmpty());
    }

    record SignedIn(String cookie, String csrf, String id, String rememberCookie, String accountRevision) {}

    enum AccountChange { DEMOTE, DISABLE, REENABLE, CHANGE_PASSWORD, REUSE_NAME }

    @TestConfiguration
    static class TestClockConfig {
        @Bean
        @Primary
        SessionClock sessionClock() {
            return new SessionClock(new AtomicReference<>(START), ZoneId.of("Europe/Madrid"));
        }
    }

    static final class SessionClock extends Clock {
        private final AtomicReference<Instant> now;
        private final ZoneId zone;

        SessionClock(AtomicReference<Instant> now, ZoneId zone) {
            this.now = now;
            this.zone = zone;
        }

        AtomicReference<Instant> now() {
            return now;
        }

        void advance(Duration duration) {
            now.updateAndGet(instant -> instant.plus(duration));
        }

        @Override
        public ZoneId getZone() {
            return zone;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return new SessionClock(now, zone);
        }

        @Override
        public Instant instant() {
            return now.get();
        }
    }
}
