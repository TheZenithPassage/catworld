package com.allegaeon.catworld.config;

import com.allegaeon.catworld.controller.PublicSiteMemoriesController;
import com.allegaeon.catworld.practice.PracticeRequestFilter;
import com.allegaeon.catworld.practice.PracticeRuns;
import com.allegaeon.catworld.security.DatabaseUserDetailsService;
import com.allegaeon.catworld.security.DemoRequestFilter;
import com.allegaeon.catworld.security.StaffLoginAuthenticationManager;
import com.allegaeon.catworld.security.StaffLoginRateLimitedException;
import com.allegaeon.catworld.security.StaffSessionRequestFilter;
import com.allegaeon.catworld.security.StaffSessions;
import com.allegaeon.catworld.service.DemoActivityService;
import com.allegaeon.catworld.service.PublicSiteMemories;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.security.authentication.AccountStatusUserDetailsChecker;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.ProviderManager;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.intercept.AuthorizationFilter;
import org.springframework.security.web.context.RequestAttributeSecurityContextRepository;
import org.springframework.security.web.csrf.CsrfException;
import org.springframework.security.web.csrf.CsrfFilter;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.time.Clock;
import java.util.List;

import static com.allegaeon.catworld.controller.PublicSiteAdminController.GUIDE_REVISION_HEADER;
import static com.allegaeon.catworld.controller.StayController.STAYS_REFRESH_HEADER;
import static com.allegaeon.catworld.controller.UpcomingStaysController.REFRESH_HEADER;

@Configuration
@RequiredArgsConstructor
@EnableConfigurationProperties(CatWorldSecurityProperties.class)
public class SecurityConfig {

