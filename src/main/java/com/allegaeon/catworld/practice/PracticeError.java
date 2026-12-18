package com.allegaeon.catworld.practice;

import org.springframework.http.HttpStatus;

public enum PracticeError {
    PRACTICE_CAPACITY(HttpStatus.TOO_MANY_REQUESTS),
    PRACTICE_EXPIRED(HttpStatus.GONE),
    PRACTICE_UNAVAILABLE(HttpStatus.SERVICE_UNAVAILABLE),
    PRACTICE_FORBIDDEN(HttpStatus.FORBIDDEN);

    private final HttpStatus status;

    PracticeError(HttpStatus status) {
        this.status = status;
    }

    public HttpStatus status() {
        return status;
    }

    public record Response(String code) {
        public Response(PracticeError error) {
            this(error.name());
        }
    }
}
