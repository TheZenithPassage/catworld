package com.allegaeon.catworld.dto;

import com.fasterxml.jackson.annotation.JsonFormat;
import com.allegaeon.catworld.model.StayStatus;
import com.allegaeon.catworld.model.StayQuotePricing;
import lombok.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@Getter @Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class StayResponseDTO {

    private UUID stayId;
    private String editRevision;
    private LocalDateTime startAt;
    private LocalDateTime endAt;
    private LocalDateTime effectiveStartAt;
    private LocalDateTime effectiveEndAt;
    private LocalDateTime cancelledAt;
    private StayStatus status;
    private Instant createdAt;
    private Instant updatedAt;
    private String notes;
    private Set<UUID> catIds;
    private UUID ownerId;
    private String ownerName;
    private Set<StayCatSummaryDTO> cats;
    private long numberOfNights;
    private long pricingNumberOfNights;
    @JsonFormat(shape = JsonFormat.Shape.STRING) private BigDecimal retainedNightlyRate;
    private boolean arrivalTransferRequired;
    private boolean departureTransferRequired;
    private boolean transferWaived;
    @JsonFormat(shape = JsonFormat.Shape.STRING) private BigDecimal retainedTransferRate;
    @JsonFormat(shape = JsonFormat.Shape.STRING) private BigDecimal transferSuggestedAmount;
    private StayLitterBreakdown litter;
    @JsonFormat(shape = JsonFormat.Shape.STRING) private BigDecimal suggestedAmount;
    @JsonFormat(shape = JsonFormat.Shape.STRING) private BigDecimal agreedAmount;
    private boolean pricePending;
    private boolean firstPricePending;
    private StayQuotePricing quotePricing;
    @JsonFormat(shape = JsonFormat.Shape.STRING) private BigDecimal originalAgreedAmount;
    @JsonFormat(shape = JsonFormat.Shape.STRING) private BigDecimal totalPaid;
    @JsonFormat(shape = JsonFormat.Shape.STRING) private BigDecimal remainingAmount;
    private PaymentCondition paymentCondition;
    private List<StayPaymentResponseDTO> payments;
    private boolean canDelete;

}
