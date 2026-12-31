package com.allegaeon.catworld.service;

import com.allegaeon.catworld.dto.DemoStatusResponseDTO;
import com.allegaeon.catworld.repository.DemoResetRepository;
import com.allegaeon.catworld.repository.UserAccountRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;

import static com.allegaeon.catworld.dto.DemoStatusResponseDTO.ResetState.*;

@Service
@ConditionalOnProperty(name = "catworld.demo.enabled", havingValue = "true")
@RequiredArgsConstructor
public class DemoResetService {
    private static final ZoneId QUOTA_ZONE = ZoneId.of("Europe/Madrid");
    private static final Duration COOLDOWN_DURATION = Duration.ofMinutes(2);
    private static final int DAILY_IP_LIMIT = 3;
    private static final int DAILY_GLOBAL_LIMIT = 6;

    private final DemoResetRepository resets;
    private final DemoActivityService activity;
    private final UserAccountRepository accounts;
    private final Clock clock;

    @Transactional(readOnly = true)
    public DemoStatusResponseDTO getStatus(String clientIp) {
        return getStatus(resets.readState(false), clientIp, clock.instant());
    }

    @Transactional
    public DemoStatusResponseDTO requestReset(String clientIp) {
        var state = resets.readState(true);
        Instant now = clock.instant();
        var status = getStatus(state, clientIp, now);
        if (status.resetState() == AVAILABLE) {
            LocalDate quotaDay = now.atZone(QUOTA_ZONE).toLocalDate();
            resets.accept(clientIp, LocalDateTime.ofInstant(now, ZoneOffset.UTC),
                    quotaDay, quotaDay.equals(state.quotaDay()));
            return new DemoStatusResponseDTO(status.hasAdditionalAccounts(), status.nextScheduledCheckAt(),
                    QUEUED, null, status.refreshAfterMs());
        }
        return status;
    }

    private DemoStatusResponseDTO getStatus(DemoResetRepository.ResetState state, String clientIp, Instant now) {
        boolean hasAdditionalAccounts = accounts.existsByUsernameNot(activity.sharedUsername());
        Instant nextScheduledCheck = now.truncatedTo(ChronoUnit.HOURS).plus(1, ChronoUnit.HOURS);
        if (state.queued()) {
            return statusResponse(hasAdditionalAccounts, nextScheduledCheck, QUEUED, null, now);
        }
        if (!activity.needsReset()) {
            return statusResponse(hasAdditionalAccounts, nextScheduledCheck, CLEAN, null, now);
        }
        LocalDate quotaDay = now.atZone(QUOTA_ZONE).toLocalDate();
        if (quotaDay.equals(state.quotaDay())
                && (state.acceptedCount() >= DAILY_GLOBAL_LIMIT || resets.acceptedFromIp(clientIp) >= DAILY_IP_LIMIT)) {
            Instant midnight = quotaDay.plusDays(1).atStartOfDay(QUOTA_ZONE).toInstant();
            return statusResponse(hasAdditionalAccounts, nextScheduledCheck, LIMIT_REACHED, midnight, now);
        }
        if (state.acceptedAt() != null) {
            Instant cooldownEnd = state.acceptedAt().toInstant(ZoneOffset.UTC).plus(COOLDOWN_DURATION);
            if (now.isBefore(cooldownEnd)) {
                return statusResponse(hasAdditionalAccounts, nextScheduledCheck, COOLDOWN, cooldownEnd, now);
            }
        }
        return statusResponse(hasAdditionalAccounts, nextScheduledCheck, AVAILABLE, null, now);
    }

    private DemoStatusResponseDTO statusResponse(boolean hasAdditionalAccounts, Instant nextScheduledCheck,
                                                DemoStatusResponseDTO.ResetState resetState, Instant resetAvailableAt,
                                                Instant now) {
        Instant refreshAt = resetAvailableAt != null && resetAvailableAt.isBefore(nextScheduledCheck)
                ? resetAvailableAt : nextScheduledCheck;
        return new DemoStatusResponseDTO(hasAdditionalAccounts, nextScheduledCheck, resetState, resetAvailableAt,
                Duration.between(now, refreshAt).toMillis());
    }
}
