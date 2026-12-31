package com.allegaeon.catworld.security;

import jakarta.annotation.PreDestroy;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

@Service
@RequiredArgsConstructor
@Slf4j
public class StaffPasswordResetRequests {
    private static final int MAX_USERNAME_LENGTH = 255;
    private final StaffRecoveryLimits limits;
    private final StaffPasswordResets resets;
    private final StaffRecoveryMail mail;
    private final ThreadPoolExecutor delivery = new ThreadPoolExecutor(1, 1, 0, TimeUnit.SECONDS,
            new ArrayBlockingQueue<>(8), Thread.ofPlatform().daemon().name("staff-password-recovery").factory());

    public void request(String username, String language) {
        var name = username == null || username.length() > MAX_USERNAME_LENGTH
                ? "" : DatabaseUserDetailsService.normalizeUsername(username);
        if (!limits.admitRequest(name) || name.isEmpty() || !mail.available()) return;
        try {
            delivery.execute(() -> send(name, "en".equals(language) ? "en" : "es"));
        } catch (RejectedExecutionException queueFull) {
            // The caller always receives the same response, including when delivery is busy.
        }
    }

    private void send(String username, String language) {
        try {
            resets.issue(username).ifPresent(link -> mail.sendPasswordReset(link.email(), link.token(), language));
        } catch (RuntimeException failed) {
            log.warn("A staff password recovery request could not be processed");
        }
    }

    @PreDestroy
    void stop() {
        delivery.shutdownNow();
    }
}
