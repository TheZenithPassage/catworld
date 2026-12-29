package com.allegaeon.catworld.security;

import com.allegaeon.catworld.exception.PasswordPolicyException;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;

import static com.allegaeon.catworld.exception.PasswordPolicyException.Reason.*;

public final class NewPasswordPolicy {

    private static final int MIN_CHARACTERS = 15;
    private static final int BCRYPT_MAX_BYTES = 72;
    private static final Set<String> COMMON_PASSWORDS = commonPasswords();
    private static final Set<String> EXPECTED_PASSWORDS = Set.of(
            "catworldcatworld", "catworldcatworld1", "contraseñacontraseña", "contraseña123456",
            "123456789012345", "1234567890123456", "qwertyuiopasdfghjkl", "passwordpassword",
            "change_me_local_admin_password"
    );

    private NewPasswordPolicy() {
    }

    public static void validate(String password) {
        if (password == null || password.isBlank()) {
            throw new PasswordPolicyException(PASSWORD_REQUIRED);
        }
        if (password.codePointCount(0, password.length()) < MIN_CHARACTERS) {
            throw new PasswordPolicyException(PASSWORD_TOO_SHORT);
        }
        if (password.indexOf('\r') >= 0 || password.indexOf('\n') >= 0
                || !StandardCharsets.UTF_8.newEncoder().canEncode(password)) {
            throw new PasswordPolicyException(PASSWORD_INVALID_CHARACTERS);
        }
        if (password.getBytes(StandardCharsets.UTF_8).length > BCRYPT_MAX_BYTES) {
            throw new PasswordPolicyException(PASSWORD_TOO_LONG);
        }
        var comparison = Normalizer.normalize(password.strip().toLowerCase(Locale.ROOT), Normalizer.Form.NFC);
        if (COMMON_PASSWORDS.contains(comparison) || EXPECTED_PASSWORDS.contains(comparison)) {
            throw new PasswordPolicyException(PASSWORD_TOO_COMMON);
        }
    }

    private static Set<String> commonPasswords() {
        var file = NewPasswordPolicy.class.getResourceAsStream("/security/common-passwords.txt");
        if (file == null) {
            throw new IllegalStateException("Missing common-password dictionary");
        }
        try (var reader = new BufferedReader(new InputStreamReader(file, StandardCharsets.UTF_8))) {
            return reader.lines()
                    .filter(line -> !line.isBlank() && !line.startsWith("#"))
                    .collect(Collectors.toUnmodifiableSet());
        } catch (java.io.IOException error) {
            throw new IllegalStateException("Could not read the common-password dictionary", error);
        }
    }
}
