package com.allegaeon.catworld.security;

import com.allegaeon.catworld.repository.UserAccountRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class StaffPasswordChanges {
    private final StaffCredentialProof credentials;
    private final UserAccountRepository accounts;
    private final StaffPasswordReplacement replacement;

    @Transactional
    public void change(Authentication session, String currentPassword, String newPassword) {
        var proof = credentials.verify(session, currentPassword);
        var accountId = proof.accountId();

        var account = accounts.findById(accountId)
                .filter(current -> current.isEnabled() && proof.accountVersion().equals(DatabaseUserDetailsService.versionOf(current)))
                .orElseThrow(StaffCredentialProof::changedSession);
        // A second concurrent change can pass verification while the old password is still current.
        if (!replacement.replace(account, newPassword)) throw StaffCredentialProof.changedSession();
    }
}
