package com.allegaeon.catworld.config;

import com.allegaeon.catworld.security.DemoRequestFilter;
import com.allegaeon.catworld.practice.PracticeRequestFilter;
import com.allegaeon.catworld.practice.PracticeRuns;
import com.allegaeon.catworld.service.DemoActivityService;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.intercept.AuthorizationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.List;

import static com.allegaeon.catworld.controller.StayController.STAYS_REFRESH_HEADER;
import static com.allegaeon.catworld.controller.UpcomingStaysController.REFRESH_HEADER;

@Configuration
@RequiredArgsConstructor
@EnableConfigurationProperties(CatWorldSecurityProperties.class)
public class SecurityConfig {

    private final CatWorldSecurityProperties securityProperties;

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http, ObjectProvider<DemoActivityService> demoActivity,
                                            ObjectProvider<PracticeRuns> practiceRuns)
            throws Exception {
        DemoActivityService activity = demoActivity.getIfAvailable();
        DemoRequestFilter demoFilter = activity == null ? null : new DemoRequestFilter(activity);
        http.addFilterAfter(new PracticeRequestFilter(practiceRuns.getIfAvailable()), AuthorizationFilter.class);
        if (demoFilter != null) {
            http.addFilterAfter(demoFilter, PracticeRequestFilter.class);
        }
        return http
                .csrf(AbstractHttpConfigurer::disable)
                .cors(Customizer.withDefaults())
                .sessionManagement(session ->
                        session.sessionCreationPolicy(SessionCreationPolicy.STATELESS)
                )
                .authorizeHttpRequests(auth -> auth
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
                        .anyRequest().permitAll()
                )
                .exceptionHandling(exceptions -> exceptions
                        .accessDeniedHandler((request, response, accessDeniedException) -> {
                            response.setStatus(HttpServletResponse.SC_FORBIDDEN);
                            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                            response.setCharacterEncoding("UTF-8");
                            response.getWriter().write("{\"error\":\"Forbidden\"}");
                        })
                )
                .httpBasic(basic ->
                        basic.authenticationEntryPoint(authenticationEntryPoint(demoFilter))
                )
                .formLogin(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable)
                .build();
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return PasswordEncoderFactories.createDelegatingPasswordEncoder();
    }

    @Bean
    CorsConfigurationSource corsConfigurationSource() {
        var configuration = new CorsConfiguration();

        configuration.setAllowedOrigins(securityProperties.corsAllowedOrigins());
        configuration.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        configuration.setAllowedHeaders(List.of("Authorization", "Content-Type", "Accept",
                PracticeRequestFilter.HANDLE_HEADER));
        configuration.setExposedHeaders(List.of("WWW-Authenticate", REFRESH_HEADER, STAYS_REFRESH_HEADER));

        var source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/api/**", configuration);

        return source;
    }

    private AuthenticationEntryPoint authenticationEntryPoint(DemoRequestFilter demoFilter) {
        return (request, response, authException) -> {
            if (demoFilter != null && demoFilter.rejectStaleWriteOnAuthenticationFailure(request, response)) {
                return;
            }
            response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            response.setCharacterEncoding("UTF-8");
            response.setHeader("WWW-Authenticate", "Basic");

            response.getWriter().write("{\"error\":\"Unauthorized\"}");
        };
    }
}
