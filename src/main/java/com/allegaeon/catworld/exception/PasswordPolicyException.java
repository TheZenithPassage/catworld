package com.allegaeon.catworld.exception;

public class PasswordPolicyException extends BadRequestException {

    public enum Reason {
        PASSWORD_REQUIRED, PASSWORD_TOO_SHORT, PASSWORD_TOO_LONG, PASSWORD_INVALID_CHARACTERS, PASSWORD_TOO_COMMON
    }

    private final Reason reason;

    public PasswordPolicyException(Reason reason) {
        super(reason.name());
        this.reason = reason;
    }

    public Reason getReason() {
        return reason;
    }
}
