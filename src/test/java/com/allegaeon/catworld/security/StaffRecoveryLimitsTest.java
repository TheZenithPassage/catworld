package com.allegaeon.catworld.security;

import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class StaffRecoveryLimitsTest {
    @Test
    void requestAndRecipientBudgetsAreIndependent() {
        var limits = new StaffRecoveryLimits(Clock.fixed(Instant.EPOCH, ZoneOffset.UTC));
        for (int attempt = 0; attempt < 3; attempt++) assertTrue(limits.admitRequest("fixture"));
        assertFalse(limits.admitRequest("fixture"));

        assertTrue(limits.admitDelivery("Fixture@example.test"));
        assertFalse(limits.admitDelivery("fixture@EXAMPLE.test"));
        assertTrue(limits.admitRequest("different-fixture"));
        assertTrue(limits.admitDelivery("second@example.test"));
    }
}
