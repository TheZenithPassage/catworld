package com.allegaeon.catworld.security;

import org.springframework.stereotype.Component;

import java.security.SecureRandom;
import java.util.Base64;
import java.util.UUID;
import java.util.regex.Pattern;

@Component
final class StaffRecoveryTokens {
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Pattern TOKEN_FORMAT = Pattern.compile("[A-Za-z0-9_-]{43}");
    // A restart, including starting a restored database, invalidates outstanding links.
    private final UUID generation = UUID.randomUUID();

    UUID generation() {
        return generation;
    }

    String issue() {
        var bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    String digest(String purpose, String token) {
        return SessionDigest.sha256(generation + ":" + purpose + ":" + token);
    }

    boolean validFormat(String token) {
        return token != null && TOKEN_FORMAT.matcher(token).matches();
    }
}
