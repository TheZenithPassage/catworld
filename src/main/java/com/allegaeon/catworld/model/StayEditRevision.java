package com.allegaeon.catworld.model;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Objects;

public final class StayEditRevision {
    private StayEditRevision() {}

    public static String of(Stay stay) {
        // Free text comes last. Independent pricing, payment and lifecycle state
        // are checked by their own rules and do not change this edit basis.
        String basis = "%s|%s|%s|%b|%b|%b|%s".formatted(stay.getId(), stay.getStartAt(), stay.getEndAt(),
                stay.isArrivalTransferRequired(), stay.isDepartureTransferRequired(), stay.isTransferWaived(),
                Objects.toString(stay.getNotes(), ""));
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(basis.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 is unavailable", exception);
        }
    }
}