    private final CatWorldSecurityProperties securityProperties;

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http, ObjectProvider<DemoActivityService> demoActivity,
                                            ObjectProvider<PracticeRuns> practiceRuns,
                                            ObjectProvider<PublicSiteMemories> memories,
                                            StaffSessions staffSessions, DatabaseUserDetailsService accounts,
                                            AuthenticationManager authenticationManager, Clock clock)
            throws Exception {
        DemoActivityService activity = demoActivity.getIfAvailable();
        DemoRequestFilter demoFilter = activity == null ? null : new DemoRequestFilter(activity);
        AuthenticationEntryPoint entryPoint = authenticationEntryPoint(demoFilter);
        http.addFilterAfter(new PracticeRequestFilter(practiceRuns.getIfAvailable()), AuthorizationFilter.class);
        // MVC parses and potentially spools multipart bodies before invoking the controller.
        var upload = PathPatternRequestMatcher.withDefaults().matcher(HttpMethod.POST, PublicSiteMemoriesController.PATH);
        http.addFilterAfter((request, response, chain) -> {
            if (upload.matches((HttpServletRequest) request)) {
                var service = memories.getIfAvailable();
                if (service == null || !service.canReceiveVideo()) {
                    ((HttpServletResponse) response).setStatus(service == null
                            ? HttpServletResponse.SC_NOT_FOUND : HttpServletResponse.SC_SERVICE_UNAVAILABLE);
                    return;
                }
            }
            chain.doFilter(request, response);
        }, PracticeRequestFilter.class);
        if (demoFilter != null) {
            http.addFilterAfter(demoFilter, PracticeRequestFilter.class);
            http.csrf(AbstractHttpConfigurer::disable);
            http.sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS));
        } else {
            http.sessionManagement(session -> session.requireExplicitAuthenticationStrategy(true));
            http.securityContext(context -> context.securityContextRepository(staffSessions.contexts()));
            http.addFilterBefore(new StaffSessionRequestFilter(staffSessions, accounts, clock), CsrfFilter.class);
            http.csrf(csrf -> csrf.csrfTokenRepository(staffSessions.tokens())
                    .csrfTokenRequestHandler(staffSessions.tokenHandler())
                    .requireCsrfProtectionMatcher(StaffSessionRequestFilter::requiresCsrf));
        }
        return http
                .authenticationManager(authenticationManager)
                .cors(Customizer.withDefaults())
                .requestCache(AbstractHttpConfigurer::disable)
                .authorizeHttpRequests(auth -> {
                    if (demoFilter == null) {
                        auth.requestMatchers(HttpMethod.GET, StaffSessions.PATH).permitAll()
                                .requestMatchers(HttpMethod.POST, StaffSessions.PATH, StaffSessions.VERIFY_RECOVERY_EMAIL_PATH,
                                        StaffSessions.REQUEST_PASSWORD_RESET_PATH, StaffSessions.CONFIRM_PASSWORD_RESET_PATH).permitAll();
                    } else {
                        auth.requestMatchers(StaffSessions.PATH, StaffSessions.PASSWORD_PATH,
                                StaffSessions.RECOVERY_EMAIL_PATH, StaffSessions.VERIFY_RECOVERY_EMAIL_PATH,
                                StaffSessions.REQUEST_PASSWORD_RESET_PATH, StaffSessions.CONFIRM_PASSWORD_RESET_PATH).denyAll();
                    }
                    auth
                        .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()
                        .requestMatchers("/api/practice/**").hasAnyRole("ADMIN", "STAFF")
                        .requestMatchers(HttpMethod.GET, "/api/nightly-reference-rates",
                                "/api/nightly-reference-rates/periods", "/api/operations/arrivals",
                                "/api/operations/departures", "/api/operations/preparation",
                                "/api/food-brands", "/api/food-brands/varieties", "/api/cat-profile-options", "/api/litter-rate")
                        .hasAnyRole("ADMIN", "STAFF")
                        .requestMatchers(HttpMethod.POST, "/api/cat-profile-options").hasRole("ADMIN")
                        .requestMatchers("/api/cat-profile-options/manage/**").hasRole("ADMIN")
                        .requestMatchers("/api/nightly-reference-rates/**", "/api/litter-rate").hasRole("ADMIN")
                        .requestMatchers(
                                HttpMethod.GET,
                                "/api/sensitive-economic-activity"
                        ).hasRole("ADMIN")
                        .requestMatchers(
                                HttpMethod.DELETE,
                                "/api/stays/*/payments/*"
                        ).hasRole("ADMIN")
                        .requestMatchers("/api/stays/*/actual-movements/**").hasAnyRole("ADMIN", "STAFF")
                        .requestMatchers("/api/cat-intake/**").hasRole("ADMIN")
                        .requestMatchers("/api/payments/**").hasRole("ADMIN")
                        .requestMatchers("/api/users/**").hasRole("ADMIN")
                        .requestMatchers("/api/admin/public-site", "/api/admin/public-site/**").hasRole("ADMIN")
                        .requestMatchers("/api/operations/tasks", "/api/operations/tasks/**")
                        .hasAnyRole("ADMIN", "STAFF")
                        .requestMatchers("/api/**").authenticated()
                        .anyRequest().permitAll();
                })
                .exceptionHandling(exceptions -> exceptions
                        .authenticationEntryPoint(entryPoint)
                        .accessDeniedHandler((request, response, accessDeniedException) -> {
                            if (accessDeniedException instanceof CsrfException) {
                                StaffSessionRequestFilter.csrfInvalid(response);
                            } else {
                                StaffSessionRequestFilter.forbidden(response);
                            }
                        })
                )
                .httpBasic(basic -> basic
                        .securityContextRepository(new RequestAttributeSecurityContextRepository())
                        .authenticationEntryPoint(entryPoint))
                .formLogin(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable)
                .build();
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return PasswordEncoderFactories.createDelegatingPasswordEncoder();
    }

    @Bean
    AuthenticationManager authenticationManager(DatabaseUserDetailsService accounts, PasswordEncoder passwordEncoder,
                                                Clock clock, @Value("${catworld.demo.enabled:false}") boolean demoEnabled) {
        var provider = new DaoAuthenticationProvider(accounts);
        provider.setPasswordEncoder(passwordEncoder);
        var manager = new ProviderManager(provider);
        if (demoEnabled) return manager;

        // Verify passwords before reporting account status, as with an unknown name.
        provider.setPreAuthenticationChecks(user -> {});
        provider.setPostAuthenticationChecks(new AccountStatusUserDetailsChecker());
        return new StaffLoginAuthenticationManager(manager, clock);
    }

    @Bean
    CorsConfigurationSource corsConfigurationSource(@Value("${catworld.demo.enabled:false}") boolean demoEnabled) {
        var configuration = new CorsConfiguration();

        configuration.setAllowedOrigins(securityProperties.corsAllowedOrigins());
        configuration.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        configuration.setAllowedHeaders(List.of("Authorization", "Content-Type", "Accept",
                PracticeRequestFilter.HANDLE_HEADER, StaffSessions.ACCOUNT_HEADER, StaffSessions.CSRF_HEADER,
                StaffSessions.BACKGROUND_HEADER, GUIDE_REVISION_HEADER));
        configuration.setAllowCredentials(!demoEnabled);
        configuration.setExposedHeaders(List.of("WWW-Authenticate", REFRESH_HEADER, STAYS_REFRESH_HEADER,
                GUIDE_REVISION_HEADER));

        var source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/api/**", configuration);

        return source;
    }

    private AuthenticationEntryPoint authenticationEntryPoint(DemoRequestFilter demoFilter) {
        return (request, response, authException) -> {
            if (authException instanceof StaffLoginRateLimitedException paused) {
                StaffSessionRequestFilter.signInThrottled(response, paused.retryAfterSeconds());
                return;
            }
            if (demoFilter != null && demoFilter.rejectStaleWriteOnAuthenticationFailure(request, response)) {
                return;
            }
            if (demoFilter != null || request.getHeader(HttpHeaders.AUTHORIZATION) != null) {
                response.setHeader(HttpHeaders.WWW_AUTHENTICATE, "Basic");
            }
            StaffSessionRequestFilter.unauthorized(response);
        };
    }
}
