package com.allegaeon.catworld.model;

public enum StayStatus {
    RESERVED, CHECKED_IN, CHECKED_OUT, CANCELLED;

    public boolean isOpen() {
        return this == RESERVED || this == CHECKED_IN;
    }
}
