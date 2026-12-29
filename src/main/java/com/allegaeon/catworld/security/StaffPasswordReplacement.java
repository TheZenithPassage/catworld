package com.allegaeon.catworld.security;

import com.allegaeon.catworld.model.UserAccount;
import com.allegaeon.catworld.repository.StaffPasswordResetRepository;
import com.allegaeon.catworld.repository.StaffRememberedSessionRepository;
import com.allegaeon.catworld.repository.UserAccountRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import java.time.Clock;

@Component
@RequiredArgsConstructor
class StaffPasswordReplacement {
    private final UserAccountRepository accounts;
    private final StaffRememberedSessionRepository remembered;
    private final StaffPasswordResetRepository resets;
    private final PasswordEncoder passwords;
    private final Clock clock;

    // Both callers keep the credential change and revocations in their transaction.
    boolean replace(UserAccount account, String newPassword) {
        var id = account.getId();
        var updated = accounts.replaceVerifiedPassword(id, account.getPasswordHash(), account.getUpdatedAt(),
                passwords.encode(newPassword), clock.instant());
        if (updated != 1) return false;
        remembered.revokeForAccount(id);
        resets.revokeForAccount(id);
        return true;
    }
}
