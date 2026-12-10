package com.allegaeon.catworld.service;

import com.allegaeon.catworld.dto.NightlyReferenceRatePeriodRequestDTO;
import com.allegaeon.catworld.dto.NightlyReferenceRatePeriodResponseDTO;
import com.allegaeon.catworld.dto.NightlyReferenceRateResponseDTO;
import com.allegaeon.catworld.exception.BadRequestException;
import com.allegaeon.catworld.exception.ConflictException;
import com.allegaeon.catworld.mapper.NightlyReferenceRateMapper;
import com.allegaeon.catworld.model.NightlyReferenceRate;
import com.allegaeon.catworld.model.NightlyReferenceRateChange;
import com.allegaeon.catworld.model.NightlyReferenceRateKey;
import com.allegaeon.catworld.model.UserAccount;
import com.allegaeon.catworld.repository.NightlyReferenceRateChangeRepository;
import com.allegaeon.catworld.repository.NightlyReferenceRateRepository;
import com.allegaeon.catworld.security.CurrentUserAccountService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;
import java.util.function.Function;
import java.util.stream.Collectors;

import static com.allegaeon.catworld.model.NightlyReferenceRate.BASELINE_EFFECTIVE_FROM;
import static com.allegaeon.catworld.model.NightlyReferenceRateKey.ONE_CAT;

@RequiredArgsConstructor
@Service
public class NightlyReferenceRateService implements INightlyReferenceRateService {

    private static final int MAX_INTEGER_DIGITS = 19;
    private static final LocalDate LAST_STORED_DATE = LocalDate.of(9999, 12, 31);

    private final NightlyReferenceRateRepository nightlyReferenceRateRepository;
    private final NightlyReferenceRateChangeRepository nightlyReferenceRateChangeRepository;
    private final NightlyReferenceRateMapper nightlyReferenceRateMapper;
    private final CurrentUserAccountService currentUserAccountService;
    private final NightlyReferenceRateAuthorizationPolicy authorizationPolicy;
    private final Clock clock;

    @Override
    @Transactional(readOnly = true)
    public List<NightlyReferenceRateResponseDTO> getCurrentRates() {
        authorizationPolicy.authorizeRead(currentUserAccountService.getCurrentUserAccount());

        List<NightlyReferenceRate> rates = nightlyReferenceRateRepository.findAll();
        LocalDate current = currentEffectiveFrom(rates);
        return toRateResponses(rates.stream().filter(rate -> rate.getEffectiveFrom().equals(current)).toList());
    }

    @Override
    @Transactional(readOnly = true)
    public List<NightlyReferenceRatePeriodResponseDTO> getPeriods() {
        authorizationPolicy.authorizeRead(currentUserAccountService.getCurrentUserAccount());

        List<NightlyReferenceRate> rates = nightlyReferenceRateRepository.findAll();
        LocalDate current = currentEffectiveFrom(rates);
        var periods = new TreeMap<>(rates.stream().collect(Collectors.groupingBy(NightlyReferenceRate::getEffectiveFrom)));
        if (!periods.containsKey(BASELINE_EFFECTIVE_FROM)) {
            throw new ConflictException("Nightly reference-rate configuration is incomplete");
        }
        return periods.descendingMap().entrySet().stream()
                .map(period -> new NightlyReferenceRatePeriodResponseDTO(period.getKey(),
                        current.equals(period.getKey()), toRateResponses(period.getValue())))
                .toList();
    }

    @Override
    @Transactional
    public NightlyReferenceRatePeriodResponseDTO createPeriod(NightlyReferenceRatePeriodRequestDTO request) {
        UserAccount currentUser = currentUserAccountService.getCurrentUserAccount();
        authorizationPolicy.authorizeMutation(currentUser);

        LocalDate effectiveFrom = request.effectiveFrom();
        if (!effectiveFrom.isAfter(BASELINE_EFFECTIVE_FROM) || effectiveFrom.isAfter(LAST_STORED_DATE)) {
            throw new BadRequestException("Nightly rate period has an invalid effective date");
        }
        if (request.rates().values().stream().allMatch(rate -> rate == null)) {
            throw new BadRequestException("A nightly rate period requires at least one configured rate");
        }
        request.rates().values().stream().filter(rate -> rate != null).forEach(this::validateNightlyRate);

        // Use the initial row to serialize date assignments, including dates that do not yet exist.
        getRateForUpdate(BASELINE_EFFECTIVE_FROM, ONE_CAT);
        if (nightlyReferenceRateRepository.findByPeriodAndKeyForUpdate(effectiveFrom, ONE_CAT).isPresent()) {
            throw new ConflictException("A nightly rate period already starts on this date");
        }

        List<NightlyReferenceRate> rates = Arrays.stream(NightlyReferenceRateKey.values())
                .map(key -> NightlyReferenceRate.builder().effectiveFrom(effectiveFrom).key(key)
                        .nightlyRate(request.rates().get(key)).build())
                .toList();
        List<NightlyReferenceRate> savedRates = nightlyReferenceRateRepository.saveAllAndFlush(rates);
        rates.stream().filter(rate -> rate.getNightlyRate() != null)
                .forEach(rate -> recordChange(rate, null, rate.getNightlyRate(), currentUser));

        return new NightlyReferenceRatePeriodResponseDTO(effectiveFrom,
                effectiveFrom.equals(currentEffectiveFrom(nightlyReferenceRateRepository.findAll())),
                toRateResponses(savedRates));
    }

