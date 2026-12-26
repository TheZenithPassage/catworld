package com.allegaeon.catworld.security;

import com.allegaeon.catworld.model.UserAccount;
import com.allegaeon.catworld.repository.UserAccountRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class DatabaseUserDetailsService implements UserDetailsService {

    private final UserAccountRepository userAccountRepository;

    @Override
    @Transactional(readOnly = true)
    public UserDetails loadUserByUsername(String username) throws UsernameNotFoundException {
        String normalizedUsername = username.trim().toLowerCase(Locale.ROOT);
        UserAccount account = userAccountRepository.findByUsername(normalizedUsername)
                .orElseThrow(() -> new UsernameNotFoundException("User not found"));

        return new AccountPrincipal(account);
    }

    public static UUID authenticatedAccountId(Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated()) return null;
        return authentication.getPrincipal() instanceof AccountPrincipal principal ? principal.accountId : null;
    }

    @Transactional(readOnly = true)
    public boolean isCurrent(Authentication authentication) {
        if (!(authentication.getPrincipal() instanceof AccountPrincipal principal)) {
            return false;
        }
        return findCurrentAccount(principal.accountId, principal.version).isPresent();
    }

    String accountVersion(Authentication authentication) {
        return ((AccountPrincipal) authentication.getPrincipal()).version;
    }

    @Transactional(readOnly = true)
    Optional<UserDetails> restore(UUID accountId, String version) {
        return findCurrentAccount(accountId, version).map(account -> {
            var principal = new AccountPrincipal(account);
            principal.eraseCredentials();
            return principal;
        });
    }

    private Optional<UserAccount> findCurrentAccount(UUID accountId, String version) {
        return userAccountRepository.findById(accountId).filter(account ->
                account.isEnabled() && version.equals(versionOf(account)));
    }

    private static String versionOf(UserAccount account) {
        return SessionDigest.sha256(String.join("\u0000", account.getId().toString(), account.getUsername(),
                account.getRole().name(), account.getUpdatedAt().toString(), account.getPasswordHash()));
    }

    private static final class AccountPrincipal extends User {
        private final UUID accountId;
        private final String version;

        AccountPrincipal(UserAccount account) {
            super(account.getUsername(), account.getPasswordHash(), account.isEnabled(), true, true, true,
                    List.of(new SimpleGrantedAuthority("ROLE_" + account.getRole().name())));
            this.accountId = account.getId();
            // Spring erases credentials after login. Keep only a version that detects account changes.
            this.version = versionOf(account);
        }
    }
}
