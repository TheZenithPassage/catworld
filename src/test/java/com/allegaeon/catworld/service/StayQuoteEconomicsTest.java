package com.allegaeon.catworld.service;

import com.allegaeon.catworld.dto.StayQuoteRequestDTO;
import com.allegaeon.catworld.dto.StayQuoteRequestDTO.LitterMode;
import com.allegaeon.catworld.dto.StayQuoteResponseDTO;
import com.allegaeon.catworld.dto.StayQuoteResponseDTO.RateOption;
import com.allegaeon.catworld.exception.BadRequestException;
import com.allegaeon.catworld.exception.StalePricingConfirmationException;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class StayQuoteEconomicsTest {
    private static final LocalDateTime START = LocalDateTime.parse("2026-12-30T10:00");
    private static final LocalDateTime END = LocalDateTime.parse("2027-01-02T10:00");
    private static final LocalDate DECEMBER = LocalDate.parse("2026-12-01");
    private static final LocalDate JANUARY = LocalDate.parse("2027-01-01");
    private static final List<RateOption> RATES = List.of(
            new RateOption(DECEMBER, 2, money("53000")),
            new RateOption(JANUARY, 1, money("60000")));

    @Test
    void preservesAnIndependentDiscountWhenAddingAcceptingWaivingAndRemovingLitter() {
        var omitted = quote(LitterMode.OMITTED, null, "-1000");
        var pending = quote(LitterMode.ESTIMATE_PENDING, null, "-1000");
        var accepted = quote(LitterMode.ESTIMATE_ACCEPTED, null, "-1000");
        var entered = quote(LitterMode.AMOUNT, "10500", "-1000");
        var waived = quote(LitterMode.WAIVED, null, "-1000");

        assertThat(List.of(omitted, pending, accepted, entered, waived))
                .allSatisfy(quote -> {
                    assertThat(quote.accommodationAmount()).isEqualByComparingTo("159000");
                    assertThat(quote.adjustmentAmount()).isEqualByComparingTo("-1000");
                    assertThat(quote.adjustmentReason()).isEqualTo("Descuento");
                });
        assertThat(omitted.total()).isEqualByComparingTo("158000");
        assertThat(pending.total()).isEqualByComparingTo("158000");
        assertThat(pending.litterEstimate().amount()).isEqualByComparingTo("10500");
        assertThat(accepted.total()).isEqualByComparingTo("168500");
        assertThat(entered.total()).isEqualByComparingTo("168500");
        assertThat(waived.total()).isEqualByComparingTo("158000");
        assertThat(waived.litterEstimate()).isNull();
        assertThat(waived.litterMode()).isEqualTo(LitterMode.WAIVED);
        assertThat(omitted.litterMode()).isEqualTo(LitterMode.OMITTED);
    }

    @Test
    void showsTheRoundingAlternativesWithoutIncludingAnUnacceptedEstimateInTotal() {
        var preview = quote(LitterMode.ESTIMATE_PENDING, null, null);

        assertThat(preview.subtotal()).isEqualByComparingTo("159000");
        assertThat(preview.total()).isEqualByComparingTo("159000");
        assertThat(preview.rounding().includesLitterEstimate()).isTrue();
        assertThat(preview.rounding().baseAmount()).isEqualByComparingTo("169500");
        assertThat(preview.rounding().lower().total()).isEqualByComparingTo("165000");
        assertThat(preview.rounding().lower().adjustmentAmount()).isEqualByComparingTo("-4500");
        assertThat(preview.rounding().upper().total()).isEqualByComparingTo("170000");
        assertThat(preview.rounding().upper().adjustmentAmount()).isEqualByComparingTo("500");

        var rounded = StayQuoteEconomics.calculate(request(START, END, 1, null, null,
                LitterMode.ESTIMATE_ACCEPTED, null, null, "500", "Redondeo"), RATES, null, money("7000"));
        assertThat(rounded.total()).isEqualByComparingTo("170000");
        assertThat(rounded.litterAmount()).isEqualByComparingTo("10500");
        assertThat(rounded.adjustmentReason()).isEqualTo("Redondeo");
    }

    @Test
    void pricesTheWholeStayWithAnExplicitTiedPeriodOrSpecialAmount() {
        var tie = List.of(new RateOption(JANUARY, 2, money("60000")),
                new RateOption(DECEMBER, 2, money("53000")));
        var later = END.plusDays(1);
        var unresolved = StayQuoteEconomics.calculate(request(START, later, 1, null, null,
                null, null, null, null, null), tie, null, null);
        var selected = StayQuoteEconomics.calculate(request(START, later, 1, DECEMBER, null,
                null, null, null, null, null), tie, null, null);
        var special = StayQuoteEconomics.calculate(request(START, later, 1, null, "50000",
                null, null, null, null, null), tie, null, null);

        assertThat(unresolved.rateTie()).isTrue();
        assertThat(unresolved.total()).isNull();
        assertThat(unresolved.selectedRateEffectiveFrom()).isNull();
        assertThat(selected.selectedRateEffectiveFrom()).isEqualTo(DECEMBER);
        assertThat(selected.total()).isEqualByComparingTo("212000");
        assertThat(special.selectedRateEffectiveFrom()).isNull();
        assertThat(special.total()).isEqualByComparingTo("200000");
        assertThatThrownBy(() -> StayQuoteEconomics.calculate(request(START, later, 1,
                DECEMBER.minusDays(1), null, null, null, null, null, null), tie, null, null))
                .isInstanceOf(StalePricingConfirmationException.class);
    }

    @Test
    void estimatesAtLeastOneDayAllowsQuantityEditsAndKeepsManualAndWaiverWithNoRate() {
        var sameDay = StayQuoteEconomics.calculate(request(START, START.plusHours(1), 1, null,
                "0", LitterMode.ESTIMATE_PENDING, null, null, null, null), List.of(), null, money("101"));
        var adjusted = StayQuoteEconomics.calculate(request(START, END, 3, null, null,
                LitterMode.ESTIMATE_ACCEPTED, null, "2.75", null, null), RATES, null, money("100"));
        var noRate = StayQuoteEconomics.calculate(request(START, END, 3, null, null,
                LitterMode.ESTIMATE_PENDING, null, null, null, null), RATES, null, null);
        var manual = StayQuoteEconomics.calculate(request(START, END, 3, null, null,
                LitterMode.AMOUNT, "1000", null, null, null), RATES, null, null);
        var waived = StayQuoteEconomics.calculate(request(START, END, 3, null, null,
                LitterMode.WAIVED, null, null, null, null), RATES, null, null);

        assertThat(sameDay.numberOfNights()).isZero();
        assertThat(sameDay.litterEstimate().quantityKg()).isEqualByComparingTo("0.5");
        assertThat(sameDay.litterEstimate().amount()).isEqualByComparingTo("51");
        assertThat(adjusted.litterEstimate().quantityKg()).isEqualByComparingTo("2.75");
        assertThat(adjusted.litterAmount()).isEqualByComparingTo("275");
        assertThat(noRate.litterEstimate().quantityKg()).isEqualByComparingTo("4.5");
        assertThat(noRate.litterEstimate().ratePerKg()).isNull();
        assertThat(noRate.litterEstimate().amount()).isNull();
        assertThat(manual.total()).isEqualByComparingTo("160000");
        assertThat(waived.total()).isEqualByComparingTo("159000");
    }

    @Test
    void combinesBothTransferLegsAndDoesNotChargeForWaivedOrUnavailableTransfers() {
        var request = new StayQuoteRequestDTO(START, END, 1, null, null, true, true, false,
                LitterMode.WAIVED, null, null, null, null);
        var waivedRequest = new StayQuoteRequestDTO(START, END, 1, null, null, true, true, true,
                LitterMode.WAIVED, null, null, null, null);

        assertThat(StayQuoteEconomics.calculate(request, RATES, money("5000"), null).total())
                .isEqualByComparingTo("169000");
        assertThat(StayQuoteEconomics.calculate(waivedRequest, RATES, money("5000"), null).total())
                .isEqualByComparingTo("159000");
        var unavailable = StayQuoteEconomics.calculate(request, RATES, null, null);
        assertThat(unavailable.transferRateUnavailable()).isTrue();
        assertThat(unavailable.total()).isEqualByComparingTo("159000");
    }

    @Test
    void validatesMoneyDatesAndEstimateQuantities() {
        assertThatThrownBy(() -> quote(LitterMode.AMOUNT, "10.5", null)).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> quote(LitterMode.OMITTED, null, "-160000")).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> StayQuoteEconomics.calculate(request(START, START, 1, null, null,
                null, null, null, null, null), RATES, null, null)).isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> StayQuoteEconomics.calculate(request(START, END, 1, null, null,
                LitterMode.ESTIMATE_PENDING, null, "0.0001", null, null), RATES, null, money("100")))
                .isInstanceOf(BadRequestException.class);
        var maximumRate = money("9999999999999999999");
        var twoLegs = new StayQuoteRequestDTO(START, END, 1, null, null, true, true, false,
                LitterMode.OMITTED, null, null, null, null);
        assertThatThrownBy(() -> StayQuoteEconomics.calculate(twoLegs, List.of(), maximumRate, null))
                .isInstanceOf(BadRequestException.class).hasMessageContaining("Transfer amount");
    }

    @Test
    void versionsTheCalculatedBasisWithoutDependingOnUnusedRatesOrDecimalScale() {
        var first = request(START, END, 1, null, null, LitterMode.OMITTED, null, null, "-1000", "Descuento");
        var equivalent = request(START, END, 1, null, null,
                LitterMode.OMITTED, null, null, "-1000.00", " Descuento ");
        var laterTime = request(START.plusHours(1), END, 1, null, null,
                LitterMode.OMITTED, null, null, "-1000", "Descuento");
        var changedRates = List.of(new RateOption(DECEMBER, 2, money("53001")), RATES.get(1));
        String version = StayQuoteEconomics.calculate(first, RATES, null, null).version();

        assertThat(StayQuoteEconomics.calculate(equivalent, RATES, money("1"), money("1")).version())
                .isEqualTo(version);
        assertThat(StayQuoteEconomics.calculate(laterTime, RATES, null, null).version()).isNotEqualTo(version);
        assertThat(StayQuoteEconomics.calculate(first, changedRates, null, null).version()).isNotEqualTo(version);
    }

    private static StayQuoteResponseDTO quote(LitterMode mode, String amount, String adjustment) {
        return StayQuoteEconomics.calculate(request(START, END, 1, null, null,
                mode, amount, null, adjustment, adjustment == null ? null : "Descuento"),
                RATES, null, money("7000"));
    }

    private static StayQuoteRequestDTO request(LocalDateTime start, LocalDateTime end, int cats,
            LocalDate rate, String special, LitterMode mode, String amount, String quantity,
            String adjustment, String reason) {
        return new StayQuoteRequestDTO(start, end, cats, rate, money(special), false, false, false,
                mode, money(amount), money(quantity), money(adjustment), reason);
    }

    private static BigDecimal money(String amount) {
        return amount == null ? null : new BigDecimal(amount);
    }
}
