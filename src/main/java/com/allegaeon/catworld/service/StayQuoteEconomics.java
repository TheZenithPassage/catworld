package com.allegaeon.catworld.service;

import com.allegaeon.catworld.dto.StayQuoteRequestDTO;
import com.allegaeon.catworld.dto.StayQuoteRequestDTO.LitterMode;
import com.allegaeon.catworld.dto.StayQuoteResponseDTO;
import com.allegaeon.catworld.dto.StayQuoteResponseDTO.LitterEstimate;
import com.allegaeon.catworld.dto.StayQuoteResponseDTO.RateOption;
import com.allegaeon.catworld.dto.StayQuoteResponseDTO.Rounding;
import com.allegaeon.catworld.dto.StayQuoteResponseDTO.RoundingOption;
import com.allegaeon.catworld.exception.BadRequestException;
import com.allegaeon.catworld.exception.StalePricingConfirmationException;
import com.allegaeon.catworld.validation.WholeMonetaryAmount;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.HexFormat;
import java.util.List;

final class StayQuoteEconomics {
    private static final BigDecimal ZERO = BigDecimal.ZERO;
    private static final BigDecimal HALF_KILOGRAM = new BigDecimal("0.5");
    private static final BigDecimal ROUNDING_INTERVAL = BigDecimal.valueOf(5000);

    private StayQuoteEconomics() {}

    static StayQuoteResponseDTO calculate(StayQuoteRequestDTO request, List<RateOption> rateOptions,
            BigDecimal transferRate, BigDecimal litterRate) {
        long nights = scheduledNights(request);
        List<RateOption> options = rateOptions.stream()
                .map(option -> new RateOption(option.effectiveFrom(), option.nights(), configuredRate(option.nightlyRate())))
                .toList();
        Accommodation accommodation = accommodation(request, options, nights);
        Transfer transfer = transfer(request.arrivalTransferRequired(), request.departureTransferRequired(),
                request.transferWaived(), transferRate);
        wholePesos(transfer.amount(), "Transfer amount", false);
        Litter litter = litter(request, litterRate, nights);
        BigDecimal adjustment = request.adjustmentAmount() == null ? ZERO
                : wholePesos(request.adjustmentAmount(), "Adjustment", true);
        String reason = request.adjustmentReason() == null || request.adjustmentReason().isBlank()
                ? null : request.adjustmentReason().strip();

        BigDecimal subtotal = accommodation.amount() == null || litter.amount() == null
                ? null : wholePesos(accommodation.amount().add(transfer.amount()).add(litter.amount()), "Subtotal", false);
        BigDecimal total = subtotal == null ? null : wholePesos(subtotal.add(adjustment), "Quote total", false);
        Rounding rounding = rounding(subtotal, litter);
        String version = version(request.startAt(), request.endAt(), request.catCount(), options,
                accommodation, request.arrivalTransferRequired(), request.departureTransferRequired(),
                request.transferWaived(), transfer, litter, adjustment, reason);
        return new StayQuoteResponseDTO(nights, options, accommodation.tie(), accommodation.effectiveFrom(),
                accommodation.nightlyAmount(), accommodation.amount(), transfer.rate(), transfer.amount(),
                transfer.unavailable(), litter.mode(), litter.amount(), litter.estimate(), adjustment, reason,
                subtotal, total, rounding, version);
    }

    static long scheduledNights(StayQuoteRequestDTO request) {
        if (request.startAt() == null || request.endAt() == null || !request.startAt().isBefore(request.endAt())) {
            throw new BadRequestException("End time must be after start time");
        }
        if (request.catCount() < 1) {
            throw new BadRequestException("A stay must contain at least one cat");
        }
        return ChronoUnit.DAYS.between(request.startAt().toLocalDate(), request.endAt().toLocalDate());
    }

    private static Accommodation accommodation(StayQuoteRequestDTO request, List<RateOption> options, long nights) {
        if (request.specialNightlyAmount() != null) {
            BigDecimal special = wholePesos(request.specialNightlyAmount(), "Special nightly amount", false);
            return new Accommodation(selectRate(null, options).tie(), null, special, accommodationAmount(special, nights));
        }
        var selection = selectRate(request.selectedRateEffectiveFrom(), options);
        BigDecimal nightlyRate = selection.nightlyRate();
        return new Accommodation(selection.tie(), selection.effectiveFrom(), nightlyRate,
                nightlyRate == null ? null : accommodationAmount(nightlyRate, nights));
    }

    static RateSelection selectRate(LocalDate selectedRateEffectiveFrom, List<RateOption> options) {
        boolean tie = options.size() > 1 && options.getFirst().nights() == options.get(1).nights();
        RateOption selected = null;
        if (selectedRateEffectiveFrom != null) {
            selected = options.stream()
                    .filter(option -> option.effectiveFrom().equals(selectedRateEffectiveFrom))
                    .findFirst().orElseThrow(StalePricingConfirmationException::new);
        } else if (!options.isEmpty() && !tie) {
            selected = options.getFirst();
        }
        return new RateSelection(tie, selected);
    }

