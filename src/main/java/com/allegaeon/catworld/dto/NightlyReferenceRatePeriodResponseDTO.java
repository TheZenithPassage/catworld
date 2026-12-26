package com.allegaeon.catworld.dto;

import java.time.LocalDate;
import java.util.List;

public record NightlyReferenceRatePeriodResponseDTO(
        LocalDate effectiveFrom,
        boolean current,
        List<NightlyReferenceRateResponseDTO> rates
) {
}
