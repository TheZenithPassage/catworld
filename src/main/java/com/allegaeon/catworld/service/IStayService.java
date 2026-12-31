package com.allegaeon.catworld.service;

import com.allegaeon.catworld.dto.lookup.LookupPage;
import com.allegaeon.catworld.dto.lookup.StayLookupItem;
import com.allegaeon.catworld.dto.PendingPricePreviewDTO;
import com.allegaeon.catworld.dto.PendingPricePreviewRequestDTO;
import com.allegaeon.catworld.dto.PricingDecisionRequestDTO;
import com.allegaeon.catworld.dto.PaymentAnnulmentRequestDTO;
import com.allegaeon.catworld.dto.PaymentEditRequestDTO;
import com.allegaeon.catworld.dto.PaymentRegistrationRequestDTO;
import com.allegaeon.catworld.dto.PaymentRemovalRequestDTO;
import com.allegaeon.catworld.dto.StayRequestDTO;
import com.allegaeon.catworld.dto.StayResponseDTO;
import com.allegaeon.catworld.dto.StayUpdateDTO;
import com.allegaeon.catworld.dto.StayCreationPricingPreviewRequestDTO;
import com.allegaeon.catworld.dto.StayDatePricingPreviewRequestDTO;
import com.allegaeon.catworld.dto.StayPricingPreviewResponseDTO;
import com.allegaeon.catworld.dto.StayDatePricingPreviewResponseDTO;
import com.allegaeon.catworld.dto.StayQuoteCommitRequestDTO;
import com.allegaeon.catworld.dto.StayQuoteRequestDTO;
import com.allegaeon.catworld.dto.StayQuoteResponseDTO;

import java.util.List;
import java.util.OptionalLong;
import com.allegaeon.catworld.dto.StayDateFilter;
import java.util.UUID;
import com.allegaeon.catworld.dto.relationship.CatRelationshipItem;
import com.allegaeon.catworld.dto.relationship.RelationshipPage;
import com.allegaeon.catworld.dto.relationship.StayDetailResponse;
import com.allegaeon.catworld.dto.overview.*;
import com.allegaeon.catworld.model.StayStatus;
import java.util.Set;

public interface IStayService {

    LookupPage<StayLookupItem> searchStays(UUID ownerId, UUID catId, StayDateFilter dates, int page);
    StayLookupItem getStayLookup(UUID id);

    List<StayResponseDTO> getAllStays();

    List<StayResponseDTO> getAllStays(StayDateFilter dates);
    OptionalLong nextScheduledRefreshDelayMillis(List<StayResponseDTO> stays);
    OptionalLong nextScheduledRefreshDelayMillis(StayDetailResponse stay);
    OptionalLong nextScheduledOverviewRefreshDelayMillis(Set<StayStatus> statuses, UUID ownerId,
            UUID catId, StayDateFilter dates);
    OverviewPage<StayOverviewItem> getStayOverview(int page, Set<StayStatus> statuses,
            UUID ownerId, UUID catId, StayDateFilter dates);

    default OverviewPage<StayOverviewItem> getStayOverview(int page, Set<StayStatus> statuses,
            UUID ownerId, UUID catId) {
        return getStayOverview(page, statuses, ownerId, catId,
                new StayDateFilter(null, null, null));
    }
    StayResponseDTO getStay(UUID stayId);
    StayDetailResponse getStayDetail(UUID stayId);
    RelationshipPage<CatRelationshipItem> getStayCats(UUID stayId, int page);
    StayPricingPreviewResponseDTO previewCreationPricing(
            StayCreationPricingPreviewRequestDTO request);
    StayDatePricingPreviewResponseDTO previewDateChangePricing(
            UUID stayId, StayDatePricingPreviewRequestDTO request);
    StayResponseDTO createStay(StayRequestDTO stayRequestDTO);
    StayResponseDTO updateStay(UUID stayId, StayUpdateDTO stayUpdateDTO);
    PendingPricePreviewDTO previewPendingPrice(UUID stayId);
    PendingPricePreviewDTO previewPendingPrice(UUID stayId, PendingPricePreviewRequestDTO request);
    StayQuoteResponseDTO previewFirstPrice(UUID stayId, StayQuoteRequestDTO quote);
    StayResponseDTO agreeFirstPrice(UUID stayId, StayQuoteCommitRequestDTO request);
    StayResponseDTO correctAgreedAmount(
            UUID stayId,
            PricingDecisionRequestDTO pricingDecision);
    StayResponseDTO registerPayment(
            UUID stayId,
            PaymentRegistrationRequestDTO paymentRequest);
    StayResponseDTO editPayment(
            UUID stayId,
            UUID paymentId,
            PaymentEditRequestDTO paymentRequest);
    StayResponseDTO annulPayment(
            UUID stayId,
            UUID paymentId,
            PaymentAnnulmentRequestDTO paymentRequest);
    StayResponseDTO removePayment(
            UUID stayId,
            UUID paymentId,
            PaymentRemovalRequestDTO paymentRequest);
    void cancelStay(UUID stayId);
    void deleteStay(UUID stayId);

}
