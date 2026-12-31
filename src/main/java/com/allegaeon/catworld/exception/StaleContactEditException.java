package com.allegaeon.catworld.exception;

public class StaleContactEditException extends ConflictException {
    public StaleContactEditException() {
        super("The contact has changed since this edit was opened");
    }
}
