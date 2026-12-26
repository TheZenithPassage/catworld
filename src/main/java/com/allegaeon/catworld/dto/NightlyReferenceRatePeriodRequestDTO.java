package com.allegaeon.catworld.dto;

import com.allegaeon.catworld.model.NightlyReferenceRateKey;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Map;

public record NightlyReferenceRatePeriodRequestDTO(
        @NotNull LocalDate effectiveFrom,
        @NotNull Map<NightlyReferenceRateKey, BigDecimal> rates
) {
}
