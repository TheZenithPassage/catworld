package com.allegaeon.catworld.security;

import com.allegaeon.catworld.repository.StaffRememberedSessionRepository;
import com.allegaeon.catworld.repository.UserAccountRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;

@Service
@RequiredArgsConstructor
public class StaffPasswordChanges {
    private final StaffCredentialProof credentials;
    private final UserAccountRepository accounts;
    private final StaffRememberedSessionRepository rememberedSessions;
    private final PasswordEncoder passwords;
    private final Clock clock;

    @Transactional
    public void change(Authentication session, String currentPassword, String newPassword) {
        var proof = credentials.verify(session, currentPassword);
        var accountId = proof.accountId();

        var account = accounts.findById(accountId)
                .filter(current -> current.isEnabled() && proof.accountVersion().equals(DatabaseUserDetailsService.versionOf(current)))
                .orElseThrow(StaffCredentialProof::changedSession);
        // A second concurrent change can pass verification while the old password is still current.
        var updated = accounts.replaceVerifiedPassword(accountId, account.getPasswordHash(), account.getUpdatedAt(),
                passwords.encode(newPassword), clock.instant());
        if (updated != 1) throw StaffCredentialProof.changedSession();
        rememberedSessions.revokeForAccount(accountId);
    }
}
