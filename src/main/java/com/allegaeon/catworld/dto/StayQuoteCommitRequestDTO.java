package com.allegaeon.catworld.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

public record StayQuoteCommitRequestDTO(
        @Valid @NotNull StayQuoteRequestDTO quote,
        @NotBlank String quoteVersion,
        @Valid @NotNull PricingDecisionRequestDTO pricingDecision
) {}
