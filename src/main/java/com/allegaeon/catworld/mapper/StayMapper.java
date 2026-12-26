package com.allegaeon.catworld.mapper;

import com.allegaeon.catworld.dto.StayCatSummaryDTO;
import com.allegaeon.catworld.dto.PaymentState;
import com.allegaeon.catworld.dto.StayRequestDTO;
import com.allegaeon.catworld.dto.StayPaymentResponseDTO;
import com.allegaeon.catworld.dto.StayResponseDTO;
import com.allegaeon.catworld.dto.StayUpdateDTO;
import com.allegaeon.catworld.model.Cat;
import com.allegaeon.catworld.model.Stay;
import com.allegaeon.catworld.model.StayCat;
import com.allegaeon.catworld.model.StayEditRevision;
import com.allegaeon.catworld.model.StayPayment;
import com.allegaeon.catworld.model.StayPaymentAnnulment;
import com.allegaeon.catworld.service.StayLitterPricing;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.text.Collator;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;

@Component
public class StayMapper {

    public StayResponseDTO toResponseDTO(Stay stay) {
        return toResponseDTO(stay, false);
    }

    public StayResponseDTO toResponseDTO(Stay stay, boolean canDelete) {
        long nights = calculateNumberOfNights(stay.getStartAt(), stay.getEndAt());
        long pricingNights = stay.getRetainedPricingNights() == null ? nights : stay.getRetainedPricingNights();
        var litter = StayLitterPricing.retained(stay, pricingNights);
        BigDecimal transfer = stay.getRetainedTransferContribution() == null
                ? calculateTransferSuggestedAmount(stay) : stay.getRetainedTransferContribution();
        var cats = toCatSummaries(stay);

        return StayResponseDTO.builder()
                .stayId(stay.getId())
                .editRevision(StayEditRevision.of(stay))
                .startAt(stay.getStartAt())
                .endAt(stay.getEndAt())
                .cancelledAt(stay.getCancelledAt())
                .createdAt(stay.getCreatedAt())
                .updatedAt(stay.getUpdatedAt())
                .notes(stay.getNotes())
                .catIds(cats.stream()
                        .map(StayCatSummaryDTO::getCatId)
                        .collect(Collectors.toCollection(LinkedHashSet::new)))
                .ownerId(stay.getOwner().getId())
                .ownerName(stay.getOwner().getFullName())
                .cats(cats)
                .numberOfNights(nights)
                .pricingNumberOfNights(pricingNights)
                .retainedNightlyRate(stay.getRetainedNightlyRate())
                .arrivalTransferRequired(stay.isArrivalTransferRequired())
                .departureTransferRequired(stay.isDepartureTransferRequired())
                .transferWaived(stay.isTransferWaived())
                .retainedTransferRate(stay.getRetainedTransferRate())
                .transferSuggestedAmount(transfer)
                .litter(litter)
                .suggestedAmount(StayLitterPricing.combine(
                        calculateSuggestedAmount(stay.getRetainedNightlyRate(), pricingNights), transfer, litter.subtotal()))
                .agreedAmount(stay.getAgreedAmount())
                .pricePending(stay.isPricePending())
                .canDelete(canDelete)
                .build();

    }

    public Stay toEntity(StayRequestDTO stayRequestDTO) {

        return Stay.builder()
                .startAt(stayRequestDTO.getStartAt())
                .endAt(stayRequestDTO.getEndAt())
                .notes(normalizeOptional(stayRequestDTO.getNotes()))
                .arrivalTransferRequired(Boolean.TRUE.equals(stayRequestDTO.getArrivalTransferRequired()))
                .departureTransferRequired(Boolean.TRUE.equals(stayRequestDTO.getDepartureTransferRequired()))
                .transferWaived(Boolean.TRUE.equals(stayRequestDTO.getTransferWaived()))
                .build();

    }

    public Stay updateEntity(Stay stay, StayUpdateDTO stayUpdateDTO) {

        stay.setStartAt(stayUpdateDTO.getStartAt());
        stay.setEndAt(stayUpdateDTO.getEndAt());
        stay.setNotes(normalizeOptional(stayUpdateDTO.getNotes()));
        if (stayUpdateDTO.getArrivalTransferRequired() != null) stay.setArrivalTransferRequired(stayUpdateDTO.getArrivalTransferRequired());
        if (stayUpdateDTO.getDepartureTransferRequired() != null) stay.setDepartureTransferRequired(stayUpdateDTO.getDepartureTransferRequired());

        return stay;

    }

    private String normalizeOptional(String value) {
        if (value == null) return null;
        String normalized = value.trim();
        return normalized.isEmpty() ? null : normalized;
    }

    public StayPaymentResponseDTO toPaymentResponseDTO(
            StayPayment payment,
            StayPaymentAnnulment annulment) {
        return StayPaymentResponseDTO.builder()
                .paymentId(payment.getId())
                .amount(payment.getAmount())
                .paymentDate(payment.getPaymentDate())
                .note(payment.getNote())
                .state(payment.isAnnulled()
                        ? PaymentState.ANNULLED
                        : PaymentState.ACTIVE)
                .registeredByUsername(payment.getRegisteredBy().getUsername())
                .registeredAt(payment.getCreatedAt())
                .annulledByUsername(annulment == null
                        ? null
                        : annulment.getAnnulledBy().getUsername())
                .annulledAt(annulment == null
                        ? null
                        : annulment.getAnnulledAt())
                .build();
    }

    public long calculateNumberOfNights(LocalDateTime startAt, LocalDateTime endAt) {
        return ChronoUnit.DAYS.between(startAt.toLocalDate(), endAt.toLocalDate());
    }

    public BigDecimal calculateSuggestedAmount(
            BigDecimal retainedNightlyRate,
            long numberOfNights) {
        return retainedNightlyRate == null
                ? null
                : retainedNightlyRate.multiply(BigDecimal.valueOf(numberOfNights));
    }

    public BigDecimal calculateTransferSuggestedAmount(Stay stay) { if (stay.isTransferWaived() || stay.getRetainedTransferRate() == null) return BigDecimal.ZERO; long legs = (stay.isArrivalTransferRequired()?1:0) + (stay.isDepartureTransferRequired()?1:0); return stay.getRetainedTransferRate().multiply(BigDecimal.valueOf(legs)); }

    private Set<StayCatSummaryDTO> toCatSummaries(Stay stay) {
        Collator nameOrder = Collator.getInstance(Locale.ROOT);
        nameOrder.setStrength(Collator.PRIMARY);
        return stay.getStayCats().stream()
                .map(StayCat::getCat)
                .sorted(Comparator.comparing(Cat::getName, nameOrder)
                        .thenComparing(cat -> cat.getId().toString()))
                .map(cat -> StayCatSummaryDTO.builder()
                        .catId(cat.getId())
                        .name(cat.getName())
                        .build())
                .collect(Collectors.toCollection(LinkedHashSet::new));
    }

}
