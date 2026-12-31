package com.allegaeon.catworld.service;

import com.allegaeon.catworld.exception.BadRequestException;
import com.allegaeon.catworld.model.PricingReasonCode;
import com.allegaeon.catworld.validation.WholeMonetaryAmount;

import java.math.BigDecimal;

record StayQuoteAgreement(BigDecimal amount, BigDecimal adjustmentAmount,
                          PricingReasonCode adjustmentReasonCode, String adjustmentReason) {

    static StayQuoteAgreement resolve(
            BigDecimal agreedAmount, BigDecimal subtotal, BigDecimal quotedTotal,
            String quotedReason, PricingReasonCode reasonCode, String writtenReason,
            boolean quoteConversion) {
        if (!WholeMonetaryAmount.isSupported(agreedAmount) || agreedAmount.signum() < 0) {
            throw new BadRequestException("Agreed amount must be a non-negative whole number with at most 19 digits");
        }
        BigDecimal amount = WholeMonetaryAmount.canonicalize(agreedAmount);
        BigDecimal adjustment = subtotal == null ? null : amount.subtract(subtotal);
        String reason = writtenReason == null || writtenReason.isBlank() ? null : writtenReason.strip();
        if (reasonCode == PricingReasonCode.DISCOUNT && adjustment != null && adjustment.signum() > 0) {
            throw new BadRequestException("A discount cannot increase the suggested price");
        }
        if (reasonCode == PricingReasonCode.OTHER && reason == null) {
            throw new BadRequestException("A written reason is required for this pricing decision");
        }
        if (reasonCode == PricingReasonCode.QUOTE_CARRIED && !quoteConversion) {
            throw new BadRequestException("A carried quote amount is only valid when making a reservation");
        }
        if (reason == null && quotedTotal != null && amount.compareTo(quotedTotal) == 0
                && quotedReason != null && !quotedReason.isBlank()) {
            reason = quotedReason.strip();
        }
        if (adjustment != null && adjustment.signum() != 0 && reasonCode == null && reason == null) {
            throw new BadRequestException("A pricing reason is required when the agreed amount differs from the suggestion");
        }
        return new StayQuoteAgreement(amount, adjustment, reasonCode, reason);
    }
}
