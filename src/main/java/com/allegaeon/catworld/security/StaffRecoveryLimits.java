package com.allegaeon.catworld.security;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@Component
@RequiredArgsConstructor
class StaffRecoveryLimits {
    private static final Duration WINDOW = Duration.ofMinutes(1);
    private static final int MAX_REQUESTS = 30;
    private static final int MAX_REQUESTS_PER_NAME = 3;
    private static final int MAX_DELIVERIES = 6;
    private final Clock clock;
    private final Map<String, Integer> requestsPerName = new HashMap<>();
    private final Set<String> deliveryAddresses = new HashSet<>();
    private Instant requestWindowEnd = Instant.MIN;
    private Instant deliveryWindowEnd = Instant.MIN;
    private int requests;

    synchronized boolean admitRequest(String username) {
        var now = clock.instant();
        if (!now.isBefore(requestWindowEnd)) {
            requestWindowEnd = now.plus(WINDOW);
            requests = 0;
            requestsPerName.clear();
        }
        if (requests >= MAX_REQUESTS) return false;
        var key = SessionDigest.sha256(username);
        var count = requestsPerName.getOrDefault(key, 0);
        if (count >= MAX_REQUESTS_PER_NAME) return false;
        requests++;
        requestsPerName.put(key, count + 1);
        return true;
    }

    synchronized boolean admitDelivery(String address) {
        var now = clock.instant();
        if (!now.isBefore(deliveryWindowEnd)) {
            deliveryWindowEnd = now.plus(WINDOW);
            deliveryAddresses.clear();
        }
        if (deliveryAddresses.size() >= MAX_DELIVERIES) return false;
        return deliveryAddresses.add(SessionDigest.sha256(address.toLowerCase(Locale.ROOT)));
    }
}
