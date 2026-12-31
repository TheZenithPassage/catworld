package com.allegaeon.catworld.controller;

import com.allegaeon.catworld.security.StaffLoginRateLimitedException;
import com.allegaeon.catworld.security.StaffRecoveryEmails;
import com.allegaeon.catworld.security.StaffRecoveryMail;
import com.allegaeon.catworld.security.StaffSessions;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AccountStatusException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.core.Authentication;
import org.springframework.security.web.authentication.session.SessionAuthenticationException;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@ConditionalOnProperty(name = "catworld.demo.enabled", havingValue = "false", matchIfMissing = true)
@RequiredArgsConstructor
public class StaffRecoveryEmailController {
    private final StaffRecoveryEmails emails;
    private final StaffRecoveryMail mail;

    @GetMapping(StaffSessions.RECOVERY_EMAIL_PATH)
    public ResponseEntity<EmailState> status(Authentication session) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(new EmailState(mail.available(), emails.status(session)));
    }

    @PostMapping(path = StaffSessions.RECOVERY_EMAIL_PATH, consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<?> request(@RequestBody EmailRequest request, Authentication session) {
        if (!mail.available()) {
            return error(HttpStatus.SERVICE_UNAVAILABLE, "RECOVERY_MAIL_UNAVAILABLE");
        }
        var address = mail.verificationAddress(request.email());
        if (address == null) {
            return ResponseEntity.badRequest().cacheControl(CacheControl.noStore())
                    .body(Map.of("email", "RECOVERY_EMAIL_INVALID"));
        }
        String token;
        try {
            token = emails.request(session, request.currentPassword(), address);
        } catch (StaffLoginRateLimitedException paused) {
            return pause(StaffLoginRateLimitedException.ERROR_CODE, paused.retryAfterSeconds());
        } catch (StaffRecoveryEmails.SendPaused paused) {
            return pause("RECOVERY_EMAIL_COOLDOWN", paused.retryAfterSeconds());
        } catch (BadCredentialsException | AccountStatusException invalidCredentials) {
            return ResponseEntity.badRequest().cacheControl(CacheControl.noStore())
                    .body(Map.of("currentPassword", "CURRENT_PASSWORD_INCORRECT"));
        } catch (SessionAuthenticationException changedSession) {
            return error(HttpStatus.CONFLICT, "SESSION_CHANGED");
        }
        if (!mail.sendVerification(address, token, request.language())) {
            return error(HttpStatus.BAD_GATEWAY, "RECOVERY_MAIL_UNCONFIRMED");
        }
        return status(session);
    }

    @PostMapping(path = StaffSessions.VERIFY_RECOVERY_EMAIL_PATH, consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<?> verify(@RequestBody Verification request) {
        return emails.verify(request.token())
                ? ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build()
                : error(HttpStatus.BAD_REQUEST, "RECOVERY_EMAIL_LINK_INVALID");
    }

    private static ResponseEntity<?> error(HttpStatus status, String code) {
        return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).body(Map.of("error", code));
    }

    private static ResponseEntity<?> pause(String code, long seconds) {
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS).cacheControl(CacheControl.noStore())
                .header(HttpHeaders.RETRY_AFTER, Long.toString(seconds)).body(Map.of("error", code));
    }

    record EmailState(boolean available, StaffRecoveryEmails.State address) {}
    record EmailRequest(String email, String currentPassword, String language) {
        @Override
        public String toString() {
            return "EmailRequest[redacted]";
        }
    }

    record Verification(String token) {
        @Override
        public String toString() {
            return "Verification[redacted]";
        }
    }
}
