package com.allegaeon.catworld.practice;

import com.allegaeon.catworld.model.UserRole;
import com.allegaeon.catworld.security.DatabaseUserDetailsService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.security.web.util.matcher.RequestMatcher;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

public class PracticeRequestFilter extends OncePerRequestFilter {
    public static final String HANDLE_HEADER = "X-CatWorld-Practice";
    private static final String MARKER = "practice";
    private static final PathPatternRequestMatcher.Builder PATH = PathPatternRequestMatcher.withDefaults();
    private static final RequestMatcher STATUS = PATH.matcher(HttpMethod.GET, "/api/practice/status");
    private static final RequestMatcher ALLOCATE = PATH.matcher(HttpMethod.POST, "/api/practice/runs");
    private static final RequestMatcher RELEASE = PATH.matcher(HttpMethod.DELETE, "/api/practice/runs/current");
    private static final RequestMatcher PRACTICE_API = PATH.matcher("/api/practice/**");
    private static final String ID = "{id:[0-9a-fA-F-]{36}}";
    private static final List<RequestMatcher> ALLOWED = List.of(
            PATH.matcher(HttpMethod.GET, "/api/stays"),
            PATH.matcher(HttpMethod.GET, "/api/stays/" + ID),
            PATH.matcher(HttpMethod.GET, "/api/stays/" + ID + "/detail"),
            PATH.matcher(HttpMethod.GET, "/api/stays/" + ID + "/cats"),
            PATH.matcher(HttpMethod.GET, "/api/stays/" + ID + "/actual-movements"),
            PATH.matcher(HttpMethod.GET, "/api/operations/preparation"),
            PATH.matcher(HttpMethod.GET, "/api/operations/arrivals"),
            PATH.matcher(HttpMethod.GET, "/api/operations/departures"),
            PATH.matcher(HttpMethod.GET, "/api/owners/search"),
            PATH.matcher(HttpMethod.GET, "/api/owners/" + ID + "/lookup"),
            PATH.matcher(HttpMethod.GET, "/api/owners/" + ID + "/detail"),
            PATH.matcher(HttpMethod.GET, "/api/owners/" + ID + "/cats"),
            PATH.matcher(HttpMethod.GET, "/api/owners/" + ID + "/stays"),
            PATH.matcher(HttpMethod.GET, "/api/cats/search"),
            PATH.matcher(HttpMethod.GET, "/api/cats/" + ID),
            PATH.matcher(HttpMethod.GET, "/api/cats/" + ID + "/detail"),
            PATH.matcher(HttpMethod.GET, "/api/cats/" + ID + "/stays"),
            PATH.matcher(HttpMethod.GET, "/api/vets/search"),
            PATH.matcher(HttpMethod.GET, "/api/cat-profile-options"),
            PATH.matcher(HttpMethod.GET, "/api/food-brands"),
            PATH.matcher(HttpMethod.GET, "/api/food-brands/varieties"),
            PATH.matcher(HttpMethod.GET, "/api/nightly-reference-rates"),
            PATH.matcher(HttpMethod.GET, "/api/nightly-reference-rates/periods"),
            PATH.matcher(HttpMethod.GET, "/api/transfer-rate"),
            PATH.matcher(HttpMethod.GET, "/api/litter-rate"),
            PATH.matcher(HttpMethod.POST, "/api/owners"),
            PATH.matcher(HttpMethod.POST, "/api/cats"),
            PATH.matcher(HttpMethod.POST, "/api/stays"),
            PATH.matcher(HttpMethod.POST, "/api/stays/pricing-preview"),
            PATH.matcher(HttpMethod.PATCH, "/api/stays/" + ID + "/cancel"),
            PATH.matcher(HttpMethod.POST, "/api/practice/runs/current/records"));

    private final PracticeRuns runs;

    public PracticeRequestFilter(PracticeRuns runs) {
        this.runs = runs;
    }

    public static boolean isPracticeRequest(HttpServletRequest request) {
        return PRACTICE_API.matches(request) || hasMarker(request);
    }

    public static boolean hasMarker(HttpServletRequest request) {
        return request.getHeader(HANDLE_HEADER) != null || !markers(request).isEmpty();
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        var marker = markers(request);
        var handles = Collections.list(request.getHeaders(HANDLE_HEADER));
        if (marker.isEmpty() && handles.isEmpty() && !PRACTICE_API.matches(request)) {
            chain.doFilter(request, response);
            return;
        }
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        if (STATUS.matches(request) || ALLOCATE.matches(request) || RELEASE.matches(request)) {
            if (!marker.isEmpty() || handles.size() > 1 || (STATUS.matches(request) && !handles.isEmpty())) {
                reject(response, PracticeError.PRACTICE_EXPIRED);
                return;
            }
            chain.doFilter(request, response);
            return;
        }
        if (!marker.equals(List.of("true")) || handles.size() != 1 || runs == null) {
            reject(response, PracticeError.PRACTICE_EXPIRED);
            return;
        }
        if (ALLOWED.stream().noneMatch(matcher -> matcher.matches(request))) {
            reject(response, PracticeError.PRACTICE_FORBIDDEN);
            return;
        }
        var authentication = SecurityContextHolder.getContext().getAuthentication();
        var accountId = DatabaseUserDetailsService.authenticatedAccountId(authentication);
        if (accountId == null) {
            reject(response, PracticeError.PRACTICE_EXPIRED);
            return;
        }
        var role = authentication.getAuthorities().stream()
                .anyMatch(authority -> authority.getAuthority().equals("ROLE_ADMIN"))
                ? UserRole.ADMIN : UserRole.STAFF;
        PracticeRuns.Lease lease;
        try {
            lease = runs.acquire(accountId, handles.getFirst());
        } catch (PracticeRuns.Failure failure) {
            reject(response, failure.error());
            return;
        }
        try (lease) {
            PracticeContext.enter(lease.dataSource(), role);
            try {
                chain.doFilter(request, response);
            } catch (ServletException | RuntimeException failure) {
                if (response.isCommitted() || !missingPracticeSchema(failure)) throw failure;
                reject(response, PracticeError.PRACTICE_EXPIRED);
            } finally {
                PracticeContext.clear();
            }
        }
    }

    private static boolean missingPracticeSchema(Throwable failure) {
        for (Throwable cause = failure; cause != null; cause = cause.getCause()) {
            if (cause instanceof SQLException sql) {
                // MySQL reports a missing database, default database or table after external cleanup.
                int code = sql.getErrorCode();
                if (code == 1049 || code == 1046 || code == 1146) return true;
            }
        }
        return false;
    }

    private static List<String> markers(HttpServletRequest request) {
        String query = request.getQueryString();
        if (query == null) return List.of();
        var values = new ArrayList<String>();
        for (String parameter : query.split("&")) {
            var pair = parameter.split("=", 2);
            if (MARKER.equals(decode(pair[0]))) values.add(pair.length == 2 ? decode(pair[1]) : "");
        }
        return values;
    }

    private static String decode(String part) {
        try {
            return URLDecoder.decode(part, StandardCharsets.UTF_8);
        } catch (IllegalArgumentException malformedEncoding) {
            return "";
        }
    }

    public static void reject(HttpServletResponse response, PracticeError error) throws IOException {
        response.setStatus(error.status().value());
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.getWriter().write("{\"code\":\"" + error.name() + "\"}");
    }
}
