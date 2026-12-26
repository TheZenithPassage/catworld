package com.allegaeon.catworld.service;

import com.allegaeon.catworld.model.NightlyReferenceRate;
import com.allegaeon.catworld.model.NightlyReferenceRateKey;
import com.allegaeon.catworld.repository.NightlyReferenceRateRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static com.allegaeon.catworld.model.NightlyReferenceRateKey.ONE_CAT;
import static com.allegaeon.catworld.model.NightlyReferenceRateKey.ONE_CAT_15_TO_29;
import static com.allegaeon.catworld.model.NightlyReferenceRateKey.ONE_CAT_30_PLUS;
import static com.allegaeon.catworld.model.NightlyReferenceRateKey.ONE_CAT_7_TO_14;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class NightlyReferenceRatePeriodResolverTest {

    private static final LocalDate BASELINE = LocalDate.of(1000, 1, 1);
    private static final LocalDate JANUARY = LocalDate.of(2027, 1, 1);
    private static final LocalDate FEBRUARY = LocalDate.of(2027, 2, 1);

    private final NightlyReferenceRateRepository rates = mock(NightlyReferenceRateRepository.class);
    private final NightlyReferenceRatePeriodResolver resolver =
            new NightlyReferenceRatePeriodResolver(rates, new NightlyReferenceRateResolver());

    @BeforeEach
    void setUp() {
        when(rates.findAll()).thenReturn(List.of(
                rate(JANUARY, ONE_CAT, "200"),
                rate(BASELINE, ONE_CAT, "100"),
                rate(FEBRUARY, ONE_CAT, "300"),
                rate(BASELINE, ONE_CAT_7_TO_14, "80"),
                rate(JANUARY, ONE_CAT_7_TO_14, null),
                rate(FEBRUARY, ONE_CAT_7_TO_14, null),
                rate(BASELINE, ONE_CAT_15_TO_29, null),
                rate(JANUARY, ONE_CAT_15_TO_29, null),
                rate(FEBRUARY, ONE_CAT_15_TO_29, null),
                rate(BASELINE, ONE_CAT_30_PLUS, null),
                rate(JANUARY, ONE_CAT_30_PLUS, null),
                rate(FEBRUARY, ONE_CAT_30_PLUS, null)
        ));
    }

    @Test
    void countsOnlyScheduledNightsAndUsesTheFullStayLengthForEachRate() {
        LocalDate checkIn = JANUARY.minusDays(4);
        LocalDate checkOut = JANUARY.plusDays(3);

        assertEquals(List.of(option(BASELINE, 4, "80"), option(JANUARY, 3, "200")),
                resolver.resolve(1, checkIn, checkOut));
    }

    @Test
    void returnsBothPeriodsWithEqualNightsAndExcludesTheCheckoutDate() {
        assertEquals(List.of(option(JANUARY, 2, "200"), option(BASELINE, 2, "100")),
                resolver.resolve(1, JANUARY.minusDays(2), JANUARY.plusDays(2)));
        assertEquals(List.of(option(BASELINE, 2, "100")),
                resolver.resolve(1, JANUARY.minusDays(2), JANUARY));
    }

    @Test
    void ordersEveryOverlappingPeriodByItsCoveredNights() {
        assertEquals(List.of(option(JANUARY, 31, "200"), option(FEBRUARY, 5, "300"),
                        option(BASELINE, 3, "80")),
                resolver.resolve(1, JANUARY.minusDays(3), FEBRUARY.plusDays(5)));
    }

    private NightlyReferenceRate rate(LocalDate effectiveFrom, NightlyReferenceRateKey key, String rate) {
        return NightlyReferenceRate.builder()
                .effectiveFrom(effectiveFrom)
                .key(key)
                .nightlyRate(rate == null ? null : new BigDecimal(rate))
                .build();
    }

    private NightlyReferenceRatePeriodResolver.Option option(LocalDate date, long nights, String rate) {
        return new NightlyReferenceRatePeriodResolver.Option(date, nights, new BigDecimal(rate));
    }
}
