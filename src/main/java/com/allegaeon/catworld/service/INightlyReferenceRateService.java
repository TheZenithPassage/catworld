package com.allegaeon.catworld.service;

import com.allegaeon.catworld.dto.NightlyReferenceRatePeriodRequestDTO;
import com.allegaeon.catworld.dto.NightlyReferenceRatePeriodResponseDTO;
import com.allegaeon.catworld.dto.NightlyReferenceRateResponseDTO;
import com.allegaeon.catworld.model.NightlyReferenceRateKey;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public interface INightlyReferenceRateService {

    List<NightlyReferenceRateResponseDTO> getCurrentRates();

    NightlyReferenceRateResponseDTO configureRate(
            NightlyReferenceRateKey key,
            BigDecimal nightlyRate);

    void clearRate(NightlyReferenceRateKey key);

    List<NightlyReferenceRatePeriodResponseDTO> getPeriods();

    NightlyReferenceRatePeriodResponseDTO createPeriod(NightlyReferenceRatePeriodRequestDTO request);

    NightlyReferenceRateResponseDTO configureRate(
            LocalDate effectiveFrom, NightlyReferenceRateKey key, BigDecimal nightlyRate);

    void clearRate(LocalDate effectiveFrom, NightlyReferenceRateKey key);
}
