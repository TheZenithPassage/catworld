package com.allegaeon.catworld.controller;

import com.allegaeon.catworld.security.NewPasswordPolicy;
import com.allegaeon.catworld.security.StaffPasswordResetRequests;
import com.allegaeon.catworld.security.StaffPasswordResets;
import com.allegaeon.catworld.security.StaffSessions;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@ConditionalOnProperty(name = "catworld.demo.enabled", havingValue = "false", matchIfMissing = true)
@RequiredArgsConstructor
public class StaffPasswordRecoveryController {
    private final StaffPasswordResetRequests requests;
    private final StaffPasswordResets resets;

    @PostMapping(path = StaffSessions.REQUEST_PASSWORD_RESET_PATH, consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Void> request(@RequestBody ResetRequest request) {
        requests.request(request.username(), request.language());
        return ResponseEntity.accepted().cacheControl(CacheControl.noStore()).build();
    }

    @PostMapping(path = StaffSessions.CONFIRM_PASSWORD_RESET_PATH, consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<?> confirm(@RequestBody ResetPassword reset) {
        NewPasswordPolicy.validate(reset.password());
        if (!reset.password().equals(reset.confirmation())) {
            return ResponseEntity.badRequest().cacheControl(CacheControl.noStore())
                    .body(Map.of("confirmation", "PASSWORDS_DO_NOT_MATCH"));
        }
        if (!resets.confirm(reset.token(), reset.password())) {
            return ResponseEntity.badRequest().cacheControl(CacheControl.noStore())
                    .body(Map.of("error", "PASSWORD_RESET_LINK_INVALID"));
        }
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }

    record ResetRequest(String username, String language) {
        @Override
        public String toString() {
            return "ResetRequest[redacted]";
        }
    }

    record ResetPassword(String token, String password, String confirmation) {
        @Override
        public String toString() {
            return "ResetPassword[redacted]";
        }
    }
}
