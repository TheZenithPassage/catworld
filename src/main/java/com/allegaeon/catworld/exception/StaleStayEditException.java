package com.allegaeon.catworld.exception;

public class StaleStayEditException extends ConflictException {
    public StaleStayEditException() {
        super("The stay changed since this edit began");
    }
}
