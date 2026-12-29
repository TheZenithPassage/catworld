package com.allegaeon.catworld.security;

import com.allegaeon.catworld.model.StaffRememberedSession;
import com.allegaeon.catworld.repository.StaffRememberedSessionRepository;
import com.allegaeon.catworld.repository.UserAccountRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.util.Base64;
import java.util.Optional;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class StaffRememberedSessions {
    static final Duration LIFETIME = Duration.ofDays(30);
    private static final int TOKEN_BYTES = 32;
    private static final int COOKIE_VALUE_LENGTH = 43;
    private static final SecureRandom RANDOM = new SecureRandom();

    private final StaffRememberedSessionRepository sessions;
    private final UserAccountRepository accounts;
    private final DatabaseUserDetailsService userDetails;
    private final Clock clock;

    @Transactional
    public Issued issue(Authentication authentication) {
        var accountId = DatabaseUserDetailsService.authenticatedAccountId(authentication);
        var tokenBytes = new byte[TOKEN_BYTES];
        RANDOM.nextBytes(tokenBytes);
        var token = Base64.getUrlEncoder().withoutPadding().encodeToString(tokenBytes);
        var tokenHash = SessionDigest.sha256(token);
        var now = clock.instant();
        sessions.removeExpired(now);
        sessions.save(new StaffRememberedSession(tokenHash, accounts.getReferenceById(accountId),
                DatabaseUserDetailsService.accountVersion(authentication), now.plus(LIFETIME)));
        return new Issued(token, tokenHash);
    }

    @Transactional(readOnly = true)
    public Optional<Restored> restore(String cookie) {
        if (cookie == null || cookie.length() != COOKIE_VALUE_LENGTH) {
            return Optional.empty();
        }
        return sessions.findByTokenHashAndExpiresAtAfter(SessionDigest.sha256(cookie), clock.instant())
                .flatMap(session -> userDetails.restore(session.getAccount().getId(), session.getAccountVersion())
                        .map(principal -> new Restored(
                                UsernamePasswordAuthenticationToken.authenticated(principal, null,
                                        principal.getAuthorities()),
                                session.getTokenHash())));
    }

    @Transactional(readOnly = true)
    public boolean isCurrent(String tokenHash, UUID accountId) {
        return sessions.existsByTokenHashAndAccountIdAndExpiresAtAfter(tokenHash, accountId, clock.instant());
    }

    @Transactional
    public void revoke(String tokenHash) {
        sessions.revoke(tokenHash);
    }

    record Issued(String token, String tokenHash) {}

    record Restored(Authentication authentication, String tokenHash) {}
}