    private static BigDecimal accommodationAmount(BigDecimal nightlyRate, long nights) {
        return wholePesos(nightlyRate.multiply(BigDecimal.valueOf(nights)), "Accommodation amount", false);
    }

    static Transfer transfer(boolean arrival, boolean departure, boolean waived, BigDecimal rate) {
        int legs = (arrival ? 1 : 0) + (departure ? 1 : 0);
        if (legs == 0) {
            return new Transfer(null, ZERO, false);
        }
        BigDecimal configured = configuredRate(rate);
        if (waived) {
            return new Transfer(configured, ZERO, false);
        }
        return configured == null ? new Transfer(null, ZERO, true)
                : new Transfer(configured, configured.multiply(BigDecimal.valueOf(legs)), false);
    }

    private static Litter litter(StayQuoteRequestDTO request, BigDecimal rate, long nights) {
        LitterMode mode = request.litterMode() == null ? LitterMode.OMITTED : request.litterMode();
        return switch (mode) {
            case OMITTED, WAIVED -> new Litter(mode, ZERO, null);
            case AMOUNT -> new Litter(mode, wholePesos(request.litterAmount(), "Litter amount", false), null);
            case ESTIMATE_PENDING, ESTIMATE_ACCEPTED -> {
                BigDecimal quantity = litterQuantity(request.litterQuantityKg(), request.catCount(), nights);
                BigDecimal configured = configuredRate(rate);
                BigDecimal amount = configured == null ? null : wholePesos(
                        quantity.multiply(configured).setScale(0, RoundingMode.HALF_UP), "Litter estimate", false);
                yield new Litter(mode, mode == LitterMode.ESTIMATE_ACCEPTED ? amount : ZERO,
                        new LitterEstimate(quantity, configured, amount));
            }
        };
    }

    private static BigDecimal litterQuantity(BigDecimal provided, int cats, long nights) {
        BigDecimal quantity = provided == null
                ? HALF_KILOGRAM.multiply(BigDecimal.valueOf(cats)).multiply(BigDecimal.valueOf(Math.max(1, nights)))
                : provided;
        BigDecimal normalized = quantity.stripTrailingZeros();
        if (quantity.signum() <= 0 || normalized.scale() > 3
                || (long) normalized.precision() - normalized.scale() > 19) {
            throw new BadRequestException("Litter quantity must be positive with up to 19 integer and 3 fractional digits");
        }
        return normalized.setScale(Math.max(0, normalized.scale()));
    }

    private static Rounding rounding(BigDecimal subtotal, Litter litter) {
        if (subtotal == null) {
            return null;
        }
        boolean includeEstimate = litter.mode() == LitterMode.ESTIMATE_PENDING && litter.estimate().amount() != null;
        BigDecimal base = includeEstimate ? subtotal.add(litter.estimate().amount()) : subtotal;
        BigDecimal remainder = base.remainder(ROUNDING_INTERVAL);
        if (remainder.signum() == 0 || !WholeMonetaryAmount.isSupported(base)) {
            return null;
        }
        BigDecimal lower = base.subtract(remainder);
        BigDecimal upper = lower.add(ROUNDING_INTERVAL);
        return new Rounding(base, includeEstimate, new RoundingOption(lower, lower.subtract(base)),
                WholeMonetaryAmount.isSupported(upper) ? new RoundingOption(upper, upper.subtract(base)) : null);
    }

    private static BigDecimal wholePesos(BigDecimal value, String name, boolean signed) {
        if (!WholeMonetaryAmount.isSupported(value) || (!signed && value.signum() < 0)) {
            String sign = signed ? "" : "non-negative ";
            throw new BadRequestException(name + " must be a " + sign + "whole number with at most 19 digits");
        }
        return WholeMonetaryAmount.canonicalize(value);
    }

    private static BigDecimal configuredRate(BigDecimal rate) {
        return WholeMonetaryAmount.isSupported(rate) && rate.signum() > 0
                ? WholeMonetaryAmount.canonicalize(rate) : null;
    }

    private static String version(Object... fields) {
        StringBuilder basis = new StringBuilder("stay-quote-v1");
        for (Object field : fields) {
            String value = field == null ? "" : field.toString();
            basis.append(':').append(value.length()).append(':').append(value);
        }
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(basis.toString().getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 is unavailable", exception);
        }
    }

    record RateSelection(boolean tie, RateOption option) {
        LocalDate effectiveFrom() {
            return option == null ? null : option.effectiveFrom();
        }

        BigDecimal nightlyRate() {
            return option == null ? null : option.nightlyRate();
        }
    }

    private record Accommodation(boolean tie, LocalDate effectiveFrom, BigDecimal nightlyAmount, BigDecimal amount) {}

    record Transfer(BigDecimal rate, BigDecimal amount, boolean unavailable) {}

    private record Litter(LitterMode mode, BigDecimal amount, LitterEstimate estimate) {}
}
