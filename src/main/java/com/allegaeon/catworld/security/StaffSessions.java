package com.allegaeon.catworld.security;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.convert.DurationStyle;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.logout.SecurityContextLogoutHandler;
import org.springframework.security.web.authentication.session.SessionFixationProtectionStrategy;
import org.springframework.security.web.authentication.session.SessionAuthenticationException;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.csrf.CsrfAuthenticationStrategy;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.security.web.csrf.CsrfTokenRequestHandler;
import org.springframework.security.web.csrf.HttpSessionCsrfTokenRepository;
import org.springframework.security.web.csrf.XorCsrfTokenRequestAttributeHandler;
import org.springframework.stereotype.Component;
import org.springframework.web.util.WebUtils;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.UUID;
import java.util.function.Supplier;

@Component
public class StaffSessions {
    public static final String PATH = "/api/auth/session";
    public static final String PASSWORD_PATH = PATH + "/password";
    public static final String RECOVERY_EMAIL_PATH = PATH + "/recovery-email";
    public static final String VERIFY_RECOVERY_EMAIL_PATH = "/api/auth/recovery-email/verify";
    public static final String REQUEST_PASSWORD_RESET_PATH = "/api/auth/password-recovery/request";
    public static final String CONFIRM_PASSWORD_RESET_PATH = "/api/auth/password-recovery/reset";
    public static final String ACCOUNT_HEADER = "X-CatWorld-Account";
    public static final String CSRF_HEADER = "X-CSRF-TOKEN";
    public static final String BACKGROUND_HEADER = "X-CatWorld-Background";
    private static final String LAST_ACTIVE = StaffSessions.class.getName() + ".LAST_ACTIVE";
    private static final String REMEMBERED_TOKEN = StaffSessions.class.getName() + ".REMEMBERED_TOKEN";

    private final AuthenticationManager authenticationManager;
    private final StaffRememberedSessions remembered;
    private final Clock clock;
    private final Duration inactivityLimit;
    private final String cookieName;
    private final String rememberCookieName;
    private final String cookiePath;
    private final boolean secureCookie;
    private final HttpSessionSecurityContextRepository contexts = new HttpSessionSecurityContextRepository();
    private final HttpSessionCsrfTokenRepository tokens = new HttpSessionCsrfTokenRepository();
    private final CsrfTokenRequestHandler tokenHandler = new HeaderCsrfTokenHandler();
    private final CsrfAuthenticationStrategy rotateCsrfToken = new CsrfAuthenticationStrategy(tokens);
    private final SessionFixationProtectionStrategy rotateSession = new SessionFixationProtectionStrategy();
    private final SecurityContextLogoutHandler invalidateSession = new SecurityContextLogoutHandler();

    public StaffSessions(AuthenticationManager authenticationManager,
                         StaffRememberedSessions remembered, Clock clock,
                         @Value("${server.servlet.session.timeout}") String inactivityLimit,
                         @Value("${server.servlet.session.cookie.name}") String cookieName,
                         @Value("${server.servlet.session.cookie.path}") String cookiePath,
                         @Value("${server.servlet.session.cookie.secure}") boolean secureCookie) {
        this.authenticationManager = authenticationManager;
        this.remembered = remembered;
        this.clock = clock;
        this.inactivityLimit = DurationStyle.detectAndParse(inactivityLimit);
        this.cookieName = cookieName;
        this.rememberCookieName = cookieName + "_REMEMBER";
        this.cookiePath = cookiePath;
        this.secureCookie = secureCookie;
        contexts.setDisableUrlRewriting(true);
        tokens.setHeaderName(CSRF_HEADER);
        rotateCsrfToken.setRequestHandler(tokenHandler);
        rotateSession.setMigrateSessionAttributes(false);
        invalidateSession.setSecurityContextRepository(contexts);
    }

    public Authentication signIn(String username, String password, boolean rememberMe, HttpServletRequest request,
                                 HttpServletResponse response) {
        if (contexts.loadDeferredContext(request).get().getAuthentication() != null
                || hasActiveRememberedSession(request)) {
            throw new SessionAuthenticationException("The sign-in session changed");
        }
        var authentication = authenticationManager.authenticate(
                UsernamePasswordAuthenticationToken.unauthenticated(username, password));
        if (rememberMe) {
            var issued = remembered.issue(authentication);
            establish(authentication, issued.tokenHash(), request, response);
            setCookie(rememberCookieName, issued.token(), StaffRememberedSessions.LIFETIME, request, response);
        } else {
            establish(authentication, null, request, response);
            if (cookie(request, rememberCookieName) != null) {
                expireCookie(rememberCookieName, request, response);
            }
        }
        return authentication;
    }

    public void restore(HttpServletRequest request, HttpServletResponse response) {
        var cookie = cookie(request, rememberCookieName);
        if (cookie == null) {
            return;
        }
        remembered.restore(cookie).ifPresentOrElse(
                restored -> establish(restored.authentication(), restored.tokenHash(), request, response),
                () -> expireCookie(rememberCookieName, request, response));
    }

    private boolean hasActiveRememberedSession(HttpServletRequest request) {
        var cookie = cookie(request, rememberCookieName);
        return cookie != null && remembered.restore(cookie).isPresent();
    }

