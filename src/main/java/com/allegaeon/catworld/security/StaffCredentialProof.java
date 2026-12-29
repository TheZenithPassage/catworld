package com.allegaeon.catworld.security;

import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.web.authentication.session.SessionAuthenticationException;
import org.springframework.stereotype.Component;

import java.util.UUID;

@Component
@RequiredArgsConstructor
class StaffCredentialProof {
    private final AuthenticationManager authenticationManager;

    Verified verify(Authentication session, String currentPassword) {
        var accountId = DatabaseUserDetailsService.authenticatedAccountId(session);
        var verified = authenticationManager.authenticate(UsernamePasswordAuthenticationToken.unauthenticated(
                session.getName(), currentPassword == null ? "" : currentPassword));
        var sessionVersion = DatabaseUserDetailsService.accountVersion(session);
        if (!accountId.equals(DatabaseUserDetailsService.authenticatedAccountId(verified))
                || !sessionVersion.equals(DatabaseUserDetailsService.accountVersion(verified))) {
            throw changedSession();
        }
        return new Verified(accountId, sessionVersion);
    }

    static SessionAuthenticationException changedSession() {
        return new SessionAuthenticationException("The account session is no longer current");
    }

    record Verified(UUID accountId, String accountVersion) {}
}
