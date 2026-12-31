package com.allegaeon.catworld.exception;

import java.util.Map;

public final class CatDateValidationException extends RuntimeException {
    private final Map<String, String> errors;

    public CatDateValidationException(Map<String, String> errors) {
        this.errors = Map.copyOf(errors);
    }

    public Map<String, String> getErrors() {
        return errors;
    }
}
