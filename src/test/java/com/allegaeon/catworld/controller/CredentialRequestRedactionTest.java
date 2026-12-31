package com.allegaeon.catworld.controller;

import com.allegaeon.catworld.security.StaffRecoveryEmails;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

class CredentialRequestRedactionTest {
    @Test
    void frameworkArgumentRepresentationsExcludeCredentialsAndRecoveryAddresses() {
        assertEquals("ResetRequest[redacted]", new StaffPasswordRecoveryController.ResetRequest("fixture", "en").toString());
        assertEquals("ResetPassword[redacted]",
                new StaffPasswordRecoveryController.ResetPassword("fixture-token", "fixture-password", "fixture-password").toString());
        assertEquals("EmailRequest[redacted]",
                new StaffRecoveryEmailController.EmailRequest("fixture@example.test", "fixture-password", "en").toString());
        assertEquals("Verification[redacted]", new StaffRecoveryEmailController.Verification("fixture-token").toString());
        assertEquals("LoginRequest[redacted]", new AuthSessionController.LoginRequest("fixture", "fixture-password", true).toString());
        assertEquals("PasswordChange[redacted]",
                new AuthSessionController.PasswordChange("old-fixture", "new-fixture", "new-fixture").toString());
        assertEquals("SessionState[redacted]",
                new AuthSessionController.SessionState(null, "fixture-csrf", null, null, null, false).toString());
        assertEquals("State[redacted]", new StaffRecoveryEmails.State("fixture@example.test", "pending@example.test").toString());
    }
}
