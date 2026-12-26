package com.allegaeon.catworld.service;

import com.allegaeon.catworld.exception.BadRequestException;
import com.allegaeon.catworld.model.PricingReasonCode;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class StayQuoteAgreementTest {
    @Test
    void recordsOneSignedRoundingAdjustmentOnTheCombinedSubtotal() {
        var agreement = StayQuoteAgreement.resolve(money("170000"), money("169500"),
                money("170000"), "Redondeo", PricingReasonCode.ROUNDING, null, false);

        assertEquals(money("170000"), agreement.amount());
        assertEquals(money("500"), agreement.adjustmentAmount());
        assertEquals(PricingReasonCode.ROUNDING, agreement.adjustmentReasonCode());
    }

    @Test
    void rebasesTheCarriedAmountAgainstTheCurrentQuote() {
        var agreement = StayQuoteAgreement.resolve(money("170000"), money("180000"),
                money("180000"), null, PricingReasonCode.QUOTE_CARRIED, null, true);

        assertEquals(money("170000"), agreement.amount());
        assertEquals(money("-10000"), agreement.adjustmentAmount());
        assertEquals(PricingReasonCode.QUOTE_CARRIED, agreement.adjustmentReasonCode());
    }

    @Test
    void discountCannotExplainAnIncreaseAboveTheVerifiedSubtotal() {
        assertThrows(BadRequestException.class, () -> StayQuoteAgreement.resolve(
                money("160000"), money("150000"), money("150000"), null,
                PricingReasonCode.DISCOUNT, null, true));
        var discounted = StayQuoteAgreement.resolve(money("140000"), money("150000"),
                money("150000"), null, PricingReasonCode.DISCOUNT, null, false);
        assertEquals(money("-10000"), discounted.adjustmentAmount());
    }

    @Test
    void otherReasonNeedsWritingEvenWithAReasonInThePreview() {
        assertThrows(BadRequestException.class, () -> StayQuoteAgreement.resolve(
                money("170000"), money("169500"), money("170000"), "Redondeo",
                PricingReasonCode.OTHER, null, false));
    }

    private BigDecimal money(String amount) {
        return new BigDecimal(amount);
    }
}
