package com.allegaeon.catworld.service;

import com.allegaeon.catworld.dto.StayQuoteRequestDTO;
import com.allegaeon.catworld.dto.StayQuoteResponseDTO;
import com.allegaeon.catworld.dto.StayQuoteResponseDTO.RateOption;
import com.allegaeon.catworld.model.TransferRate;
import com.allegaeon.catworld.repository.TransferRateRepository;
import com.allegaeon.catworld.security.CurrentUserAccountService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;

@Service
@RequiredArgsConstructor
public class StayQuoteService {
    private final NightlyReferenceRatePeriodResolver nightlyRates;
    private final TransferRateRepository transferRates;
    private final LitterRateService litterRates;
    private final CurrentUserAccountService users;
    private final StayPricingAuthorizationPolicy policy;

    @Transactional(readOnly = true)
    public StayQuoteResponseDTO preview(StayQuoteRequestDTO request) {
        policy.authorizeCreation(users.getCurrentUserAccount());
        return calculate(request);
    }

    @Transactional(readOnly = true)
    public StayQuoteResponseDTO calculate(StayQuoteRequestDTO request) {
        return calculate(request, false);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public StayQuoteResponseDTO calculateForUpdate(StayQuoteRequestDTO request) {
        return calculate(request, true);
    }

    private StayQuoteResponseDTO calculate(StayQuoteRequestDTO request, boolean lockRates) {
        StayQuoteEconomics.scheduledNights(request);
        // Take configuration locks in the same order as other pricing mutations.
        BigDecimal transferRate = null;
        if (request.arrivalTransferRequired() || request.departureTransferRequired()) {
            var transfer = lockRates ? transferRates.findCurrentForUpdate() : transferRates.findById(1L);
            transferRate = transfer.map(TransferRate::getTransferRate).orElse(null);
        }
        BigDecimal litterRate = null;
        if (request.litterMode() != null && request.litterMode().usesEstimate()) {
            litterRate = lockRates ? litterRates.currentRateForUpdate() : litterRates.currentRate();
        }
        var start = request.startAt().toLocalDate();
        var end = request.endAt().toLocalDate();
        var periods = lockRates ? nightlyRates.resolveForUpdate(request.catCount(), start, end)
                : nightlyRates.resolve(request.catCount(), start, end);
        var rates = periods.stream()
                .map(period -> new RateOption(period.effectiveFrom(), period.nights(), period.nightlyRate()))
                .toList();
        return StayQuoteEconomics.calculate(request, rates, transferRate, litterRate);
    }
}
