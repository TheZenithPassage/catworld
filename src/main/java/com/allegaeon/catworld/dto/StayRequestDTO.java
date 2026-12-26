package com.allegaeon.catworld.dto;

import com.allegaeon.catworld.model.LitterChoice;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.*;

import java.time.LocalDateTime;
import java.util.Set;
import java.util.Map;
import java.util.UUID;

@Getter @Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class StayRequestDTO {

    @NotNull(message = "startAt is required")
    private LocalDateTime startAt;

    @NotNull(message = "endAt is required")
    private LocalDateTime endAt;

    @Size(max = 10000, message = "Notes must not exceed 10000 characters")
    private String notes;

    @NotEmpty(message = "At least one cat id is required")
    private Set<UUID> catIds;

    private UUID ownerId;
    @Getter(AccessLevel.NONE)
    private Boolean overrideVaccineConflicts;
    private Boolean arrivalTransferRequired;
    private Boolean departureTransferRequired;
    private Boolean transferWaived;
    private Map<UUID, LitterChoice> litterChoices;

    @Valid
    private PricingDecisionRequestDTO pricingDecision;

    @Valid
    private CreationPricingConfirmationDTO confirmation;

    @Valid
    private StayQuoteRequestDTO quote;
    private String quoteVersion;

    @Valid
    private PaymentRegistrationRequestDTO deposit;

    public boolean isOverrideVaccineConflicts() {
        return Boolean.TRUE.equals(overrideVaccineConflicts);
    }
}
