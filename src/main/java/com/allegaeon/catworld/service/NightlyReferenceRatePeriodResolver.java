package com.allegaeon.catworld.service;

import com.allegaeon.catworld.exception.BadRequestException;
import com.allegaeon.catworld.model.NightlyReferenceRate;
import com.allegaeon.catworld.model.NightlyReferenceRateKey;
import com.allegaeon.catworld.repository.NightlyReferenceRateRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;

@RequiredArgsConstructor
@Component
public class NightlyReferenceRatePeriodResolver {

    public static final LocalDate BASELINE_EFFECTIVE_FROM = NightlyReferenceRate.BASELINE_EFFECTIVE_FROM;

    private final NightlyReferenceRateRepository repository;
    private final NightlyReferenceRateResolver nightlyRateResolver;

    public List<Option> resolve(int catCount, LocalDate checkInDate, LocalDate checkOutDate) {
        return resolve(catCount, checkInDate, checkOutDate, repository.findAll());
    }

    public List<Option> resolveForUpdate(int catCount, LocalDate checkInDate, LocalDate checkOutDate) {
        return resolve(catCount, checkInDate, checkOutDate, repository.findAllForUpdate());
    }

    List<Option> resolve(int catCount, LocalDate checkInDate, LocalDate checkOutDate,
                         List<NightlyReferenceRate> rates) {
        long stayNights = ChronoUnit.DAYS.between(checkInDate, checkOutDate);
        if (stayNights < 0) {
            throw new BadRequestException("Check-out date must be on or after check-in date");
        }

        TreeMap<LocalDate, Map<NightlyReferenceRateKey, NightlyReferenceRate>> periods = new TreeMap<>();
        for (NightlyReferenceRate rate : rates) {
            periods.computeIfAbsent(rate.getEffectiveFrom(), ignored -> new EnumMap<>(NightlyReferenceRateKey.class))
                    .put(rate.getKey(), rate);
        }
        LocalDate activeFrom = periods.floorKey(checkInDate);
        if (activeFrom == null) {
            return List.of();
        }

        List<Option> options = new ArrayList<>();
        LocalDate periodStart = checkInDate;
        for (var entry : periods.tailMap(activeFrom).entrySet()) {
            LocalDate effectiveFrom = entry.getKey();
            LocalDate nextEffectiveFrom = periods.higherKey(effectiveFrom);
            LocalDate periodEnd = nextEffectiveFrom != null && nextEffectiveFrom.isBefore(checkOutDate)
                    ? nextEffectiveFrom : checkOutDate;
            long nights = ChronoUnit.DAYS.between(periodStart, periodEnd);
            BigDecimal nightlyRate = nightlyRateResolver.resolve(catCount, stayNights,
                    key -> Optional.ofNullable(entry.getValue().get(key)));
            options.add(new Option(effectiveFrom, nights, nightlyRate));
            if (periodEnd.equals(checkOutDate)) {
                break;
            }
            periodStart = periodEnd;
        }
        return options.stream().sorted(Comparator.comparingLong(Option::nights).reversed()
                .thenComparing(Option::effectiveFrom, Comparator.reverseOrder())).toList();
    }

    public record Option(LocalDate effectiveFrom, long nights, BigDecimal nightlyRate) {
    }
}
