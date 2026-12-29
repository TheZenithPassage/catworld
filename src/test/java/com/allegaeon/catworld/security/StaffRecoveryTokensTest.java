package com.allegaeon.catworld.security;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class StaffRecoveryTokensTest {
    @Test
    void restoredDigestsCannotConfirmALinkInANewProcessOrForADifferentPurpose() {
        var running = new StaffRecoveryTokens();
        var token = running.issue();
        var stored = running.digest("reset-password", token);

        assertTrue(running.validFormat(token));
        assertNotEquals(stored, new StaffRecoveryTokens().digest("reset-password", token));
        assertNotEquals(stored, running.digest("verify-recovery-email", token));
    }
}
