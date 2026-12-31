package com.allegaeon.catworld.security;

import com.allegaeon.catworld.model.StaffRecoveryEmail;
import com.allegaeon.catworld.repository.StaffPasswordResetRepository;
import com.allegaeon.catworld.repository.StaffRecoveryEmailRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.util.Objects;

@Service
@RequiredArgsConstructor
public class StaffRecoveryEmails {
    private static final String PURPOSE = "verify-recovery-email";
    private static final Duration LIFETIME = Duration.ofMinutes(20);
    private static final Duration RESEND_AFTER = Duration.ofMinutes(1);

    private final StaffCredentialProof credentials;
    private final StaffRecoveryTokens tokens;
    private final StaffRecoveryEmailRepository emails;
    private final StaffPasswordResetRepository resets;
    private final StaffAccountLock accounts;
    private final Clock clock;

    @Transactional(readOnly = true)
    public State status(Authentication authentication) {
        var accountId = DatabaseUserDetailsService.authenticatedAccountId(authentication);
        var version = DatabaseUserDetailsService.accountVersion(authentication);
        return emails.findById(accountId).map(email -> {
            var pending = tokens.generation().equals(email.getPendingGeneration())
                    && version.equals(email.getPendingAccountVersion())
                    && email.getPendingExpiresAt().isAfter(clock.instant());
            return new State(email.getVerifiedEmail(), pending ? email.getPendingEmail() : null);
        }).orElseGet(() -> new State(null, null));
    }

    @Transactional
    public String request(Authentication session, String currentPassword, String address) {
        var proof = credentials.verify(session, currentPassword);
        var account = accounts.forUpdate(proof.accountId());
        if (account == null || !account.isEnabled()
                || !proof.accountVersion().equals(DatabaseUserDetailsService.versionOf(account))) {
            throw StaffCredentialProof.changedSession();
        }

        var email = emails.findForUpdate(proof.accountId()).orElseGet(() -> new StaffRecoveryEmail(proof.accountId()));
        var retry = retryAfter(email);
        if (retry > 0) throw new SendPaused(retry);
        var now = clock.instant();
        var token = tokens.issue();
        email.request(address, tokens.digest(PURPOSE, token), proof.accountVersion(), tokens.generation(),
                now.plus(LIFETIME), now.plus(RESEND_AFTER));
        emails.save(email);
        return token;
    }

    @Transactional
    public boolean verify(String token) {
        if (!tokens.validFormat(token)) return false;
        var hash = tokens.digest(PURPOSE, token);
        var id = emails.findPendingAccountId(hash).orElse(null);
        if (id == null) return false;
        var account = accounts.forUpdate(id);
        if (account == null || !account.isEnabled()) return false;
        return emails.findForUpdate(id).filter(email -> hash.equals(email.getPendingTokenHash())
                && email.getPendingExpiresAt().isAfter(clock.instant())
                && DatabaseUserDetailsService.versionOf(account).equals(email.getPendingAccountVersion()))
                .map(email -> {
                    if (!Objects.equals(email.getVerifiedEmail(), email.getPendingEmail())) {
                        resets.revokeForAccount(id);
                    }
                    email.verify();
                    return true;
                }).orElse(false);
    }

    private long retryAfter(StaffRecoveryEmail email) {
        if (email.getNextSendAt() == null) return 0;
        var remaining = Duration.between(clock.instant(), email.getNextSendAt());
        return remaining.isPositive() ? remaining.toSeconds() + (remaining.getNano() == 0 ? 0 : 1) : 0;
    }

    public record State(String verifiedEmail, String pendingEmail) {
        @Override
        public String toString() {
            return "State[redacted]";
        }
    }

    public static final class SendPaused extends RuntimeException {
        private final long retryAfterSeconds;

        SendPaused(long retryAfterSeconds) {
            this.retryAfterSeconds = retryAfterSeconds;
        }

        public long retryAfterSeconds() {
            return retryAfterSeconds;
        }
    }
}
