package com.allegaeon.catworld.security;

import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.AuthorityUtils;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class StaffLoginAuthenticationManagerTest {
    private static final Instant START = Instant.parse("2026-03-20T10:00:00Z");

    @Test
    void successAndAnExpiredWindowResetTheFailureCount() {
        var clock = new TestClock();
        var manager = new StaffLoginAuthenticationManager(request -> {
            if (!"correct".equals(request.getCredentials())) throw new BadCredentialsException("Invalid credentials");
            return UsernamePasswordAuthenticationToken.authenticated(request.getName(), null, AuthorityUtils.NO_AUTHORITIES);
        }, clock);

        recordFourFailures(manager, "staff");
        assertTrue(manager.authenticate(credentials("staff", "correct")).isAuthenticated());
        recordFourFailures(manager, "staff");
        clock.advance(Duration.ofMinutes(5));
        recordFourFailures(manager, "staff");
        assertEquals(300, assertThrows(StaffLoginRateLimitedException.class,
                () -> manager.authenticate(credentials("staff", "wrong"))).retryAfterSeconds());
    }

    @Test
    void onlyTheFailureAtTheFiveMinuteBoundaryAgesOut() {
        var clock = new TestClock();
        var manager = new StaffLoginAuthenticationManager(request -> {
            throw new BadCredentialsException("Invalid credentials");
        }, clock);
        var beforeBoundary = credentials("before-boundary", "wrong");
        var atBoundary = credentials("at-boundary", "wrong");

        assertThrows(BadCredentialsException.class, () -> manager.authenticate(beforeBoundary));
        assertThrows(BadCredentialsException.class, () -> manager.authenticate(atBoundary));
        clock.advance(Duration.ofMinutes(4));
        for (int failure = 0; failure < 3; failure++) {
            assertThrows(BadCredentialsException.class, () -> manager.authenticate(beforeBoundary));
            assertThrows(BadCredentialsException.class, () -> manager.authenticate(atBoundary));
        }

        clock.advance(Duration.ofMillis(59_999));
        assertEquals(300, assertThrows(StaffLoginRateLimitedException.class,
                () -> manager.authenticate(beforeBoundary)).retryAfterSeconds());

        clock.advance(Duration.ofMillis(1));
        assertThrows(BadCredentialsException.class, () -> manager.authenticate(atBoundary));
        clock.advance(Duration.ofMillis(1));
        assertEquals(300, assertThrows(StaffLoginRateLimitedException.class,
                () -> manager.authenticate(atBoundary)).retryAfterSeconds());
    }

    @Test
    void concurrentRequestsForOneNameCheckOnlyTheFirstFivePasswords() throws Exception {
        var checked = new AtomicInteger();
        var manager = new StaffLoginAuthenticationManager(request -> {
            checked.incrementAndGet();
            throw new BadCredentialsException("Invalid credentials");
        }, Clock.fixed(START, ZoneOffset.UTC));

        var start = new CountDownLatch(1);
        List<Future<Class<?>>> attempts = new ArrayList<>();
        try (var pool = Executors.newFixedThreadPool(10)) {
            for (int attempt = 0; attempt < 10; attempt++) {
                attempts.add(pool.submit(() -> {
                    assertTrue(start.await(5, TimeUnit.SECONDS));
                    return assertThrows(RuntimeException.class,
                            () -> manager.authenticate(credentials("staff", "wrong"))).getClass();
                }));
            }
            start.countDown();
            var limited = 0;
            for (var attempt : attempts) {
                var result = attempt.get(5, TimeUnit.SECONDS);
                if (result == StaffLoginRateLimitedException.class) limited++;
                else assertEquals(BadCredentialsException.class, result);
            }
            assertEquals(6, limited);
            assertEquals(5, checked.get());
        }
    }

    @Test
    void boundedTrackingKeepsAPausedNameAheadOfPartialFailures() {
        var manager = new StaffLoginAuthenticationManager(request -> {
            throw new BadCredentialsException("Invalid credentials");
        }, Clock.fixed(START, ZoneOffset.UTC));

        recordFourFailures(manager, "paused");
        assertThrows(StaffLoginRateLimitedException.class, () -> manager.authenticate(credentials("paused", "wrong")));
        recordFourFailures(manager, "partial");
        for (int index = 0; index < StaffLoginAuthenticationManager.MAX_TRACKED_NAMES - 1; index++) {
            var username = "fixture-" + index;
            assertThrows(BadCredentialsException.class, () -> manager.authenticate(credentials(username, "wrong")));
        }
        assertThrows(StaffLoginRateLimitedException.class, () -> manager.authenticate(credentials("paused", "wrong")));
        assertThrows(BadCredentialsException.class, () -> manager.authenticate(credentials("partial", "wrong")));
    }

    private static void recordFourFailures(StaffLoginAuthenticationManager manager, String username) {
        for (int failure = 0; failure < 4; failure++) {
            assertThrows(BadCredentialsException.class, () -> manager.authenticate(credentials(username, "wrong")));
        }
    }

    private static UsernamePasswordAuthenticationToken credentials(String username, String password) {
        return UsernamePasswordAuthenticationToken.unauthenticated(username, password);
    }

    private static final class TestClock extends Clock {
        private Instant now = START;

        void advance(Duration elapsed) {
            now = now.plus(elapsed);
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return Clock.fixed(now, zone);
        }

        @Override
        public Instant instant() {
            return now;
        }
    }
}
