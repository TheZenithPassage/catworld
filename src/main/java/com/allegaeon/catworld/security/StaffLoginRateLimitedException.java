package com.allegaeon.catworld.security;

import org.springframework.security.core.AuthenticationException;

public final class StaffLoginRateLimitedException extends AuthenticationException {
    public static final String ERROR_CODE = "SIGN_IN_THROTTLED";

    private final long retryAfterSeconds;

    StaffLoginRateLimitedException(long retryAfterSeconds) {
        super("Sign-in is temporarily unavailable");
        this.retryAfterSeconds = retryAfterSeconds;
    }

    public long retryAfterSeconds() {
        return retryAfterSeconds;
    }
}
