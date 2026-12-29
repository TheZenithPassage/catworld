package com.allegaeon.catworld.security;

import com.allegaeon.catworld.exception.PasswordPolicyException;
import org.junit.jupiter.api.Test;

import static com.allegaeon.catworld.exception.PasswordPolicyException.Reason.*;
import static org.junit.jupiter.api.Assertions.*;

class NewPasswordPolicyTest {

    @Test
    void countsUnicodeCodePointsAndKeepsSpacesEligible() {
        assertDoesNotThrow(() -> NewPasswordPolicy.validate("  café común y té  "));
        String fourteen = "🐈".repeat(14);
        assertEquals(PASSWORD_TOO_SHORT, assertThrows(PasswordPolicyException.class,
                () -> NewPasswordPolicy.validate(fourteen)).getReason());
    }

    @Test
    void acceptsTheEncoderLimitAndRejectsUnsupportedLengthBeforeEncoding() {
        String boundary = "á".repeat(35) + "ab";
        assertDoesNotThrow(() -> NewPasswordPolicy.validate(boundary));
        assertEquals(PASSWORD_TOO_LONG, assertThrows(PasswordPolicyException.class,
                () -> NewPasswordPolicy.validate(boundary + "c")).getReason());
    }

    @Test
    void rejectsLineBreaksThatTheSignInFieldCannotEnter() {
        assertEquals(PASSWORD_INVALID_CHARACTERS, assertThrows(PasswordPolicyException.class,
                () -> NewPasswordPolicy.validate("phrase with\na line break")).getReason());
    }

    @Test
    void rejectsCommonWholePasswordsWithoutBanningTheirWordsFromPhrases() {
        assertEquals(PASSWORD_TOO_COMMON, assertThrows(PasswordPolicyException.class,
                () -> NewPasswordPolicy.validate("  CatWorldCatWorld  ")).getReason());
        assertEquals(PASSWORD_TOO_COMMON, assertThrows(PasswordPolicyException.class,
                () -> NewPasswordPolicy.validate("123456789012345")).getReason());
        assertEquals(PASSWORD_TOO_COMMON, assertThrows(PasswordPolicyException.class,
                () -> NewPasswordPolicy.validate("       password       ")).getReason());
        assertDoesNotThrow(() -> NewPasswordPolicy.validate("catworld y el café con mi tía"));
    }
}
