package com.allegaeon.catworld.security;

import org.springframework.security.authentication.AccountStatusException;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.IntStream;

/** Limits password authentication in a single private administration instance. */
public final class StaffLoginAuthenticationManager implements AuthenticationManager {
    private static final int MAX_FAILURES = 5;
    static final int MAX_TRACKED_NAMES = 4_096;
    private static final Duration WINDOW = Duration.ofMinutes(5);
    private static final Duration PAUSE = Duration.ofMinutes(5);

    private final AuthenticationManager delegate;
    private final Clock clock;
    private final Map<String, FailedAttempts> failures = new LinkedHashMap<>();
    private final List<Object> authenticationLocks = IntStream.range(0, 64)
            .mapToObj(index -> new Object()).toList();

    public StaffLoginAuthenticationManager(AuthenticationManager delegate, Clock clock) {
        this.delegate = delegate;
        this.clock = clock;
    }

    @Override
    public Authentication authenticate(Authentication authentication) {
        if (!(authentication instanceof UsernamePasswordAuthenticationToken)) {
            return delegate.authenticate(authentication);
        }
        var key = SessionDigest.sha256(DatabaseUserDetailsService.normalizeUsername(authentication.getName()));
        var lock = authenticationLocks.get(Math.floorMod(key.hashCode(), authenticationLocks.size()));
        synchronized (lock) {
            var now = clock.instant();
            var previous = currentFailures(key, now);
            if (previous != null && previous.paused()) {
                var remaining = Duration.between(now, previous.expiresAt());
                throw new StaffLoginRateLimitedException(remaining.toSeconds() + (remaining.getNano() == 0 ? 0 : 1));
            }
            try {
                var result = delegate.authenticate(authentication);
                clearFailures(key);
                return result;
            } catch (BadCredentialsException | AccountStatusException invalidCredentials) {
                recordFailure(key, clock.instant());
                throw invalidCredentials;
            }
        }
    }

    private synchronized FailedAttempts currentFailures(String key, Instant now) {
        var previous = failures.get(key);
        if (previous != null && !previous.expiresAt().isAfter(now)) {
            failures.remove(key);
            return null;
        }
        return previous;
    }

    private synchronized void clearFailures(String key) {
        failures.remove(key);
    }

    private synchronized void recordFailure(String key, Instant now) {
        var previous = currentFailures(key, now);
        var recent = new ArrayList<Instant>(MAX_FAILURES - 1);
        if (previous != null) {
            var cutoff = now.minus(WINDOW);
            for (var failedAt : previous.recentFailures()) {
                if (failedAt.isAfter(cutoff)) recent.add(failedAt);
            }
        } else if (failures.size() == MAX_TRACKED_NAMES) {
            makeRoom(now);
        }
        if (recent.size() == MAX_FAILURES - 1) {
            failures.put(key, new FailedAttempts(List.of(), now.plus(PAUSE)));
            throw new StaffLoginRateLimitedException(PAUSE.toSeconds());
        }
        recent.add(now);
        failures.put(key, new FailedAttempts(List.copyOf(recent), now.plus(WINDOW)));
    }

    private void makeRoom(Instant now) {
        failures.values().removeIf(attempts -> !attempts.expiresAt().isAfter(now));
        if (failures.size() < MAX_TRACKED_NAMES) return;
        // Keep current pauses preferentially when many distinct names are seen.
        var oldestPartial = failures.entrySet().stream()
                .filter(entry -> !entry.getValue().paused()).findFirst();
        failures.remove(oldestPartial.map(Map.Entry::getKey).orElseGet(() -> failures.keySet().iterator().next()));
    }

    private record FailedAttempts(List<Instant> recentFailures, Instant expiresAt) {
        private boolean paused() {
            // A pause replaces the previous failures and retains only its deadline.
            return recentFailures.isEmpty();
        }
    }
}
