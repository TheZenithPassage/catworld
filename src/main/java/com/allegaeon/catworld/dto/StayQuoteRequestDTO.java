package com.allegaeon.catworld.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

public record StayQuoteRequestDTO(
        @NotNull LocalDateTime startAt,
        @NotNull LocalDateTime endAt,
        @Positive int catCount,
        LocalDate selectedRateEffectiveFrom,
        BigDecimal specialNightlyAmount,
        Boolean arrivalTransferRequired,
        Boolean departureTransferRequired,
        Boolean transferWaived,
        LitterMode litterMode,
        BigDecimal litterAmount,
        BigDecimal litterQuantityKg,
        BigDecimal adjustmentAmount,
        String adjustmentReason
) {
    public StayQuoteRequestDTO {
        arrivalTransferRequired = Boolean.TRUE.equals(arrivalTransferRequired);
        departureTransferRequired = Boolean.TRUE.equals(departureTransferRequired);
        transferWaived = Boolean.TRUE.equals(transferWaived);
    }

    public enum LitterMode {
        OMITTED, ESTIMATE_PENDING, AMOUNT, WAIVED, ESTIMATE_ACCEPTED;

        public boolean usesEstimate() {
            return this == ESTIMATE_PENDING || this == ESTIMATE_ACCEPTED;
        }
    }
}
