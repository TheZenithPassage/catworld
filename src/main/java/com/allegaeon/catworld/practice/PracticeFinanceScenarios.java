package com.allegaeon.catworld.practice;

import com.allegaeon.catworld.dto.CatRequestDTO;
import com.allegaeon.catworld.dto.OwnerRequestDTO;
import com.allegaeon.catworld.dto.PaymentRegistrationRequestDTO;
import com.allegaeon.catworld.dto.PricingDecisionRequestDTO;
import com.allegaeon.catworld.dto.StayDateFilter;
import com.allegaeon.catworld.dto.StayDateMatchMode;
import com.allegaeon.catworld.dto.StayQuoteCommitRequestDTO;
import com.allegaeon.catworld.dto.StayQuoteRequestDTO;
import com.allegaeon.catworld.dto.StayRequestDTO;
import com.allegaeon.catworld.dto.StayResponseDTO;
import com.allegaeon.catworld.dto.lookup.CurrentCatLookupItem;
import com.allegaeon.catworld.dto.lookup.OwnerLookupItem;
import com.allegaeon.catworld.exception.ConflictException;
import com.allegaeon.catworld.exception.ForbiddenException;
import com.allegaeon.catworld.model.PricingReasonCode;
import com.allegaeon.catworld.model.Sex;
import com.allegaeon.catworld.model.UserRole;
import com.allegaeon.catworld.service.ICatService;
import com.allegaeon.catworld.service.IOwnerService;
import com.allegaeon.catworld.service.IStayService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

@Component
@RequiredArgsConstructor
class PracticeFinanceScenarios {
    private static final BigDecimal DEPOSIT = BigDecimal.valueOf(20_000);
    private static final BigDecimal AGREEMENT = BigDecimal.valueOf(60_000);
    private static final BigDecimal EXAMPLE_AGREEMENT = BigDecimal.valueOf(20_000);
    private static final BigDecimal EXAMPLE_CORRECTION = BigDecimal.valueOf(18_000);
    private static final BigDecimal EXAMPLE_PAYMENT = BigDecimal.valueOf(7_000);

    private final IOwnerService owners;
    private final ICatService cats;
    private final IStayService stays;

    Map<String, String> prepare(String scenario, LocalDate referenceDate) {
        boolean admin = PracticeContext.role() == UserRole.ADMIN;
        boolean needsAgreement = "agreed".equals(scenario) || "settled".equals(scenario);
        if (needsAgreement && !admin) {
            throw new ForbiddenException("Only administrators can agree on a price in this practice scenario");
        }

        Household ana = ensureHousehold("Ana Ruiz", "0000-0001", "Luna", referenceDate);
        LocalDate arrival = referenceDate.plusDays(70);
        Visit visit = new Visit(arrival.atTime(11, 0), arrival.plusDays(3).atTime(18, 0));
        StayResponseDTO stay = findBooking(ana, visit).orElseGet(() -> createBooking(ana, visit));
        if (!"finance".equals(scenario) && stay.isFirstPricePending()) {
            BigDecimal missingDeposit = DEPOSIT.subtract(stay.getTotalPaid());
            if (missingDeposit.signum() > 0) {
                stay = register(stay.getStayId(), missingDeposit, referenceDate);
            }
        }
        if (needsAgreement && stay.isFirstPricePending()) {
            stay = agree(stay, AGREEMENT, null);
        }
        if (needsAgreement && stay.isPricePending()) {
            throw new ConflictException("The practice stay needs an agreed price");
        }
        if ("settled".equals(scenario) && stay.getRemainingAmount().signum() > 0) {
            stay = register(stay.getStayId(), stay.getRemainingAmount(), referenceDate);
        }

        Map<String, String> result = new LinkedHashMap<>();
        result.put("ownerId", ana.ownerId().toString());
        result.put("ownerName", stay.getOwnerName());
        result.put("catId", ana.catId().toString());
        result.put("catName", stay.getCats().iterator().next().getName());
        result.put("stayId", stay.getStayId().toString());
        result.put("arrivalDate", visit.start().toLocalDate().toString());
        result.put("departureDate", visit.end().toLocalDate().toString());
        result.put("depositAmount", DEPOSIT.toPlainString());
        result.put("agreedAmount", AGREEMENT.toPlainString());
        BigDecimal remaining = stay.getRemainingAmount() == null
                ? AGREEMENT.subtract(DEPOSIT) : stay.getRemainingAmount();
        result.put("remainingAmount", remaining.toPlainString());
        result.put("month", YearMonth.from(referenceDate).toString());
        if (admin) {
            UUID example = ensureMonthlyExample(referenceDate);
            result.put("outstandingStayId", example.toString());
            result.put("historyStayId", example.toString());
        }
        return result;
    }

