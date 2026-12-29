package com.allegaeon.catworld.security;

import com.allegaeon.catworld.repository.StaffRememberedSessionRepository;
import com.allegaeon.catworld.repository.UserAccountRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.authentication.session.SessionAuthenticationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;

@Service
@RequiredArgsConstructor
public class StaffPasswordChanges {
    private final AuthenticationManager authenticationManager;
    private final DatabaseUserDetailsService userDetails;
    private final UserAccountRepository accounts;
    private final StaffRememberedSessionRepository rememberedSessions;
    private final PasswordEncoder passwords;
    private final Clock clock;

    @Transactional
    public void change(Authentication session, String currentPassword, String newPassword) {
        var accountId = DatabaseUserDetailsService.authenticatedAccountId(session);
        var verified = authenticationManager.authenticate(UsernamePasswordAuthenticationToken.unauthenticated(
                session.getName(), currentPassword == null ? "" : currentPassword));
        var sessionVersion = userDetails.accountVersion(session);
        if (!accountId.equals(DatabaseUserDetailsService.authenticatedAccountId(verified))
                || !sessionVersion.equals(userDetails.accountVersion(verified))) {
            throw changedSession();
        }

        var account = accounts.findById(accountId)
                .filter(current -> current.isEnabled() && sessionVersion.equals(DatabaseUserDetailsService.versionOf(current)))
                .orElseThrow(StaffPasswordChanges::changedSession);
        // A second concurrent change can pass verification while the old password is still current.
        var updated = accounts.replaceVerifiedPassword(accountId, account.getPasswordHash(), account.getUpdatedAt(),
                passwords.encode(newPassword), clock.instant());
        if (updated != 1) throw changedSession();
        rememberedSessions.revokeForAccount(accountId);
    }

    private static SessionAuthenticationException changedSession() {
        return new SessionAuthenticationException("The password change session is no longer current");
    }
}