    private void establish(Authentication authentication, String tokenHash, HttpServletRequest request,
                           HttpServletResponse response) {
        // Defer generating the replacement token until after the session ID has rotated.
        rotateCsrfToken.onAuthentication(authentication, request, response);
        rotateSession.onAuthentication(authentication, request, response);
        var session = request.getSession(true);
        if (tokenHash == null) {
            session.setAttribute(LAST_ACTIVE, clock.instant());
        } else {
            session.setAttribute(REMEMBERED_TOKEN, tokenHash);
        }
        var context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(authentication);
        SecurityContextHolder.setContext(context);
        contexts.saveContext(context, request, response);
    }

    public boolean isCurrent(HttpServletRequest request, UUID accountId) {
        return isCurrent(request, accountId, false);
    }

    public boolean renewActivity(HttpServletRequest request, Authentication authentication) {
        var accountId = DatabaseUserDetailsService.authenticatedAccountId(authentication);
        return accountId != null && isCurrent(request, accountId, true);
    }

    private boolean isCurrent(HttpServletRequest request, UUID accountId, boolean renewActivity) {
        var session = request.getSession(false);
        if (session == null) {
            return false;
        }
        try {
            var tokenHash = (String) session.getAttribute(REMEMBERED_TOKEN);
            if (tokenHash != null) {
                return remembered.isCurrent(tokenHash, accountId);
            }
            var remaining = remainingIdleTime(session, renewActivity ? clock.instant() : null);
            return remaining != null && remaining.isPositive();
        } catch (IllegalStateException endedSession) {
            return false;
        }
    }

    public Long idleRemainingMillis(HttpServletRequest request) {
        var session = request.getSession(false);
        var remaining = session == null ? null : remainingIdleTime(session, null);
        return remaining == null ? null : Math.max(0, remaining.toMillis());
    }

    public long idleTimeoutMillis() {
        return inactivityLimit.toMillis();
    }

    void recordActivity(HttpSession session, Instant receivedAt) {
        remainingIdleTime(session, receivedAt);
    }

    private Duration remainingIdleTime(HttpSession session, Instant activityAt) {
        try {
            synchronized (WebUtils.getSessionMutex(session)) {
                var lastActive = (Instant) session.getAttribute(LAST_ACTIVE);
                if (lastActive == null) {
                    return null;
                }
                var now = clock.instant();
                var remaining = Duration.between(now, lastActive.plus(inactivityLimit));
                // A delayed response cannot revive an expired session or overwrite later activity.
                if (activityAt != null && activityAt.isAfter(lastActive) && remaining.isPositive()) {
                    session.setAttribute(LAST_ACTIVE, activityAt);
                    return Duration.between(now, activityAt.plus(inactivityLimit));
                }
                return remaining;
            }
        } catch (IllegalStateException endedSession) {
            return null;
        }
    }

    public void invalidate(HttpServletRequest request, HttpServletResponse response, Authentication authentication) {
        var session = request.getSession(false);
        if (session != null) {
            String tokenHash;
            try {
                tokenHash = (String) session.getAttribute(REMEMBERED_TOKEN);
            } catch (IllegalStateException endedSession) {
                tokenHash = null;
            }
            if (tokenHash != null) {
                remembered.revoke(tokenHash);
            }
        }
        invalidateSession.logout(request, response, authentication);
    }

    public void signOut(HttpServletRequest request, HttpServletResponse response, Authentication authentication) {
        invalidate(request, response, authentication);
        expireCookie(cookieName, request, response);
        if (cookie(request, rememberCookieName) != null) {
            expireCookie(rememberCookieName, request, response);
        }
    }

    private void expireCookie(String name, HttpServletRequest request, HttpServletResponse response) {
        setCookie(name, "", Duration.ZERO, request, response);
    }

    private void setCookie(String name, String value, Duration maxAge, HttpServletRequest request,
                           HttpServletResponse response) {
        var cookie = ResponseCookie.from(name, value)
                .path(cookiePath)
                .httpOnly(true)
                .secure(secureCookie || request.isSecure())
                .sameSite("Lax")
                .maxAge(maxAge)
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    }

    public boolean hasCookie(HttpServletRequest request) {
        return cookie(request, cookieName) != null || cookie(request, rememberCookieName) != null;
    }

    private String cookie(HttpServletRequest request, String name) {
        var cookies = request.getCookies();
        if (cookies == null) {
            return null;
        }
        return Arrays.stream(cookies).filter(cookie -> name.equals(cookie.getName()))
                .findFirst().map(Cookie::getValue).orElse(null);
    }

    public HttpSessionSecurityContextRepository contexts() {
        return contexts;
    }

    public HttpSessionCsrfTokenRepository tokens() {
        return tokens;
    }

    public CsrfTokenRequestHandler tokenHandler() {
        return tokenHandler;
    }

    public String csrfToken(HttpServletRequest request) {
        return ((CsrfToken) request.getAttribute(CsrfToken.class.getName())).getToken();
    }

    private static final class HeaderCsrfTokenHandler implements CsrfTokenRequestHandler {
        private final XorCsrfTokenRequestAttributeHandler masked = new XorCsrfTokenRequestAttributeHandler();

        @Override
        public void handle(HttpServletRequest request, HttpServletResponse response, Supplier<CsrfToken> token) {
            masked.handle(request, response, token);
        }

        @Override
        public String resolveCsrfTokenValue(HttpServletRequest request, CsrfToken token) {
            if (request.getHeader(token.getHeaderName()) == null) {
                return null;
            }
            return masked.resolveCsrfTokenValue(request, token);
        }
    }
}
