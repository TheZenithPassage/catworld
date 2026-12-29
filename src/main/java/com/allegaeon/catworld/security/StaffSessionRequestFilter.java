package com.allegaeon.catworld.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.csrf.CsrfFilter;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.security.web.util.matcher.OrRequestMatcher;
import org.springframework.security.web.util.matcher.RequestMatcher;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.util.WebUtils;

import java.io.IOException;
import java.time.Clock;
import java.util.Collections;
import java.util.List;

@RequiredArgsConstructor
public class StaffSessionRequestFilter extends OncePerRequestFilter {
    private static final PathPatternRequestMatcher.Builder PATH = PathPatternRequestMatcher.withDefaults();
    private static final RequestMatcher API = PATH.matcher("/api/**");
    private static final RequestMatcher STATUS = PATH.matcher(HttpMethod.GET, StaffSessions.PATH);
    private static final RequestMatcher SIGN_IN = PATH.matcher(HttpMethod.POST, StaffSessions.PATH);
    private static final RequestMatcher ACTIVITY = PATH.matcher(HttpMethod.PUT, StaffSessions.PATH);
    private static final RequestMatcher SIGN_OUT = PATH.matcher(HttpMethod.DELETE, StaffSessions.PATH);
    private static final RequestMatcher QUOTE_PREVIEW = PATH.matcher(HttpMethod.POST, "/api/stays/quote-preview");
    private static final RequestMatcher CHANGE_PASSWORD = PATH.matcher(HttpMethod.POST, StaffSessions.PASSWORD_PATH);
    private static final RequestMatcher RECOVERY_EMAIL = PATH.matcher(StaffSessions.RECOVERY_EMAIL_PATH);
    private static final RequestMatcher PUBLIC_RECOVERY_ACTIONS = new OrRequestMatcher(
            PATH.matcher(HttpMethod.POST, StaffSessions.VERIFY_RECOVERY_EMAIL_PATH),
            PATH.matcher(HttpMethod.POST, StaffSessions.REQUEST_PASSWORD_RESET_PATH),
            PATH.matcher(HttpMethod.POST, StaffSessions.CONFIRM_PASSWORD_RESET_PATH));
    private static final String ACCESS_REVOKED = StaffSessionRequestFilter.class.getName() + ".ACCESS_REVOKED";

    private final StaffSessions sessions;
    private final DatabaseUserDetailsService accounts;
    private final Clock clock;

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !API.matches(request) || HttpMethod.OPTIONS.matches(request.getMethod()) || PUBLIC_RECOVERY_ACTIONS.matches(request);
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        var receivedAt = clock.instant();
        var authentication = SecurityContextHolder.getContext().getAuthentication();
        var accountId = DatabaseUserDetailsService.authenticatedAccountId(authentication);
        var expectedAccount = Collections.list(request.getHeaders(StaffSessions.ACCOUNT_HEADER));
        boolean status = STATUS.matches(request);
        boolean signIn = SIGN_IN.matches(request);
        boolean activity = ACTIVITY.matches(request);
        boolean signOut = SIGN_OUT.matches(request);
        boolean changePassword = CHANGE_PASSWORD.matches(request);
        boolean recoveryEmail = RECOVERY_EMAIL.matches(request);
        boolean hasSession = accountId != null || sessions.hasCookie(request);

        // Basic clients and browser sessions use distinct credentials and authorization paths.
        if (request.getHeader(HttpHeaders.AUTHORIZATION) != null
                && (status || signIn || activity || signOut || changePassword || recoveryEmail
                || hasSession || !expectedAccount.isEmpty())) {
            unauthorized(response);
            return;
        }
        if (signIn) {
            filterSignIn(request, response, chain);
            return;
        }
        if (!status && (hasSession || activity || signOut || changePassword || recoveryEmail || !expectedAccount.isEmpty())
                && (accountId == null || !expectedAccount.equals(List.of(accountId.toString())))) {
            unauthorized(response);
            return;
        }
        HttpSession activeSession = null;
        if (accountId != null) {
            boolean currentSession = sessions.isCurrent(request, accountId);
            boolean accessRevoked = (currentSession || status) && !accounts.isCurrent(authentication);
            if (!currentSession || accessRevoked) {
                sessions.invalidate(request, response, authentication);
                if (!status) {
                    unauthorized(response);
                    return;
                }
                request.setAttribute(ACCESS_REVOKED, accessRevoked);
            } else if (!status && !activity && !signOut
                    && !isBackgroundRead(request) && !QUOTE_PREVIEW.matches(request)) {
                activeSession = request.getSession(false);
            }
        } else if (status) {
            sessions.restore(request, response);
        }
        chain.doFilter(request, response);
        if (activeSession != null && response.getStatus() != 401 && response.getStatus() != 403) {
            sessions.recordActivity(activeSession, receivedAt);
        }
    }

    private void filterSignIn(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        var session = request.getSession(false);
        if (session == null) {
            csrfInvalid(response);
            return;
        }
        Object mutex;
        try {
            mutex = WebUtils.getSessionMutex(session);
        } catch (IllegalStateException endedSession) {
            csrfInvalid(response);
            return;
        }
        synchronized (mutex) {
            // A concurrent login may have rotated the cookie. Don't issue another cookie or run the second login.
            if (!request.isRequestedSessionIdValid()) {
                csrfInvalid(response);
                return;
            }
            chain.doFilter(request, response);
        }
    }

    private static boolean isBackgroundRead(HttpServletRequest request) {
        return (HttpMethod.GET.matches(request.getMethod()) || HttpMethod.HEAD.matches(request.getMethod()))
                && "true".equals(request.getHeader(StaffSessions.BACKGROUND_HEADER));
    }

    public static boolean requiresCsrf(HttpServletRequest request) {
        return CsrfFilter.DEFAULT_CSRF_MATCHER.matches(request)
                && !PUBLIC_RECOVERY_ACTIONS.matches(request)
                && (SIGN_IN.matches(request)
                || DatabaseUserDetailsService.authenticatedAccountId(
                        SecurityContextHolder.getContext().getAuthentication()) != null);
    }

    public static boolean accessRevoked(HttpServletRequest request) {
        return Boolean.TRUE.equals(request.getAttribute(ACCESS_REVOKED));
    }

    public static void unauthorized(HttpServletResponse response) throws IOException {
        writeError(response, HttpServletResponse.SC_UNAUTHORIZED, "Unauthorized");
    }

    public static void signInThrottled(HttpServletResponse response, long retryAfterSeconds) throws IOException {
        response.setHeader(HttpHeaders.RETRY_AFTER, Long.toString(retryAfterSeconds));
        writeError(response, HttpStatus.TOO_MANY_REQUESTS.value(), StaffLoginRateLimitedException.ERROR_CODE);
    }

    public static void csrfInvalid(HttpServletResponse response) throws IOException {
        writeError(response, HttpServletResponse.SC_FORBIDDEN, "CSRF_INVALID");
    }

    public static void forbidden(HttpServletResponse response) throws IOException {
        writeError(response, HttpServletResponse.SC_FORBIDDEN, "Forbidden");
    }

    private static void writeError(HttpServletResponse response, int status, String error) throws IOException {
        response.setStatus(status);
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding("UTF-8");
        response.getWriter().write("{\"error\":\"" + error + "\"}");
    }
}