    private Household ensureHousehold(String ownerName, String phone, String catName, LocalDate referenceDate) {
        var existing = owners.searchOwners(ownerName, 0).items().stream()
                .filter(owner -> ownerName.equals(owner.fullName()) && !owner.deceased())
                .findFirst();
        UUID ownerId = existing.map(OwnerLookupItem::id).orElseGet(() ->
                owners.createOwner(OwnerRequestDTO.builder().fullName(ownerName)
                        .primaryPhone(phone).build()).getId());
        UUID catId = existing.flatMap(owner -> owner.currentCats().stream()
                        .filter(cat -> catName.equals(cat.name()) && !cat.deceased()).findFirst())
                .map(CurrentCatLookupItem::id)
                .orElseGet(() -> {
                    LocalDate vaccination = referenceDate.minusDays(30);
                    return cats.createCat(CatRequestDTO.builder().ownerId(ownerId).name(catName).sex(Sex.FEMALE)
                            .birthYear(referenceDate.getYear() - 3)
                            .lastRabiesDate(vaccination).lastTripleFelineDate(vaccination).build()).getId();
                });
        return new Household(ownerId, catId);
    }

    private UUID ensureMonthlyExample(LocalDate referenceDate) {
        Household camila = ensureHousehold("Camila Soto", "0000-0013", "Mía", referenceDate);
        // Arrival and receipt both fall in the reference month, including on its first and last days.
        Visit visit = new Visit(referenceDate.atStartOfDay(), referenceDate.plusDays(1).atTime(10, 0));
        return findBooking(camila, visit).map(StayResponseDTO::getStayId).orElseGet(() -> {
            StayResponseDTO stay = agree(createBooking(camila, visit), EXAMPLE_AGREEMENT, EXAMPLE_AGREEMENT);
            UUID stayId = stay.getStayId();
            register(stayId, EXAMPLE_PAYMENT, referenceDate);
            stays.correctAgreedAmount(stayId, PricingDecisionRequestDTO.builder()
                    .agreedAmount(EXAMPLE_CORRECTION)
                    .reason("Se corrigió el importe para respetar el precio acordado con Camila.")
                    .build());
            return stayId;
        });
    }

    private Optional<StayResponseDTO> findBooking(Household household, Visit visit) {
        var dates = new StayDateFilter(visit.start().toLocalDate(), visit.end().toLocalDate(),
                StayDateMatchMode.STAY_WITHIN_RANGE);
        return stays.searchStays(null, household.catId(), dates, 0).items().stream()
                .filter(stay -> stay.startAt().equals(visit.start()) && stay.endAt().equals(visit.end()))
                .findFirst()
                .map(stay -> stays.getStay(stay.stayId()));
    }

    private StayResponseDTO createBooking(Household household, Visit visit) {
        return stays.createStay(StayRequestDTO.builder().ownerId(household.ownerId())
                .catIds(Set.of(household.catId())).startAt(visit.start()).endAt(visit.end())
                .pricingDecision(PricingDecisionRequestDTO.builder().pricePending(true).build())
                .build());
    }

    private StayResponseDTO agree(StayResponseDTO stay, BigDecimal agreement, BigDecimal specialNightlyAmount) {
        var quote = new StayQuoteRequestDTO(stay.getStartAt(), stay.getEndAt(), stay.getCatIds().size(),
                null, specialNightlyAmount, false, false, false, StayQuoteRequestDTO.LitterMode.OMITTED,
                null, null, null, null);
        var preview = stays.previewFirstPrice(stay.getStayId(), quote);
        var decision = PricingDecisionRequestDTO.builder().agreedAmount(agreement)
                .reasonCode(PricingReasonCode.SPECIAL_PRICE).build();
        return stays.agreeFirstPrice(stay.getStayId(), new StayQuoteCommitRequestDTO(quote, preview.version(), decision));
    }

    private StayResponseDTO register(UUID stayId, BigDecimal amount, LocalDate paymentDate) {
        return stays.registerPayment(stayId, PaymentRegistrationRequestDTO.builder()
                .amount(amount).paymentDate(paymentDate).build());
    }

    private record Household(UUID ownerId, UUID catId) {}
    private record Visit(LocalDateTime start, LocalDateTime end) {}
}
