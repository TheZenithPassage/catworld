package com.allegaeon.catworld.model;

import com.fasterxml.jackson.annotation.JsonFormat;
import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

@Embeddable
public record StayQuotePricing(
        @Column(name = "quoted_start_at", updatable = false) LocalDateTime startAt,
        @Column(name = "quoted_end_at", updatable = false) LocalDateTime endAt,
        @Column(name = "quoted_nights", updatable = false) Long numberOfNights,
        @Column(name = "quoted_rate_effective_from", updatable = false) LocalDate rateEffectiveFrom,
        @Column(name = "quoted_nightly_amount", precision = 19, scale = 0, updatable = false)
        @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal nightlyAmount,
        @Column(name = "quoted_special_nightly", updatable = false) Boolean specialNightly,
        @Column(name = "quoted_accommodation_amount", precision = 19, scale = 0, updatable = false)
        @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal accommodationAmount,
        @Column(name = "quoted_arrival_transfer", updatable = false) Boolean arrivalTransferRequired,
        @Column(name = "quoted_departure_transfer", updatable = false) Boolean departureTransferRequired,
        @Column(name = "quoted_transfer_waived", updatable = false) Boolean transferWaived,
        @Column(name = "quoted_transfer_rate", precision = 19, scale = 0, updatable = false)
        @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal transferRate,
        @Column(name = "quoted_transfer_amount", precision = 19, scale = 0, updatable = false)
        @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal transferAmount,
        @Column(name = "quoted_litter_mode", length = 20, updatable = false) String litterMode,
        @Column(name = "quoted_litter_amount", precision = 19, scale = 0, updatable = false)
        @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal litterAmount,
        @Column(name = "quoted_litter_kg", precision = 22, scale = 3, updatable = false)
        @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal litterQuantityKg,
        @Column(name = "quoted_litter_rate", precision = 19, scale = 0, updatable = false)
        @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal litterRatePerKg,
        @Column(name = "quoted_subtotal", precision = 19, scale = 0, updatable = false)
        @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal subtotal,
        @Column(name = "quoted_adjustment_amount", precision = 19, scale = 0, updatable = false)
        @JsonFormat(shape = JsonFormat.Shape.STRING) BigDecimal adjustmentAmount,
        @Column(name = "quoted_adjustment_reason", columnDefinition = "TEXT", updatable = false) String adjustmentReason,
        @Column(name = "quoted_adjustment_reason_code", length = 20, updatable = false) String adjustmentReasonCode
) {}