    private LocalDate currentEffectiveFrom(List<NightlyReferenceRate> rates) {
        LocalDate today = LocalDate.now(clock);
        return rates.stream().map(NightlyReferenceRate::getEffectiveFrom)
                .filter(date -> !date.isAfter(today)).max(Comparator.naturalOrder())
                .orElse(BASELINE_EFFECTIVE_FROM);
    }

    private List<NightlyReferenceRateResponseDTO> toRateResponses(List<NightlyReferenceRate> rates) {
        Map<NightlyReferenceRateKey, NightlyReferenceRate> byKey = rates.stream()
                .collect(Collectors.toMap(
                        NightlyReferenceRate::getKey,
                        Function.identity()
                ));
        if (byKey.size() != NightlyReferenceRateKey.values().length) {
            throw new ConflictException("Nightly reference-rate configuration is incomplete");
        }

        return Arrays.stream(NightlyReferenceRateKey.values())
                .map(key -> Optional.ofNullable(byKey.get(key))
                        .orElseThrow(() -> new ConflictException(
                                "Nightly reference-rate configuration is incomplete"
                        )))
                .map(nightlyReferenceRateMapper::toResponseDTO)
                .toList();
    }

    @Override
    @Transactional
    public NightlyReferenceRateResponseDTO configureRate(
            NightlyReferenceRateKey key,
            BigDecimal nightlyRate) {
        return configureRate(null, key, nightlyRate);
    }

    @Override
    @Transactional
    public NightlyReferenceRateResponseDTO configureRate(
            LocalDate effectiveFrom, NightlyReferenceRateKey key, BigDecimal nightlyRate) {
        UserAccount currentUser = currentUserAccountService.getCurrentUserAccount();
        authorizationPolicy.authorizeMutation(currentUser);
        validateNightlyRate(nightlyRate);

        NightlyReferenceRate currentRate = getRateForUpdate(resolveMutationDate(effectiveFrom), key);
        if (sameNumericValue(currentRate.getNightlyRate(), nightlyRate)) {
            return nightlyReferenceRateMapper.toResponseDTO(currentRate);
        }

        applyChange(currentRate, nightlyRate, currentUser);
        return nightlyReferenceRateMapper.toResponseDTO(currentRate);
    }

    @Override
    @Transactional
    public void clearRate(NightlyReferenceRateKey key) {
        clearRate(null, key);
    }

    @Override
    @Transactional
    public void clearRate(LocalDate effectiveFrom, NightlyReferenceRateKey key) {
        UserAccount currentUser = currentUserAccountService.getCurrentUserAccount();
        authorizationPolicy.authorizeMutation(currentUser);

        NightlyReferenceRate currentRate = getRateForUpdate(resolveMutationDate(effectiveFrom), key);
        if (currentRate.getNightlyRate() == null) {
            return;
        }

        applyChange(currentRate, null, currentUser);
    }

    private void applyChange(
            NightlyReferenceRate currentRate,
            BigDecimal newNightlyRate,
            UserAccount currentUser) {
        BigDecimal previousNightlyRate = currentRate.getNightlyRate();
        currentRate.setNightlyRate(newNightlyRate);
        nightlyReferenceRateRepository.saveAndFlush(currentRate);
        recordChange(currentRate, previousNightlyRate, newNightlyRate, currentUser);
    }

    private void recordChange(NightlyReferenceRate rate, BigDecimal previousNightlyRate,
                              BigDecimal newNightlyRate, UserAccount currentUser) {
        nightlyReferenceRateChangeRepository.saveAndFlush(
                NightlyReferenceRateChange.builder()
                        .key(rate.getKey())
                        .effectiveFrom(rate.getEffectiveFrom())
                        .previousNightlyRate(previousNightlyRate)
                        .newNightlyRate(newNightlyRate)
                        .changedBy(currentUser)
                        .changedAt(Instant.now(clock))
                        .build()
        );
    }

    private LocalDate resolveMutationDate(LocalDate effectiveFrom) {
        return effectiveFrom == null ? currentEffectiveFrom(nightlyReferenceRateRepository.findAll()) : effectiveFrom;
    }

    private NightlyReferenceRate getRateForUpdate(LocalDate effectiveFrom, NightlyReferenceRateKey key) {
        Optional<NightlyReferenceRate> rate = BASELINE_EFFECTIVE_FROM.equals(effectiveFrom)
                ? nightlyReferenceRateRepository.findByKeyForUpdate(key)
                : nightlyReferenceRateRepository.findByPeriodAndKeyForUpdate(effectiveFrom, key);
        return rate.orElseThrow(() -> new ConflictException(
                "Nightly reference-rate key " + key + " is unavailable for the selected period"));
    }

    private void validateNightlyRate(BigDecimal nightlyRate) {
        if (nightlyRate == null || nightlyRate.signum() <= 0) {
            throw new BadRequestException(
                    "Nightly rate must be a positive whole number with at most 19 digits"
            );
        }

        BigDecimal normalized = nightlyRate.stripTrailingZeros();
        int fractionalDigits = Math.max(normalized.scale(), 0);
        int integerDigits = Math.max(normalized.precision() - normalized.scale(), 0);
        if (integerDigits > MAX_INTEGER_DIGITS || fractionalDigits > 0) {
            throw new BadRequestException(
                    "Nightly rate must be a positive whole number with at most 19 digits"
            );
        }
    }

    private boolean sameNumericValue(BigDecimal first, BigDecimal second) {
        return first == null ? second == null : second != null && first.compareTo(second) == 0;
    }
}
