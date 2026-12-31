package com.allegaeon.catworld.config;

import com.allegaeon.catworld.security.DemoRequestFilter;
import com.allegaeon.catworld.practice.PracticeError;
import com.allegaeon.catworld.practice.PracticeRequestFilter;
import com.allegaeon.catworld.service.CatIntakeService;
import com.allegaeon.catworld.service.DemoActivityService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.intercept.AuthorizationFilter;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.security.web.util.matcher.OrRequestMatcher;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsUtils;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.List;

@Configuration
public class CatIntakeSecurityConfig {
    @Bean
    @Order(1)
    SecurityFilterChain catIntakeLinkSecurity(HttpSecurity http, CatIntakeService intake,
                                             ObjectProvider<DemoActivityService> demoActivity) throws Exception {
        var paths = PathPatternRequestMatcher.withDefaults();
        var activity = demoActivity.getIfAvailable();
        String formPath = "/api/intake/request";
        String submissionPath = "/api/intake/submissions";
        String photoPath = "/api/intake/photos/{id}";
        String previewPath = "/api/intake/photo-preview";
        var read = paths.matcher(HttpMethod.GET, formPath);
        var photo = paths.matcher(HttpMethod.GET, photoPath);
        var submit = paths.matcher(HttpMethod.POST, submissionPath);
        var upload = new OrRequestMatcher(submit, paths.matcher(HttpMethod.POST, previewPath));
        var options = new OrRequestMatcher(paths.matcher(HttpMethod.OPTIONS, formPath),
                paths.matcher(HttpMethod.OPTIONS, submissionPath), paths.matcher(HttpMethod.OPTIONS, photoPath),
                paths.matcher(HttpMethod.OPTIONS, previewPath));
        var recipientCors = new CorsConfiguration();
        recipientCors.setAllowedOrigins(List.of(intake.recipientOrigin()));
        recipientCors.setAllowedMethods(List.of(HttpMethod.GET.name(), HttpMethod.POST.name()));
        recipientCors.setAllowedHeaders(List.of(HttpHeaders.AUTHORIZATION, HttpHeaders.CONTENT_TYPE));
        recipientCors.setAllowCredentials(false);
        return http.securityMatcher(new OrRequestMatcher(read, photo, upload,
                        request -> CorsUtils.isPreFlightRequest(request) && options.matches(request)))
                .csrf(AbstractHttpConfigurer::disable)
                .cors(cors -> cors.configurationSource(request -> recipientCors))
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth.anyRequest().permitAll())
                .addFilterBefore(new OncePerRequestFilter() {
                    @Override
                    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                                    FilterChain chain) throws ServletException, IOException {
                        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
                        if (PracticeRequestFilter.hasMarker(request)) {
                            PracticeRequestFilter.reject(response, PracticeError.PRACTICE_FORBIDDEN);
                            return;
                        }
                        if (upload.matches(request) && !intake.hasOpenLink(request.getHeader(HttpHeaders.AUTHORIZATION))) {
                            response.setStatus(HttpServletResponse.SC_NOT_FOUND);
                            return;
                        }
                        if (activity != null && submit.matches(request)) {
                            DemoRequestFilter.trackWrite(activity, request, response, chain);
                        } else {
                            chain.doFilter(request, response);
                        }
                    }
                }, AuthorizationFilter.class)
                .build();
    }
}
