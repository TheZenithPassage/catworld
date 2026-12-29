package com.allegaeon.catworld.security;

import com.allegaeon.catworld.model.StaffPasswordReset;
import com.allegaeon.catworld.model.StaffRecoveryEmail;
import com.allegaeon.catworld.model.UserAccount;
import com.allegaeon.catworld.repository.StaffPasswordResetRepository;
import com.allegaeon.catworld.repository.StaffRecoveryEmailRepository;
import com.allegaeon.catworld.repository.UserAccountRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.util.Optional;

@Service
@RequiredArgsConstructor
public class StaffPasswordResets {
    private static final String PURPOSE = "reset-password";
    private static final Duration LIFETIME = Duration.ofMinutes(20);
    private static final Duration RESEND_AFTER = Duration.ofMinutes(2);

    private final UserAccountRepository users;
    private final StaffAccountLock accounts;
    private final StaffRecoveryEmailRepository emails;
    private final StaffPasswordResetRepository resets;
    private final StaffPasswordReplacement replacement;
    private final StaffRecoveryLimits limits;
    private final StaffRecoveryTokens tokens;
    private final Clock clock;

    @Transactional
    public Optional<Delivery> issue(String username) {
        var id = users.findByUsername(username).map(UserAccount::getId).orElse(null);
        if (id == null) return Optional.empty();
        var account = accounts.forUpdate(id);
        if (account == null || !account.isEnabled()
                || !username.equals(DatabaseUserDetailsService.normalizeUsername(account.getUsername()))) {
            return Optional.empty();
        }
        var email = emails.findForUpdate(id).map(StaffRecoveryEmail::getVerifiedEmail).orElse(null);
        if (email == null) return Optional.empty();

        var now = clock.instant();
        var previous = resets.findForUpdate(id);
        if (previous.filter(reset -> reset.getNextSendAt().isAfter(now)).isPresent()
                || !limits.admitDelivery(email)) return Optional.empty();

        var token = tokens.issue();
        var reset = previous.orElseGet(() -> new StaffPasswordReset(id));
        reset.issue(tokens.digest(PURPOSE, token), DatabaseUserDetailsService.versionOf(account),
                now.plus(LIFETIME), now.plus(RESEND_AFTER));
        resets.save(reset);
        return Optional.of(new Delivery(email, token));
    }

    @Transactional
    public boolean confirm(String token, String password) {
        if (!tokens.validFormat(token)) return false;
        var hash = tokens.digest(PURPOSE, token);
        var id = resets.findPendingAccountId(hash).orElse(null);
        if (id == null) return false;
        var account = accounts.forUpdate(id);
        if (account == null || !account.isEnabled()) return false;

        return resets.findForUpdate(id).filter(reset -> hash.equals(reset.getTokenHash())
                && reset.getExpiresAt().isAfter(clock.instant())
                && DatabaseUserDetailsService.versionOf(account).equals(reset.getAccountVersion()))
                .map(reset -> replacement.replace(account, password)).orElse(false);
    }

    record Delivery(String email, String token) {
        @Override
        public String toString() {
            return "Delivery[redacted]";
        }
    }
}
