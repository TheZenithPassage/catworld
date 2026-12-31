package com.allegaeon.catworld.exception;

import lombok.Getter;

@Getter
public class CatCatalogSelectionChangedException extends RuntimeException {
    private final String field;
    private final String reason;

    private CatCatalogSelectionChangedException(String field, String reason) {
        this.field = field;
        this.reason = reason;
    }

    public static CatCatalogSelectionChangedException selectAgain(String field) {
        return new CatCatalogSelectionChangedException(field, "selectAgain");
    }
}
