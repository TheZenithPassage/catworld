package com.allegaeon.catworld.dto;

import com.allegaeon.catworld.dto.StayQuoteRequestDTO.LitterMode;
import com.fasterxml.jackson.annotation.JsonFormat;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public record StayQuoteResponseDTO(
        long numberOfNights,
        List<RateOption> rateOptions,
        boolean rateTie,
        LocalDate selectedRateEffectiveFrom,
        @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal nightlyAmount,
        @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal accommodationAmount,
        @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal transferRate,
        @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal transferAmount,
        boolean transferRateUnavailable,
        LitterMode litterMode,
        @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal litterAmount,
        LitterEstimate litterEstimate,
        @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal adjustmentAmount,
        String adjustmentReason,
        @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal subtotal,
        @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal total,
        Rounding rounding,
        String version
) {
    public record RateOption(
            LocalDate effectiveFrom,
            long nights,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal nightlyRate
    ) {}

    public record LitterEstimate(
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal quantityKg,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal ratePerKg,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal amount
    ) {}

    public record Rounding(
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal baseAmount,
            boolean includesLitterEstimate,
            RoundingOption lower,
            RoundingOption upper
    ) {}

    public record RoundingOption(
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal total,
            @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal adjustmentAmount
    ) {}
}
