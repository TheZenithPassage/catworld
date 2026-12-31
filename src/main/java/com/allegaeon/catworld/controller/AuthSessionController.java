package com.allegaeon.catworld.controller;

import com.allegaeon.catworld.dto.AuthUserResponseDTO;
import com.allegaeon.catworld.security.DatabaseUserDetailsService;
import com.allegaeon.catworld.security.NewPasswordPolicy;
import com.allegaeon.catworld.security.StaffLoginRateLimitedException;
import com.allegaeon.catworld.security.StaffPasswordChanges;
import com.allegaeon.catworld.security.StaffSessionRequestFilter;
import com.allegaeon.catworld.security.StaffSessions;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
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
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping(StaffSessions.PATH)
@ConditionalOnProperty(name = "catworld.demo.enabled", havingValue = "false", matchIfMissing = true)
@RequiredArgsConstructor
public class AuthSessionController {
    private final StaffSessions sessions;
    private final StaffPasswordChanges passwordChanges;

    @GetMapping
    public ResponseEntity<SessionState> status(Authentication authentication, HttpServletRequest request) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(state(authentication, request));
    }

    @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<?> signIn(@RequestBody LoginRequest login, HttpServletRequest request,
                                    HttpServletResponse response) {
        try {
            var authentication = sessions.signIn(login.username(), login.password(), login.rememberMe(),
                    request, response);
            return status(authentication, request);
        } catch (SessionAuthenticationException conflictingSession) {
            return ResponseEntity.status(HttpStatus.CONFLICT).cacheControl(CacheControl.noStore())
                    .body(Map.of("error", "SESSION_ALREADY_ACTIVE"));
        } catch (StaffLoginRateLimitedException paused) {
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS).cacheControl(CacheControl.noStore())
                    .header(HttpHeaders.RETRY_AFTER, Long.toString(paused.retryAfterSeconds()))
                    .body(Map.of("error", StaffLoginRateLimitedException.ERROR_CODE));
        } catch (BadCredentialsException | AccountStatusException invalidCredentials) {
            return unauthorized();
        }
    }

    @PutMapping
    public ResponseEntity<?> renewActivity(Authentication authentication, HttpServletRequest request) {
        return sessions.renewActivity(request, authentication) ? status(authentication, request) : unauthorized();
    }

    @PostMapping(path = "/password", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<?> changePassword(@RequestBody PasswordChange change, Authentication authentication,
                                             HttpServletRequest request, HttpServletResponse response) {
        NewPasswordPolicy.validate(change.password());
        if (!change.password().equals(change.confirmation())) {
            return ResponseEntity.badRequest().cacheControl(CacheControl.noStore())
                    .body(Map.of("confirmation", "PASSWORDS_DO_NOT_MATCH"));
        }
        if (change.password().equals(change.currentPassword())) {
            return ResponseEntity.badRequest().cacheControl(CacheControl.noStore())
                    .body(Map.of("password", "PASSWORD_MUST_DIFFER"));
        }
        try {
            passwordChanges.change(authentication, change.currentPassword(), change.password());
        } catch (StaffLoginRateLimitedException paused) {
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS).cacheControl(CacheControl.noStore())
                    .header(HttpHeaders.RETRY_AFTER, Long.toString(paused.retryAfterSeconds()))
                    .body(Map.of("error", StaffLoginRateLimitedException.ERROR_CODE));
        } catch (BadCredentialsException | AccountStatusException invalidCredentials) {
            return ResponseEntity.badRequest().cacheControl(CacheControl.noStore())
                    .body(Map.of("currentPassword", "CURRENT_PASSWORD_INCORRECT"));
        } catch (SessionAuthenticationException changedSession) {
            return ResponseEntity.status(HttpStatus.CONFLICT).cacheControl(CacheControl.noStore())
                    .body(Map.of("error", "SESSION_CHANGED"));
        }
        sessions.signOut(request, response, authentication);
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }

    @DeleteMapping
    public ResponseEntity<Void> signOut(Authentication authentication, HttpServletRequest request,
                                        HttpServletResponse response) {
        sessions.signOut(request, response, authentication);
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }

    private SessionState state(Authentication authentication, HttpServletRequest request) {
        var user = authentication == null ? null : AuthController.authenticatedUser(authentication);
        var idleRemainingMillis = user == null ? null : sessions.idleRemainingMillis(request);
        var idleTimeoutMillis = idleRemainingMillis == null ? null : sessions.idleTimeoutMillis();
        var accountRevision = DatabaseUserDetailsService.authenticatedAccountRevision(authentication);
        return new SessionState(user, sessions.csrfToken(request), idleRemainingMillis, idleTimeoutMillis,
                accountRevision, StaffSessionRequestFilter.accessRevoked(request));
    }

    private ResponseEntity<Map<String, String>> unauthorized() {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED).cacheControl(CacheControl.noStore())
                .body(Map.of("error", "Unauthorized"));
    }

    record SessionState(AuthUserResponseDTO user, String csrfToken, Long idleRemainingMillis, Long idleTimeoutMillis,
                        String accountRevision, boolean accessRevoked) {
        @Override
        public String toString() {
            return "SessionState[redacted]";
        }
    }

    record LoginRequest(String username, String password, boolean rememberMe) {
        @Override
        public String toString() {
            return "LoginRequest[redacted]";
        }
    }

    record PasswordChange(String currentPassword, String password, String confirmation) {
        @Override
        public String toString() {
            return "PasswordChange[redacted]";
        }
    }
}
