package com.allegaeon.catworld.service;

import com.allegaeon.catworld.dto.lookup.LookupPage;
import com.allegaeon.catworld.dto.lookup.StayLookupItem;
import com.allegaeon.catworld.dto.PendingPricePreviewDTO;
import com.allegaeon.catworld.dto.PendingPricePreviewRequestDTO;
import com.allegaeon.catworld.dto.StayLitterBreakdown;
import com.allegaeon.catworld.dto.PricingDecisionRequestDTO;
import com.allegaeon.catworld.dto.CreationPricingConfirmationDTO;
import com.allegaeon.catworld.dto.ExistingStayPricingConfirmationDTO;
import com.allegaeon.catworld.dto.PaymentAnnulmentRequestDTO;
import com.allegaeon.catworld.dto.PaymentEditRequestDTO;
import com.allegaeon.catworld.dto.PaymentRegistrationRequestDTO;
import com.allegaeon.catworld.dto.PaymentRemovalRequestDTO;
import com.allegaeon.catworld.dto.StayRequestDTO;
import com.allegaeon.catworld.dto.StayResponseDTO;
import com.allegaeon.catworld.dto.StayUpdateDTO;
import com.allegaeon.catworld.dto.StayCreationPricingPreviewRequestDTO;
import com.allegaeon.catworld.dto.StayDatePricingPreviewRequestDTO;
import com.allegaeon.catworld.dto.StayDatePricingPreviewResponseDTO;
import com.allegaeon.catworld.dto.StayPricingPreviewResponseDTO;
import com.allegaeon.catworld.dto.StayQuoteCommitRequestDTO;
import com.allegaeon.catworld.dto.StayQuoteRequestDTO;
import com.allegaeon.catworld.dto.StayQuoteResponseDTO;
import com.allegaeon.catworld.dto.VaccineConflictViolationDTO;
import com.allegaeon.catworld.exception.BadRequestException;
import com.allegaeon.catworld.exception.ConflictException;
import com.allegaeon.catworld.exception.StayEndBeforeActualArrivalException;
import com.allegaeon.catworld.exception.ForbiddenException;
import com.allegaeon.catworld.exception.ResourceNotFoundException;
import com.allegaeon.catworld.exception.StalePricingConfirmationException;
import com.allegaeon.catworld.exception.StaleStayEditException;
import com.allegaeon.catworld.exception.VaccineConflictException;
import com.allegaeon.catworld.mapper.StayMapper;
import com.allegaeon.catworld.model.Cat;
import com.allegaeon.catworld.model.Owner;
import com.allegaeon.catworld.model.Stay;
import com.allegaeon.catworld.model.StayEditRevision;
import com.allegaeon.catworld.model.StayStatus;
import com.allegaeon.catworld.model.StaySchedule;
import com.allegaeon.catworld.model.StayAgreedAmountCorrection;
import com.allegaeon.catworld.model.StayCat;
import com.allegaeon.catworld.model.LitterChoice;
import com.allegaeon.catworld.model.StayPayment;
import com.allegaeon.catworld.model.StayPaymentAnnulment;
import com.allegaeon.catworld.model.StayPaymentEdit;
import com.allegaeon.catworld.model.StayPaymentRemoval;
import com.allegaeon.catworld.model.StayPricingDecision;
import com.allegaeon.catworld.model.StayQuotePricing;
import com.allegaeon.catworld.model.UserAccount;
import com.allegaeon.catworld.model.UserRole;
import com.allegaeon.catworld.repository.CatRepository;
import com.allegaeon.catworld.repository.TransferRateRepository;
import com.allegaeon.catworld.model.TransferRate;
import com.allegaeon.catworld.repository.StayAgreedAmountCorrectionRepository;
import com.allegaeon.catworld.repository.StayPaymentAnnulmentRepository;
import com.allegaeon.catworld.repository.StayPaymentEditRepository;
import com.allegaeon.catworld.repository.StayPaymentRepository;
import com.allegaeon.catworld.repository.StayPaymentRemovalRepository;
import com.allegaeon.catworld.repository.StayPricingDecisionRepository;
import com.allegaeon.catworld.repository.StayRepository;
import com.allegaeon.catworld.repository.StayCatRepository;
import com.allegaeon.catworld.repository.StayOverviewReadRepository;
import com.allegaeon.catworld.dto.StayDateFilter;
import com.allegaeon.catworld.dto.lookup.CurrentCatLookupItem;
import com.allegaeon.catworld.dto.overview.*;
import com.allegaeon.catworld.dto.relationship.CatRelationshipItem;
import com.allegaeon.catworld.dto.relationship.OwnerRelationshipItem;
import com.allegaeon.catworld.dto.relationship.RelationshipPage;
import com.allegaeon.catworld.dto.relationship.RelationshipPreview;
import com.allegaeon.catworld.dto.relationship.StayDetailResponse;
import com.allegaeon.catworld.security.CurrentUserAccountService;
import com.allegaeon.catworld.validation.WholeMonetaryAmount;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.OptionalLong;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import static com.allegaeon.catworld.model.StayMovementType.ARRIVAL;
import static com.allegaeon.catworld.model.StayMovementType.DEPARTURE;
import java.util.stream.Collectors;
import java.util.stream.Stream;

@RequiredArgsConstructor
@Service
public class StayService implements IStayService {

    private final StayRepository stayRepository;
    private final com.allegaeon.catworld.repository.StayLookupReadRepository stayLookupReadRepository;
    private final StayMapper stayMapper;
    private final CatRepository catRepository;
    private final StayCatRepository stayCatRepository;
    private final StayOverviewReadRepository stayOverviewReadRepository;
    private final NightlyReferenceRatePeriodResolver nightlyRates;
    private final TransferRateRepository transferRateRepository;
    private final LitterRateService litterRates;
    private final StayPricingDecisionRepository stayPricingDecisionRepository;
    private final StayAgreedAmountCorrectionRepository
            stayAgreedAmountCorrectionRepository;
    private final StayPaymentRepository stayPaymentRepository;
    private final StayPaymentEditRepository stayPaymentEditRepository;
    private final StayPaymentAnnulmentRepository stayPaymentAnnulmentRepository;
    private final StayPaymentRemovalRepository stayPaymentRemovalRepository;
    private final SensitiveStayContextFactory sensitiveStayContextFactory;
    private final CurrentUserAccountService currentUserAccountService;
    private final DeletionAuthorizationPolicy deletionAuthorizationPolicy;
    private final StayPricingAuthorizationPolicy stayPricingAuthorizationPolicy;
    private final StayPaymentAuthorizationPolicy stayPaymentAuthorizationPolicy;
    private final StayQuoteService stayQuoteService;
    private final Clock clock;
    private final StayActualMovementService stayActualMovementService;

    @Override
    @Transactional(readOnly = true)
    public LookupPage<StayLookupItem> searchStays(UUID ownerId, UUID catId, StayDateFilter dates, int page) {
        if (page < 0 || page > Integer.MAX_VALUE / 5) throw new BadRequestException("Invalid page");
        if (ownerId != null && catId != null) throw new BadRequestException("Choose Owner or Cat, not both");
        if (ownerId == null && catId == null && !dates.active()) throw new BadRequestException("Stay search requires a criterion");
        var result = stayLookupReadRepository.find(ownerId, catId, dates, page);
        return new LookupPage<>(lookupStays(result.getContent()), page, 5, result.getTotalElements());
    }

    @Override
    @Transactional(readOnly = true)
    public StayLookupItem getStayLookup(UUID id) {
        var stay = stayRepository.findById(id).orElseThrow(() -> new ResourceNotFoundException("Stay", id));
        return lookupStays(List.of(stay)).getFirst();
    }

    private List<StayLookupItem> lookupStays(List<Stay> stays) {
        if (stays.isEmpty()) return List.of();
        var cats = stayCatRepository.findOverviewCatsByStayIds(stays.stream().map(Stay::getId).toList());
        return stays.stream().map(stay -> new StayLookupItem(stay.getId(), stay.getStartAt(), stay.getEndAt(),
                new StayLookupItem.Owner(stay.getOwner().getId(), stay.getOwner().getFullName()),
                cats.stream().filter(link -> link.getStay().getId().equals(stay.getId()))
                        .map(link -> new CurrentCatLookupItem(link.getCat().getId(), link.getCat().getName(), link.getCat().isDeceased())).toList())).toList();
    }

    @Override
    @Transactional(readOnly = true)
    public OverviewPage<StayOverviewItem> getStayOverview(int page, Set<com.allegaeon.catworld.model.StayStatus> statuses,
            UUID ownerId, UUID catId, StayDateFilter dates) {
        if (page < 0) throw new BadRequestException("Page must not be negative");
        StaySchedule schedule = StaySchedule.at(clock);
        Page<Stay> stays = stayOverviewReadRepository.find(
                page, OverviewPage.PAGE_SIZE, statuses, ownerId, catId, dates, schedule);
        Map<UUID, List<CurrentCatLookupItem>> cats = new HashMap<>();
        if (!stays.isEmpty()) stayCatRepository.findOverviewCatsByStayIds(stays.stream().map(Stay::getId).toList())
                .forEach(sc -> cats.computeIfAbsent(sc.getStay().getId(), ignored -> new ArrayList<>())
                        .add(new CurrentCatLookupItem(sc.getCat().getId(), sc.getCat().getName(), sc.getCat().isDeceased())));
        return new OverviewPage<>(stays.stream().map(stay -> new StayOverviewItem(stay.getId(),
                stay.effectiveTime(ARRIVAL, clock.getZone()), stay.effectiveTime(DEPARTURE, clock.getZone()), stay.statusAt(schedule),
                stay.getOwner().getId(), stay.getOwner().getFullName(),
                List.copyOf(cats.getOrDefault(stay.getId(), List.of())),
                stay.isArrivalTransferRequired(), stay.isDepartureTransferRequired())).toList(), page, stays.getTotalElements());
    }

    @Override
    @Transactional(readOnly = true)
    public List<StayResponseDTO> getAllStays() {
        return getAllStays(new StayDateFilter(null, null, null));
    }

    @Override
    @Transactional(readOnly = true)
    public List<StayResponseDTO> getAllStays(StayDateFilter dates) {
        StaySchedule schedule = StaySchedule.at(clock);
        List<Stay> stays = dates.active() ? stayOverviewReadRepository.findCollection(dates) : stayRepository.findAll();
        if (stays.isEmpty()) {
            return List.of();
        }

        Map<UUID, List<StayPayment>> paymentsByStay =
                stayPaymentRepository
                        .findAllByStay_IdInOrderByCreatedAtAscIdAsc(
                                stays.stream().map(Stay::getId).toList()
                        )
                        .stream()
                        .collect(Collectors.groupingBy(
                                payment -> payment.getStay().getId(),
                                HashMap::new,
                                Collectors.toList()
                        ));
        Map<UUID, Map<UUID, StayPaymentAnnulment>> annulmentsByStay =
                Optional.ofNullable(stayPaymentAnnulmentRepository
                        .findAllByStayIdInOrderByAnnulledAtAsc(
                                stays.stream().map(Stay::getId).toList()))
                        .orElseGet(List::of)
                        .stream()
                        .collect(Collectors.groupingBy(
                                StayPaymentAnnulment::getStayId,
                                Collectors.toMap(
                                        StayPaymentAnnulment::getPaymentId,
                                        Function.identity()
                                )
                        ));

        Map<UUID, Boolean> deletionAuthorizationByStay = stays.stream()
                .collect(Collectors.toMap(
                        Stay::getId,
                        this::hasDeletionAuthorization
                ));
        List<UUID> deletionAuthorizedStayIds = stays.stream()
                .filter(stay -> deletionAuthorizationByStay.get(stay.getId()))
                .map(Stay::getId)
                .toList();
        Set<UUID> staysWithRemovalHistory = deletionAuthorizedStayIds.isEmpty()
                ? Set.of()
                : emptyIfNull(stayPaymentRemovalRepository
                        .findStayIdsWithRemovalHistory(deletionAuthorizedStayIds));

        List<UUID> pendingStayIds = stays.stream().filter(this::canBeFirstPricePending).map(Stay::getId).toList();
        Set<UUID> previouslyAgreed = pendingStayIds.isEmpty() ? Set.of()
                : stayAgreedAmountCorrectionRepository.findPreviouslyAgreedStayIds(pendingStayIds);
        List<UUID> quotedStayIds = stays.stream().filter(Stay::isQuotePriceCaptured).map(Stay::getId).toList();
        Map<UUID, StayPricingDecision> quotedDecisions = quotedStayIds.isEmpty() ? Map.of()
                : stayPricingDecisionRepository.findAllByStayIdInAndQuotePricing_LitterModeIsNotNull(quotedStayIds)
                        .stream().collect(Collectors.toMap(StayPricingDecision::getStayId, Function.identity()));

        return stays.stream()
                .map(stay -> {
                    var response = toResponseDTO(
                        stay,
                        paymentsByStay.getOrDefault(stay.getId(), List.of()),
                        annulmentsByStay.getOrDefault(stay.getId(), Map.of()),
                        canDeleteStay(
                                deletionAuthorizationByStay.get(stay.getId()),
                                !paymentsByStay.getOrDefault(
                                        stay.getId(), List.of()).isEmpty(),
                                staysWithRemovalHistory.contains(stay.getId())
                        ),
                        schedule,
                        canBeFirstPricePending(stay) && !previouslyAgreed.contains(stay.getId()),
                        quotedDecisions.get(stay.getId())
                    );
                    response.setEffectiveStartAt(stay.effectiveTime(ARRIVAL, clock.getZone()));
                    response.setEffectiveEndAt(stay.effectiveTime(DEPARTURE, clock.getZone()));
                    return response;
                })
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public StayResponseDTO getStay(UUID stayId) {
        return toResponseDTO(getStayEntity(stayId));
    }

    @Override
    public OptionalLong nextScheduledRefreshDelayMillis(List<StayResponseDTO> stays) {
        return millisecondsUntilFirstBoundary(stays.stream()
                .map(stay -> nextScheduledBoundary(stay.getStatus(), stay.getStartAt(), stay.getEndAt()))
                .filter(Objects::nonNull));
    }

    @Override
    public OptionalLong nextScheduledRefreshDelayMillis(StayDetailResponse stay) {
        return millisecondsUntilFirstBoundary(Stream.ofNullable(
                nextScheduledBoundary(stay.status(), stay.startAt(), stay.endAt())));
    }

    private LocalDateTime nextScheduledBoundary(StayStatus status, LocalDateTime startAt, LocalDateTime endAt) {
        return switch (status) {
            case RESERVED -> startAt;
            case CHECKED_IN -> endAt;
            case CHECKED_OUT, CANCELLED -> null;
        };
    }

    @Override
    @Transactional(readOnly = true)
    public OptionalLong nextScheduledOverviewRefreshDelayMillis(Set<StayStatus> statuses, UUID ownerId,
            UUID catId, StayDateFilter dates) {
        return millisecondsUntilFirstBoundary(stayOverviewReadRepository.nextOverviewBoundaries(
                statuses, ownerId, catId, dates, StaySchedule.at(clock)));
    }

    private OptionalLong millisecondsUntilFirstBoundary(Stream<LocalDateTime> boundaries) {
        Instant now = clock.instant();
        var zone = clock.getZone();
        return boundaries
                .map(boundary -> StaySchedule.firstReachedAt(boundary, zone))
                .mapToLong(boundary -> Math.max(1, Duration.between(now, boundary).plusNanos(999_999).toMillis()))
                .min();
    }

    @Override
    @Transactional(readOnly = true)
    public StayDetailResponse getStayDetail(UUID stayId) {
        Stay stay = getStayEntity(stayId);
        StaySchedule schedule = StaySchedule.at(clock);
        StayStatus status = stay.statusAt(schedule);
        Page<Cat> cats = stayCatRepository.findCatsByStayId(
                stayId, PageRequest.of(0, 4));
        Owner owner = stay.getOwner();
        RelationshipPreview<CatRelationshipItem> preview =
                RelationshipResponses.preview(cats, RelationshipResponses::cat);
        return new StayDetailResponse(stay.getId(), status,
                stay.getStartAt(), stay.getEndAt(),
                ChronoUnit.DAYS.between(stay.getStartAt().toLocalDate(),
                        stay.getEndAt().toLocalDate()),
                stay.getNotes(),
                new OwnerRelationshipItem(owner.getId(), owner.getFullName(), owner.isDeceased()), preview,
                stay.isArrivalTransferRequired(), stay.isDepartureTransferRequired(), status.isOpen(),
                status == StayStatus.RESERVED, stayActualMovementService.detailsFor(stay, schedule));
    }

    @Override
    @Transactional(readOnly = true)
    public RelationshipPage<CatRelationshipItem> getStayCats(UUID stayId, int page) {
        getStayEntity(stayId);
        RelationshipResponses.requireValidPage(page);
        return RelationshipResponses.page(
                stayCatRepository.findCatsByStayId(stayId,
                        PageRequest.of(page, RelationshipResponses.PAGE_SIZE)),
                RelationshipResponses::cat);
    }

    @Override
    @Transactional(readOnly = true)
    public StayPricingPreviewResponseDTO previewCreationPricing(
            StayCreationPricingPreviewRequestDTO request) {
        validateEndDateIsAfterStartDate(request.getStartAt(), request.getEndAt());
        UserAccount currentUser = currentUserAccountService.getCurrentUserAccount();
        stayPricingAuthorizationPolicy.authorizeCreation(currentUser);
        List<Cat> cats = resolvePricingPreviewCats(request.getCatIds());
        long nights = stayMapper.calculateNumberOfNights(request.getStartAt(), request.getEndAt());
        BigDecimal nightlyRate = currentNightlyRate(request.getStartAt(), request.getEndAt(), cats.size(), false).nightlyRate();
        TransferBasis transfer = transferBasis(Boolean.TRUE.equals(request.getArrivalTransferRequired()), Boolean.TRUE.equals(request.getDepartureTransferRequired()), Boolean.TRUE.equals(request.getTransferWaived()), () -> transferRateRepository.findById(1L));
        var litter = StayLitterPricing.forCreation(cats, request.getLitterChoices(), nights,
                litterRates::currentRate);
        return creationPreview(nights, nightlyRate, transfer, litter);
    }

    @Override
    @Transactional(readOnly = true)
    public StayDatePricingPreviewResponseDTO previewDateChangePricing(
            UUID stayId, StayDatePricingPreviewRequestDTO request) {
        validateEndDateIsAfterStartDate(request.getStartAt(), request.getEndAt());
        Stay stay = getStayEntity(stayId);
        validateEditAndGetEffectiveStart(stay, request.getStartAt(), request.getEndAt());
        boolean arrival = request.getArrivalTransferRequired() == null ? stay.isArrivalTransferRequired() : request.getArrivalTransferRequired();
        boolean departure = request.getDepartureTransferRequired() == null ? stay.isDepartureTransferRequired() : request.getDepartureTransferRequired();
        boolean waived = request.getTransferWaived() == null ? stay.isTransferWaived() : request.getTransferWaived();
        return dateChangePreview(stay, request.getStartAt(), request.getEndAt(), arrival, departure, waived,
                request.getSelectedNightlyRate(), request.getSelectedTransferRate(), request.getLitterChoices());
    }

    @Override
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public StayResponseDTO createStay(StayRequestDTO stayRequestDTO) {

        validateEndDateIsAfterStartDate(stayRequestDTO.getStartAt(), stayRequestDTO.getEndAt());
        if (stayRequestDTO.getCatIds() == null || stayRequestDTO.getCatIds().isEmpty()) {
            throw new BadRequestException("At least one cat is required to make a reservation");
        }

        Stay stay = stayMapper.toEntity(stayRequestDTO);

        Set<StayCat> stayCats = new HashSet<>();
        List<Cat> cats = new ArrayList<>();
        Owner owner = null;

        for (UUID catId : stayRequestDTO.getCatIds().stream().sorted().toList()) {

            Cat cat = catRepository.findByIdForUpdate(catId)
                    .orElseThrow(() -> new ResourceNotFoundException("Cat", catId));
            cats.add(cat);

            if (cat.getOwner() == null) {
                throw new BadRequestException("A registered owner is required to make a reservation");
            }
            if (owner == null) {
                owner = cat.getOwner();
            } else if (!cat.getOwner().getId().equals(owner.getId())) {
                throw new BadRequestException("Owner must be the same for all the cats");
            }

            StayBookingAvailability.requireAvailable(cat, null, stayRequestDTO.getStartAt(),
                    stayRequestDTO.getEndAt(), clock.getZone());

            stayCats.add(StayCat.builder()
                    .stay(stay)
                    .cat(cat)
                    .build());
        }

        UserAccount currentUser = currentUserAccountService.getCurrentUserAccount();
        stayPricingAuthorizationPolicy.authorizeCreation(currentUser);
        validateVaccineCoverage(
                cats,
                stayRequestDTO.getStartAt(),
                stayRequestDTO.getEndAt(),
                stayRequestDTO.isOverrideVaccineConflicts(),
                currentUser);

        if (stayRequestDTO.getOwnerId() != null && !stayRequestDTO.getOwnerId().equals(owner.getId())) {
            throw new BadRequestException("The cats must belong to the selected owner");
        }
        stay.setOwner(owner);
        stay.setStayCats(stayCats);
        stay.setCreatedBy(currentUser);

        Stay savedStay = saveNewStayPrice(stay, stayRequestDTO, cats, currentUser);
        if (stayRequestDTO.getDeposit() != null) {
            registerPaymentRecord(savedStay, currentUser, stayRequestDTO.getDeposit(), true);
        }
        return toResponseDTO(savedStay);
    }

    private Stay saveNewStayPrice(Stay stay, StayRequestDTO request, List<Cat> cats, UserAccount currentUser) {
        StayQuoteRequestDTO quote = request.getQuote();
        PricingDecisionRequestDTO decision = request.getPricingDecision();
        boolean hasLegacyChoices = request.getLitterChoices() != null && !request.getLitterChoices().isEmpty();
        if (quote != null) {
            if (request.getConfirmation() != null || hasLegacyChoices
                    || (request.getArrivalTransferRequired() != null
                        && !request.getArrivalTransferRequired().equals(quote.arrivalTransferRequired()))
                    || (request.getDepartureTransferRequired() != null
                        && !request.getDepartureTransferRequired().equals(quote.departureTransferRequired()))
                    || (request.getTransferWaived() != null && !request.getTransferWaived().equals(quote.transferWaived()))) {
                throw new BadRequestException("Quote pricing must match the reservation");
            }
            stay.setArrivalTransferRequired(quote.arrivalTransferRequired());
            stay.setDepartureTransferRequired(quote.departureTransferRequired());
            stay.setTransferWaived(quote.transferWaived());
            validateQuoteScope(stay, quote);
            return acceptQuotedPrice(stay, quote, request.getQuoteVersion(), decision, currentUser, true);
        }
        if (request.getQuoteVersion() != null) {
            throw new BadRequestException("A quote is required with its pricing version");
        }
        if (request.getConfirmation() == null && (decision == null || decision.isPricePending())) {
            if (hasLegacyChoices) {
                throw new BadRequestException("Per-cat litter choices require a legacy pricing confirmation");
            }
            if (decision != null) {
                validatePendingPrice(decision);
            }
            stay.setPricePending(true);
            return stayRepository.save(stay);
        }
        return saveLegacyCreationPrice(stay, request, cats, currentUser);
    }

    private Stay saveLegacyCreationPrice(Stay stay, StayRequestDTO request, List<Cat> cats, UserAccount currentUser) {
        TransferBasis transfer = transferBasis(stay.isArrivalTransferRequired(), stay.isDepartureTransferRequired(),
                stay.isTransferWaived(), transferRateRepository::findCurrentForUpdate);
        // Pricing mutations acquire configuration locks in transfer, litter, nightly order.
        long numberOfNights = stayMapper.calculateNumberOfNights(request.getStartAt(), request.getEndAt());
        var litter = StayLitterPricing.forCreation(cats, request.getLitterChoices(), numberOfNights,
                litterRates::currentRateForUpdate);
        var rate = currentNightlyRate(request.getStartAt(), request.getEndAt(), cats.size(), true);
        BigDecimal retainedNightlyRate = rate.nightlyRate();
        BigDecimal accommodation = stayMapper.calculateSuggestedAmount(retainedNightlyRate, numberOfNights);
        BigDecimal suggestedAmount = StayLitterPricing.combine(accommodation, transfer.suggestion(), litter.subtotal());
        PricingDecisionRequestDTO pricingDecision = request.getPricingDecision();
        validateCreationConfirmation(
                request.getConfirmation(), numberOfNights,
                retainedNightlyRate, suggestedAmount, transfer, litter);
        boolean pricePending = pricingDecision != null && pricingDecision.isPricePending();
        if (!pricePending && rate.tie()) {
            throw new BadRequestException("Use a quote to select a nightly rate when eligible periods tie");
        }
        BigDecimal agreedAmount = pricePending
                ? validatePendingPrice(pricingDecision)
                : validatePricingDecision(pricingDecision, suggestedAmount);

        if (pricePending) {
            StayLitterPricing.retain(stay, request.getLitterChoices(), litter.ratePerKg());
        } else {
            StayLitterPricing.retain(stay, litter);
        }
        stay.setRetainedNightlyRate(retainedNightlyRate);
        stay.setRetainedTransferRate(transfer.retainedRate());
        stay.setAgreedAmount(agreedAmount);
        stay.setPricePending(pricePending);

        Stay savedStay = stayRepository.save(stay);
        if (!pricePending) {
            stayPricingDecisionRepository.saveAndFlush(
                    buildPricingDecision(
                            savedStay,
                            null,
                            numberOfNights,
                            null,
                            agreedAmount,
                            pricingDecision.getReason(),
                            currentUser
                    )
            );
        }

        return savedStay;
    }

    @Override
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public StayResponseDTO updateStay(UUID stayId, StayUpdateDTO stayUpdateDTO) {

        validateEndDateIsAfterStartDate(stayUpdateDTO.getStartAt(), stayUpdateDTO.getEndAt());
        Stay stay = getStayEntityForUpdate(stayId);
        if (!StayEditRevision.of(stay).equals(stayUpdateDTO.getExpectedEditRevision())) {
            throw new StaleStayEditException();
        }
        LocalDateTime effectiveStart = validateEditAndGetEffectiveStart(
                stay, stayUpdateDTO.getStartAt(), stayUpdateDTO.getEndAt());
        boolean scheduleChanged = changesSchedule(stay, stayUpdateDTO.getStartAt(), stayUpdateDTO.getEndAt());
        List<Cat> cats = stay.getStayCats().stream().map(StayCat::getCat).toList();
        if (scheduleChanged) {
            cats.stream().map(Cat::getId).sorted().forEach(catRepository::findByIdForUpdate);
        }
        long previousNumberOfNights = stayMapper.calculateNumberOfNights(
                stay.getStartAt(),
                stay.getEndAt()
        );
        long newNumberOfNights = stayMapper.calculateNumberOfNights(
                stayUpdateDTO.getStartAt(),
                stayUpdateDTO.getEndAt()
        );
        boolean requestedArrival = stayUpdateDTO.getArrivalTransferRequired() == null ? stay.isArrivalTransferRequired() : stayUpdateDTO.getArrivalTransferRequired();
        boolean requestedDeparture = stayUpdateDTO.getDepartureTransferRequired() == null ? stay.isDepartureTransferRequired() : stayUpdateDTO.getDepartureTransferRequired();
        int existingLegsForDecision = (stay.isArrivalTransferRequired() ? 1 : 0)
                + (stay.isDepartureTransferRequired() ? 1 : 0);
        int requestedLegsForDecision = (requestedArrival ? 1 : 0) + (requestedDeparture ? 1 : 0);
        boolean keepAgreedPrice = stayUpdateDTO.isKeepAgreedPrice() || stay.isQuotePriceCaptured();
        boolean restartTransfer = keepAgreedPrice && requestedLegsForDecision > 0
                && stayUpdateDTO.isRestartTransferSelection();
        boolean existingWaived = existingLegsForDecision > 0 && stay.isTransferWaived();
        boolean requestedWaived = requestedLegsForDecision > 0 && (stayUpdateDTO.getTransferWaived() == null
                ? existingWaived && !restartTransfer : stayUpdateDTO.getTransferWaived());
        boolean transferChanged = requestedArrival != stay.isArrivalTransferRequired()
                || requestedDeparture != stay.isDepartureTransferRequired() || requestedWaived != existingWaived;
        if (keepAgreedPrice) {
            rejectPriceChangesOnScheduleEdit(stayUpdateDTO);
            boolean transferBasisChanged = transferChanged || restartTransfer;
            BigDecimal previousTransfer = stayMapper.calculateTransferSuggestedAmount(stay);
            BigDecimal rate = (existingLegsForDecision == 0 || restartTransfer) && requestedLegsForDecision > 0
                    ? currentTransferRateForUpdate() : stay.getRetainedTransferRate();
            var requestedTransfer = StayQuoteEconomics.transfer(
                    requestedArrival, requestedDeparture, requestedWaived, rate);
            UserAccount currentUser = null;
            if (previousNumberOfNights != newNumberOfNights
                    || (transferBasisChanged && !sameMoney(previousTransfer, requestedTransfer.amount()))) {
                currentUser = currentUserAccountService.getCurrentUserAccount();
                stayPricingAuthorizationPolicy.authorizeNightCountChange(currentUser);
            }
            validateScheduleEdit(stay, stayUpdateDTO, cats, effectiveStart, scheduleChanged, currentUser);
            if (!stay.isQuotePriceCaptured() && (stay.getAgreedAmount() != null
                    || stay.getRetainedNightlyRate() != null || stay.getRetainedTransferRate() != null
                    || stay.getRetainedLitterRatePerKg() != null
                    || (transferBasisChanged && stay.isPricePending() && stayAgreedAmountCorrectionRepository
                            .existsByStayIdAndPreviousAgreedAmountIsNotNull(stay.getId())))) {
                if (previousNumberOfNights != newNumberOfNights && stay.getRetainedPricingNights() == null) {
                    stay.setRetainedPricingNights(previousNumberOfNights);
                }
                if (transferBasisChanged && stay.getRetainedTransferContribution() == null) {
                    stay.setRetainedTransferContribution(previousTransfer);
                }
            }
            Stay updated = applyScheduleEdit(stay, stayUpdateDTO, requestedWaived);
            if (transferBasisChanged) {
                updated.setRetainedTransferRate(requestedTransfer.rate());
            }
            return toResponseDTO(stayRepository.save(updated));
        }
        BigDecimal requestedTransferRate = stayUpdateDTO.getConfirmation() == null
                ? null : stayUpdateDTO.getConfirmation().getSelectedTransferRate();
        if (requestedTransferRate != null && requestedLegsForDecision == 0) {
            throw new StalePricingConfirmationException();
        }
        // A new transfer captures the current rate before classifying its contribution.
        // An explicit selector may choose that rate only after the transfer edit itself
        // has independently established transfer-pricing eligibility.
        BigDecimal lockedCurrentTransferRate = existingLegsForDecision == 0 && requestedLegsForDecision > 0
                ? currentTransferRateForUpdate() : null;
        BigDecimal previewTransferRate = existingLegsForDecision == 0 && requestedLegsForDecision > 0
                ? lockedCurrentTransferRate
                : (requestedLegsForDecision == 0 ? null : stay.getRetainedTransferRate());
        BigDecimal previewTransferContribution = requestedWaived || previewTransferRate == null
                ? BigDecimal.ZERO : previewTransferRate.multiply(BigDecimal.valueOf(requestedLegsForDecision));
        boolean transferPricingDecisionRequired = !sameMoney(
                stayMapper.calculateTransferSuggestedAmount(stay),
                previewTransferContribution);
        if (requestedTransferRate != null && !transferPricingDecisionRequired) {
            throw new StalePricingConfirmationException();
        }
        if (requestedTransferRate != null && lockedCurrentTransferRate == null) {
            lockedCurrentTransferRate = currentTransferRateForUpdate();
        }
        var previousLitter = StayLitterPricing.retained(stay, previousNumberOfNights);
        var litter = StayLitterPricing.forEdit(stay, stayUpdateDTO.getLitterChoices(), newNumberOfNights,
                litterRates::currentRateForUpdate);
        boolean litterChoicesChanged = StayLitterPricing.choicesChanged(previousLitter, litter);
        boolean pricingAffecting = previousNumberOfNights != newNumberOfNights
                || transferPricingDecisionRequired || litterChoicesChanged;
        ExistingStayPricingConfirmationDTO submittedConfirmation = stayUpdateDTO.getConfirmation();
        boolean submittedConfirmationMatchesRequestedTransferBasis = submittedConfirmation != null
                && submittedConfirmation.getNumberOfNights() != null
                && submittedConfirmation.getNumberOfNights() == newNumberOfNights
                && java.util.Objects.equals(submittedConfirmation.getArrivalTransferRequired(), requestedArrival)
                && java.util.Objects.equals(submittedConfirmation.getDepartureTransferRequired(), requestedDeparture)
                && java.util.Objects.equals(submittedConfirmation.getTransferWaived(), requestedWaived);
        if (!pricingAffecting && submittedConfirmationMatchesRequestedTransferBasis) {
            throw new StalePricingConfirmationException();
        }
        BigDecimal previousAgreedAmount = stay.getAgreedAmount();
        BigDecimal newAgreedAmount = null;
        BigDecimal selectedRetainedNightlyRate = stay.getRetainedNightlyRate();
        UserAccount currentUser = null;

        if (pricingAffecting) {
            currentUser = currentUserAccountService.getCurrentUserAccount();
            authorizePricingChange(currentUser, litterChoicesChanged);
            if (previousNumberOfNights == newNumberOfNights
                    && stayUpdateDTO.getConfirmation() != null
                    && !sameMoney(stayUpdateDTO.getConfirmation().getRetainedNightlyRate(), stay.getRetainedNightlyRate())) {
                throw new StalePricingConfirmationException();
            }
            selectedRetainedNightlyRate = validateDateChangeConfirmation(
                    stayUpdateDTO.getConfirmation(), previousNumberOfNights,
                    newNumberOfNights, stay, stayUpdateDTO.getStartAt(), stayUpdateDTO.getEndAt());
            if (!StayLitterPricing.confirmationMatches(submittedConfirmation.getPreviousLitter(), previousLitter)
                    || !StayLitterPricing.confirmationMatches(submittedConfirmation.getLitter(), litter)) {
                throw new StalePricingConfirmationException();
            }
            int oldTransferLegs = (stay.isArrivalTransferRequired() ? 1 : 0)
                    + (stay.isDepartureTransferRequired() ? 1 : 0);
            int newTransferLegs = (requestedArrival ? 1 : 0) + (requestedDeparture ? 1 : 0);
            BigDecimal selectedTransferRate = oldTransferLegs == 0 && newTransferLegs > 0
                    ? lockedCurrentTransferRate
                    : (newTransferLegs == 0 ? null : stay.getRetainedTransferRate());
            if (requestedTransferRate != null) {
                if (!sameMoney(requestedTransferRate, lockedCurrentTransferRate)) throw new StalePricingConfirmationException();
                selectedTransferRate = lockedCurrentTransferRate;
            }
            BigDecimal transferSuggestion = requestedWaived || selectedTransferRate == null ? BigDecimal.ZERO : selectedTransferRate.multiply(BigDecimal.valueOf((requestedArrival ? 1 : 0) + (requestedDeparture ? 1 : 0)));
            BigDecimal selectedSuggestion = stayMapper.calculateSuggestedAmount(
                    selectedRetainedNightlyRate, newNumberOfNights);
            selectedSuggestion = StayLitterPricing.combine(selectedSuggestion, transferSuggestion, litter.subtotal());
            if (!sameMoney(
                    stayUpdateDTO.getConfirmation().getSuggestedAmount(),
                    selectedSuggestion)) {
                throw new StalePricingConfirmationException();
            }
            if ((stayUpdateDTO.getConfirmation().getArrivalTransferRequired() != null && !java.util.Objects.equals(stayUpdateDTO.getConfirmation().getArrivalTransferRequired(), requestedArrival))
                    || (stayUpdateDTO.getConfirmation().getDepartureTransferRequired() != null && !java.util.Objects.equals(stayUpdateDTO.getConfirmation().getDepartureTransferRequired(), requestedDeparture))
                    || (stayUpdateDTO.getConfirmation().getTransferWaived() != null && !java.util.Objects.equals(stayUpdateDTO.getConfirmation().getTransferWaived(), requestedWaived))
                    || (stayUpdateDTO.getConfirmation().getSelectedTransferRate() == null && !sameMoney(stayUpdateDTO.getConfirmation().getRetainedTransferRate(), selectedTransferRate))
                    || (stayUpdateDTO.getConfirmation().getTransferSuggestedAmount() != null && !sameMoney(stayUpdateDTO.getConfirmation().getTransferSuggestedAmount(), transferSuggestion))) {
                throw new StalePricingConfirmationException();
            }
            boolean transferSnapshotRequired = existingLegsForDecision > 0 || requestedLegsForDecision > 0 || transferChanged
                    || stayUpdateDTO.getConfirmation().getSelectedTransferRate() != null;
            if (transferSnapshotRequired && (stayUpdateDTO.getConfirmation().getArrivalTransferRequired() == null
                    || stayUpdateDTO.getConfirmation().getDepartureTransferRequired() == null
                    || stayUpdateDTO.getConfirmation().getTransferWaived() == null
                    || stayUpdateDTO.getConfirmation().getTransferSuggestedAmount() == null
                    || !sameMoney(stayUpdateDTO.getConfirmation().getRetainedTransferRate(), selectedTransferRate))) {
                throw new StalePricingConfirmationException();
            }
            if (stay.isPricePending()) {
                if (stayUpdateDTO.getPricingDecision() != null) {
                    throw new BadRequestException("Confirm a pending price separately");
                }
            } else if (previousAgreedAmount == null) {
                throw new ConflictException("The stay agreement must exist before it can be revised");
            } else {
                newAgreedAmount = validatePricingDecision(
                        stayUpdateDTO.getPricingDecision(), selectedSuggestion);
                validateAgreementFloor(stayId, newAgreedAmount);
            }
            stay.setRetainedTransferRate(selectedTransferRate);
        }

        validateScheduleEdit(stay, stayUpdateDTO, cats, effectiveStart, scheduleChanged, currentUser);
        stay = applyScheduleEdit(stay, stayUpdateDTO, requestedWaived);
        if (pricingAffecting) {
            StayLitterPricing.retain(stay, litter);
            stay.setRetainedNightlyRate(selectedRetainedNightlyRate);
            stay.setAgreedAmount(newAgreedAmount);
            stay.setRetainedPricingNights(null);
            stay.setRetainedTransferContribution(null);
        } else if (existingLegsForDecision == 0 && requestedLegsForDecision > 0) {
            stay.setRetainedTransferRate(previewTransferRate);
        } else if (requestedLegsForDecision == 0) {
            stay.setRetainedTransferRate(null);
        }

        Stay savedStay = stayRepository.save(stay);
        if (pricingAffecting && !stay.isPricePending()) {
            stayPricingDecisionRepository.saveAndFlush(
                    buildPricingDecision(
                            savedStay,
                            previousNumberOfNights,
                            newNumberOfNights,
                            previousAgreedAmount,
                            newAgreedAmount,
                            stayUpdateDTO.getPricingDecision().getReason(),
                            currentUser
                    )
            );
        }

        return toResponseDTO(savedStay);

    }

    private Stay applyScheduleEdit(Stay stay, StayUpdateDTO request, boolean transferWaived) {
        Stay updated = stayMapper.updateEntity(stay, request);
        updated.setTransferWaived(transferWaived);
        return updated;
    }

    private void rejectPriceChangesOnScheduleEdit(StayUpdateDTO request) {
        if (request.getPricingDecision() != null || request.getConfirmation() != null
                || (request.getLitterChoices() != null && !request.getLitterChoices().isEmpty())) {
            throw new BadRequestException("Changes to a stay's agreement require a separate pricing action");
        }
    }

    private void validateScheduleEdit(Stay stay, StayUpdateDTO request, List<Cat> cats,
            LocalDateTime effectiveStart, boolean scheduleChanged, UserAccount currentUser) {
        if (scheduleChanged) {
            for (Cat cat : cats) {
                StayBookingAvailability.requireAvailable(cat, stay.getId(), effectiveStart, request.getEndAt(),
                        clock.getZone());
            }
        }
        if (request.getEndAt().isAfter(stay.getEndAt())) {
            List<VaccineConflictViolationDTO> conflicts = findVaccineConflicts(cats, request.getStartAt(), request.getEndAt());
            if (!conflicts.isEmpty()) {
                UserAccount actor = currentUser == null ? currentUserAccountService.getCurrentUserAccount() : currentUser;
                validateVaccineOverride(conflicts, request.isOverrideVaccineConflicts(), actor);
            }
        }
    }

    @Override
    @Transactional(readOnly = true)
    public StayQuoteResponseDTO previewFirstPrice(UUID stayId, StayQuoteRequestDTO quote) {
        stayPricingAuthorizationPolicy.authorizeFirstAgreement(currentUserAccountService.getCurrentUserAccount());
        Stay stay = getStayEntity(stayId);
        validateFirstPriceScope(stay, quote);
        return stayQuoteService.calculate(quote);
    }

    @Override
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public StayResponseDTO agreeFirstPrice(UUID stayId, StayQuoteCommitRequestDTO request) {
        Stay stay = getStayEntityForUpdate(stayId);
        UserAccount currentUser = currentUserAccountService.getCurrentUserAccount();
        stayPricingAuthorizationPolicy.authorizeFirstAgreement(currentUser);
        validateFirstPriceScope(stay, request.quote());
        return toResponseDTO(acceptQuotedPrice(
                stay, request.quote(), request.quoteVersion(), request.pricingDecision(), currentUser, false));
    }

    private boolean isFirstPricePending(Stay stay) {
        return canBeFirstPricePending(stay)
                && !stayAgreedAmountCorrectionRepository.existsByStayIdAndPreviousAgreedAmountIsNotNull(stay.getId());
    }

    private boolean canBeFirstPricePending(Stay stay) {
        return stay.isPricePending() && stay.getAgreedAmount() == null && !stay.isQuotePriceCaptured();
    }

    private void validateFirstPriceScope(Stay stay, StayQuoteRequestDTO quote) {
        if (!isFirstPricePending(stay)) {
            throw new StalePricingConfirmationException();
        }
        validateQuoteScope(stay, quote);
    }

    private void validateQuoteScope(Stay stay, StayQuoteRequestDTO quote) {
        if (!Objects.equals(stay.getStartAt(), quote.startAt())
                || !Objects.equals(stay.getEndAt(), quote.endAt())
                || stay.getStayCats().size() != quote.catCount()
                || stay.isArrivalTransferRequired() != quote.arrivalTransferRequired()
                || stay.isDepartureTransferRequired() != quote.departureTransferRequired()) {
            throw new StalePricingConfirmationException();
        }
    }

    private Stay acceptQuotedPrice(Stay stay, StayQuoteRequestDTO request, String version,
            PricingDecisionRequestDTO decision, UserAccount actor, boolean quoteConversion) {
        if (version == null || version.isBlank() || decision == null || decision.isPricePending()
                || decision.getExpectedPendingPriceVersion() != null
                || (decision.getLitterChoices() != null && !decision.getLitterChoices().isEmpty())) {
            throw new BadRequestException("A verified quote and an explicit agreed amount are required");
        }
        StayQuoteResponseDTO quote = stayQuoteService.calculateForUpdate(request);
        if (!version.equals(quote.version())) {
            throw new StalePricingConfirmationException();
        }
        if (quote.rateTie() && request.selectedRateEffectiveFrom() == null && request.specialNightlyAmount() == null) {
            throw new BadRequestException("A nightly rate must be selected when eligible periods tie");
        }
        if (quote.litterMode() == StayQuoteRequestDTO.LitterMode.ESTIMATE_PENDING
                || quote.litterMode() == StayQuoteRequestDTO.LitterMode.ESTIMATE_ACCEPTED && quote.litterAmount() == null) {
            throw new BadRequestException("A litter estimate must be accepted or changed before agreeing the price");
        }

        StayQuoteAgreement agreement = StayQuoteAgreement.resolve(decision.getAgreedAmount(), quote.subtotal(),
                quote.total(), quote.adjustmentReason(), decision.getReasonCode(), decision.getReason(), quoteConversion);
        if (!quoteConversion) {
            validateAgreementFloor(stay.getId(), agreement.amount());
        }

        BigDecimal previousNightlyReference = stay.getRetainedNightlyRate();
        BigDecimal previousTransferReference = stay.getRetainedTransferRate();
        stay.setRetainedNightlyRate(quote.nightlyAmount() != null && quote.nightlyAmount().signum() > 0
                ? quote.nightlyAmount() : null);
        stay.setRetainedTransferRate(quote.transferRate());
        stay.setTransferWaived(request.transferWaived());
        stay.setAgreedAmount(agreement.amount());
        stay.setPricePending(false);
        stay.setQuotePriceCaptured(true);
        Stay saved = stayRepository.save(stay);

        var estimate = quote.litterMode() == StayQuoteRequestDTO.LitterMode.ESTIMATE_ACCEPTED
                ? quote.litterEstimate() : null;
        String reasonCode = agreement.adjustmentReasonCode() == null ? null : agreement.adjustmentReasonCode().name();
        var snapshot = new StayQuotePricing(request.startAt(), request.endAt(), quote.numberOfNights(),
                quote.selectedRateEffectiveFrom(), quote.nightlyAmount(), request.specialNightlyAmount() != null,
                quote.accommodationAmount(), request.arrivalTransferRequired(), request.departureTransferRequired(),
                request.transferWaived(), quote.transferRate(), quote.transferAmount(), quote.litterMode().name(),
                quote.litterAmount(), estimate == null ? null : estimate.quantityKg(),
                estimate == null ? null : estimate.ratePerKg(), quote.subtotal(),
                agreement.adjustmentAmount(), agreement.adjustmentReason(), reasonCode);
        String historyReason = agreement.adjustmentReason() == null ? reasonCode : agreement.adjustmentReason();
        var audit = pricingDecisionBuilder(saved, null, quote.numberOfNights(), null, agreement.amount(),
                historyReason, actor)
                .quotePricing(snapshot)
                .previousNightlyReference(previousNightlyReference)
                .previousTransferReference(previousTransferReference);
        if (agreement.adjustmentAmount() != null && agreement.adjustmentAmount().signum() != 0) {
            audit.sensitiveContext(sensitiveStayContextFactory.create(saved));
        }
        stayPricingDecisionRepository.saveAndFlush(audit.build());
        return saved;
    }

    @Override
    @Transactional(readOnly = true)
    public PendingPricePreviewDTO previewPendingPrice(UUID stayId) {
        return previewPendingPrice(stayId, new PendingPricePreviewRequestDTO(null));
    }

    @Override
    @Transactional(readOnly = true)
    public PendingPricePreviewDTO previewPendingPrice(UUID stayId, PendingPricePreviewRequestDTO request) {
        stayPricingAuthorizationPolicy.authorizeAgreedAmountCorrection(
                currentUserAccountService.getCurrentUserAccount()
        );
        Stay stay = getStayEntity(stayId);
        if (!stay.isPricePending()) {
            throw new StalePricingConfirmationException();
        }
        return pendingPricePreview(stay, request, false);
    }

    @Override
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public StayResponseDTO correctAgreedAmount(
            UUID stayId,
            PricingDecisionRequestDTO pricingDecision) {

        Stay stay = getStayEntityForUpdate(stayId);
        UserAccount currentUser = currentUserAccountService.getCurrentUserAccount();
        stayPricingAuthorizationPolicy.authorizeAgreedAmountCorrection(currentUser);

        boolean pricePending = pricingDecision != null && pricingDecision.isPricePending();
        String expectedVersion = pricingDecision == null ? null : pricingDecision.getExpectedPendingPriceVersion();
        String requestedReason = pricingDecision == null ? null : pricingDecision.getReason();
        var request = new PendingPricePreviewRequestDTO(
                pricingDecision == null ? null : pricingDecision.getLitterChoices());
        boolean requestsLitterChanges = request.litterChoices() != null && !request.litterChoices().isEmpty();
        if (requestsLitterChanges && (!stay.isPricePending() || pricePending || expectedVersion == null)) {
            throw new StalePricingConfirmationException();
        }
        boolean firstAgreement = !pricePending && isFirstPricePending(stay);
        if (firstAgreement) {
            stayPricingAuthorizationPolicy.authorizeFirstAgreement(currentUser);
            if (expectedVersion == null) {
                throw new StalePricingConfirmationException();
            }
        }
        PendingPricePreviewDTO pendingPreview = stay.isPricePending()
                && !pricePending && (expectedVersion != null || requestedReason == null || requestedReason.isBlank())
                ? pendingPricePreview(stay, request, true)
                : null;
        if (expectedVersion != null && (pendingPreview == null || pricePending
                || !expectedVersion.equals(pendingPreview.version()))) {
            throw new StalePricingConfirmationException();
        }

        if (stay.getAgreedAmount() == null && !stay.isPricePending()) {
            throw new ConflictException(
                    "The stay agreement must exist before it can be corrected"
            );
        }

        BigDecimal newAgreedAmount = pricePending
                ? validatePendingPrice(pricingDecision)
                : validateCorrectionAmount(pricingDecision);
        BigDecimal previousAgreedAmount = stay.getAgreedAmount();

        if (sameMoney(previousAgreedAmount, newAgreedAmount)) {
            return toResponseDTO(stay);
        }

        String reason = agreedAmountDecisionReason(pendingPreview, newAgreedAmount, requestedReason);
        if (!pricePending) {
            validateAgreementFloor(stayId, newAgreedAmount);
        }

        stay.setAgreedAmount(newAgreedAmount);
        stay.setPricePending(pricePending);
        BigDecimal previousNightlyReference = stay.getRetainedNightlyRate();
        BigDecimal previousTransferReference = stay.getRetainedTransferRate();
        if (firstAgreement) {
            StayLitterPricing.retain(stay, pendingPreview.litter());
            stay.setRetainedNightlyRate(pendingPreview.retainedNightlyRate());
            stay.setRetainedTransferRate(pendingPreview.retainedTransferRate());
            stay.setRetainedPricingNights(null);
            stay.setRetainedTransferContribution(null);
        }
        long nights = stay.getRetainedPricingNights() == null
                ? stayMapper.calculateNumberOfNights(stay.getStartAt(), stay.getEndAt()) : stay.getRetainedPricingNights();
        var litter = StayLitterPricing.retained(stay, nights);
        Stay savedStay = stayRepository.save(stay);
        if (firstAgreement) {
            stayPricingDecisionRepository.saveAndFlush(pricingDecisionBuilder(
                    savedStay, null, nights, null, newAgreedAmount, reason, currentUser)
                    .previousNightlyReference(previousNightlyReference)
                    .previousTransferReference(previousTransferReference)
                    .build());
        }
        stayAgreedAmountCorrectionRepository.saveAndFlush(
                StayAgreedAmountCorrection.builder()
                        .stayId(savedStay.getId())
                        .previousAgreedAmount(
                                canonicalizeNullable(previousAgreedAmount)
                        )
                        .newAgreedAmount(newAgreedAmount)
                        .litterRatePerKg(litter.ratePerKg())
                        .litterChoices(StayLitterPricing.auditChoices(litter))
                        .decidedBy(currentUser)
                        .decidedAt(Instant.now(clock))
                        .reason(reason)
                        .sensitiveContext(
                                sensitiveStayContextFactory.create(savedStay)
                        )
                        .build()
        );

        return toResponseDTO(savedStay);
    }

    private String agreedAmountDecisionReason(PendingPricePreviewDTO preview, BigDecimal amount, String reason) {
        if (reason != null && !reason.isBlank()) {
            return reason;
        }
        if (preview != null && !preview.previouslyAgreed()
                && (preview.suggestedAmount() == null || sameMoney(amount, preview.suggestedAmount()))) {
            return "Initial price confirmed";
        }
        throw new BadRequestException("A non-blank reason is required to correct the agreed amount");
    }

    private PendingPricePreviewDTO pendingPricePreview(Stay stay, PendingPricePreviewRequestDTO request, boolean forUpdate) {
        boolean previouslyAgreed = stay.isQuotePriceCaptured() || stayAgreedAmountCorrectionRepository
                .existsByStayIdAndPreviousAgreedAmountIsNotNull(stay.getId());
        if (previouslyAgreed) {
            if (request.litterChoices() != null && !request.litterChoices().isEmpty()) {
                throw new StalePricingConfirmationException();
            }
            var decision = capturedQuoteDecision(stay).orElse(null);
            if (decision != null) {
                return reopenedQuotePreview(stay, decision);
            }
        }
        long nights = previouslyAgreed && stay.getRetainedPricingNights() != null ? stay.getRetainedPricingNights()
                : stayMapper.calculateNumberOfNights(stay.getStartAt(), stay.getEndAt());
        BigDecimal nightlyRate = stay.getRetainedNightlyRate();
        BigDecimal transferRate = stay.getRetainedTransferRate();
        BigDecimal transfer = stay.getRetainedTransferContribution();
        boolean transferRateUnavailable;
        LocalDate effectiveFrom = null;
        var previousLitter = StayLitterPricing.retained(stay, nights);
        var litter = previousLitter;
        if (previouslyAgreed) {
            transferRateUnavailable = StayQuoteEconomics.transfer(stay.isArrivalTransferRequired(),
                    stay.isDepartureTransferRequired(), stay.isTransferWaived(), transferRate).unavailable();
            if (transfer == null && !transferRateUnavailable) {
                transfer = stayMapper.calculateTransferSuggestedAmount(stay);
            }
        } else {
            if (forUpdate) {
                // Inherited choices are read only after locking cats, ahead of the configuration locks.
                stay.getStayCats().stream().map(StayCat::getCat).map(Cat::getId).sorted()
                        .forEach(catRepository::findByIdForUpdate);
            }
            TransferBasis currentTransfer = transferBasis(stay.isArrivalTransferRequired(),
                    stay.isDepartureTransferRequired(), stay.isTransferWaived(), forUpdate
                            ? transferRateRepository::findCurrentForUpdate : () -> transferRateRepository.findById(1L));
            transferRate = currentTransfer.retainedRate();
            transfer = currentTransfer.suggestion();
            transferRateUnavailable = currentTransfer.unavailable();
            litter = StayLitterPricing.forPendingConfirmation(stay, request.litterChoices(), nights,
                    Cat::getLitterPreference, forUpdate ? litterRates::currentRateForUpdate : litterRates::currentRate);
            var current = currentNightlyRate(stay.getStartAt(), stay.getEndAt(), stay.getStayCats().size(), forUpdate);
            if (forUpdate && current.tie()) {
                throw new BadRequestException("Use the first-price action to select a nightly rate when eligible periods tie");
            }
            nightlyRate = current.nightlyRate();
            effectiveFrom = current.effectiveFrom();
        }
        BigDecimal accommodation = stayMapper.calculateSuggestedAmount(nightlyRate, nights);
        BigDecimal total = StayLitterPricing.combine(accommodation, transfer, litter.subtotal());
        // Include the price inputs in case two edits share a persisted audit timestamp.
        String version = "%s|%s|%s|%s|%s|%s|%b|%b|%b|%b|%s|%s|%s|%s".formatted(
                stay.getId(), stay.getUpdatedAt(), stay.getStartAt(), stay.getEndAt(),
                stay.getRetainedNightlyRate(), stay.getRetainedTransferRate(), stay.isArrivalTransferRequired(),
                stay.isDepartureTransferRequired(), stay.isTransferWaived(), previouslyAgreed,
                previousLitter.ratePerKg(), StayLitterPricing.auditChoices(previousLitter),
                litter.ratePerKg(), StayLitterPricing.auditChoices(litter));
        if (!previouslyAgreed) {
            version += "|%s|%s|%s".formatted(effectiveFrom, nightlyRate, transferRate);
        }
        return new PendingPricePreviewDTO(
                version,
                previouslyAgreed,
                nights,
                nightlyRate,
                accommodation,
                stay.isArrivalTransferRequired(),
                stay.isDepartureTransferRequired(),
                stay.isTransferWaived(),
                transferRate,
                transfer,
                transferRateUnavailable,
                total,
                litter,
                null
        );
    }

    private PendingPricePreviewDTO reopenedQuotePreview(Stay stay, StayPricingDecision decision) {
        StayQuotePricing quote = decision.getQuotePricing();
        String version = "%s|%s|%s|%s|%s".formatted(
                stay.getId(), stay.getUpdatedAt(), stay.getStartAt(), stay.getEndAt(), decision.getId());
        long legacyLitterNights = stay.getRetainedPricingNights() == null
                ? quote.numberOfNights() : stay.getRetainedPricingNights();
        boolean arrival = Boolean.TRUE.equals(quote.arrivalTransferRequired());
        boolean departure = Boolean.TRUE.equals(quote.departureTransferRequired());
        boolean waived = Boolean.TRUE.equals(quote.transferWaived());
        return new PendingPricePreviewDTO(
                version,
                true,
                quote.numberOfNights(),
                quote.nightlyAmount(),
                quote.accommodationAmount(),
                arrival,
                departure,
                waived,
                quote.transferRate(),
                quote.transferAmount(),
                StayQuoteEconomics.transfer(arrival, departure, waived, quote.transferRate()).unavailable(),
                decision.getNewAgreedAmount(),
                StayLitterPricing.retained(stay, legacyLitterNights),
                quote
        );
    }

    @Override
    @Transactional
    public StayResponseDTO registerPayment(
            UUID stayId,
            PaymentRegistrationRequestDTO paymentRequest) {
        Stay stay = getStayEntityForUpdate(stayId);
        UserAccount currentUser = currentUserAccountService.getCurrentUserAccount();
        registerPaymentRecord(stay, currentUser, paymentRequest, false);
        return toResponseDTO(stay);
    }

    private void registerPaymentRecord(
            Stay stay, UserAccount currentUser, PaymentRegistrationRequestDTO paymentRequest, boolean newStay) {
        stayPaymentAuthorizationPolicy.authorizeMutation(
                currentUser,
                stay.statusAt(StaySchedule.at(clock))
        );
        BigDecimal amount = validatePaymentAmount(
                paymentRequest == null ? null : paymentRequest.getAmount()
        );
        if (paymentRequest.getPaymentDate() == null) {
            throw new BadRequestException("Payment date is required");
        }
        BigDecimal agreement = requirePaymentAgreement(stay);
        BigDecimal activeTotal = newStay ? BigDecimal.ZERO : getActivePaymentTotal(stay.getId());
        validatePaymentTotal(agreement, activeTotal.add(amount),
                "Payment amount exceeds the current remaining amount");

        stayPaymentRepository.saveAndFlush(
                StayPayment.builder()
                        .stay(stay)
                        .amount(amount)
                        .paymentDate(paymentRequest.getPaymentDate())
                        .note(paymentRequest.getNote())
                        .registeredBy(currentUser)
                        .build()
        );
    }

    @Override
    @Transactional
    public StayResponseDTO editPayment(
            UUID stayId,
            UUID paymentId,
            PaymentEditRequestDTO paymentRequest) {
        Stay stay = getStayEntityForUpdate(stayId);
        UserAccount currentUser = currentUserAccountService.getCurrentUserAccount();
        stayPaymentAuthorizationPolicy.authorizeMutation(
                currentUser,
                stay.statusAt(StaySchedule.at(clock))
        );
        BigDecimal agreement = requirePaymentAgreement(stay);
        StayPayment payment = getActivePayment(stayId, paymentId);
        BigDecimal newAmount = validatePaymentAmount(
                paymentRequest == null ? null : paymentRequest.getAmount()
        );
        String reason = requireReason(
                paymentRequest == null ? null : paymentRequest.getReason(),
                "edit"
        );
        BigDecimal previousAmount = payment.getAmount();
        if (previousAmount.compareTo(newAmount) == 0) {
            throw new BadRequestException(
                    "Edited payment amount must differ from the current amount"
            );
        }

        BigDecimal resultingTotal = getActivePaymentTotal(stayId)
                .subtract(previousAmount)
                .add(newAmount);
        validatePaymentTotal(agreement, resultingTotal,
                "Edited payment amount would exceed the agreed amount");

        payment.changeAmount(newAmount);
        StayPayment savedPayment = stayPaymentRepository.saveAndFlush(payment);
        stayPaymentEditRepository.saveAndFlush(
                StayPaymentEdit.builder()
                        .stayId(stayId)
                        .paymentId(savedPayment.getId())
                        .previousAmount(
                                WholeMonetaryAmount.canonicalize(previousAmount)
                        )
                        .newAmount(newAmount)
                        .editedBy(currentUser)
                        .editedAt(Instant.now(clock))
                        .reason(reason)
                        .sensitiveContext(
                                sensitiveStayContextFactory.create(stay)
                        )
                        .paymentDate(savedPayment.getPaymentDate())
                        .paymentNote(savedPayment.getNote())
                        .registeredBy(savedPayment.getRegisteredBy())
                        .registeredAt(savedPayment.getCreatedAt())
                        .build()
        );
        return toResponseDTO(stay);
    }

    @Override
    @Transactional
    public StayResponseDTO annulPayment(
            UUID stayId,
            UUID paymentId,
            PaymentAnnulmentRequestDTO paymentRequest) {
        Stay stay = getStayEntityForUpdate(stayId);
        UserAccount currentUser = currentUserAccountService.getCurrentUserAccount();
        stayPaymentAuthorizationPolicy.authorizeMutation(
                currentUser,
                stay.statusAt(StaySchedule.at(clock))
        );
        requirePaymentAgreement(stay);
        StayPayment payment = getActivePayment(stayId, paymentId);
        String reason = requireReason(
                paymentRequest == null ? null : paymentRequest.getReason(),
                "annul"
        );

        payment.annul();
        StayPayment savedPayment = stayPaymentRepository.saveAndFlush(payment);
        stayPaymentAnnulmentRepository.saveAndFlush(
                StayPaymentAnnulment.builder()
                        .stayId(stayId)
                        .paymentId(savedPayment.getId())
                        .annulledBy(currentUser)
                        .annulledAt(Instant.now(clock))
                        .reason(reason)
                        .sensitiveContext(
                                sensitiveStayContextFactory.create(stay)
                        )
                        .amount(
                                WholeMonetaryAmount.canonicalize(
                                        savedPayment.getAmount()
                                )
                        )
                        .paymentDate(savedPayment.getPaymentDate())
                        .paymentNote(savedPayment.getNote())
                        .registeredBy(savedPayment.getRegisteredBy())
                        .registeredAt(savedPayment.getCreatedAt())
                        .build()
        );
        return toResponseDTO(stay);
    }

    @Override
    @Transactional
    public StayResponseDTO removePayment(
            UUID stayId,
            UUID paymentId,
            PaymentRemovalRequestDTO paymentRequest) {
        Stay stay = getStayEntityForUpdate(stayId);
        UserAccount currentUser = currentUserAccountService.getCurrentUserAccount();
        stayPaymentAuthorizationPolicy.authorizeRemoval(currentUser);
        requirePaymentAgreement(stay);
        StayPayment payment = getPayment(stayId, paymentId);
        String reason = requireReason(
                paymentRequest == null ? null : paymentRequest.getReason(),
                "remove"
        );

        try {
            stayPaymentRemovalRepository.saveAndFlush(
                    StayPaymentRemoval.builder()
                            .sensitiveContext(
                                    sensitiveStayContextFactory.create(stay)
                            )
                            .stayId(stayId)
                            .paymentId(payment.getId())
                            .amount(
                                    WholeMonetaryAmount.canonicalize(
                                            payment.getAmount()
                                    )
                            )
                            .paymentDate(payment.getPaymentDate())
                            .paymentNote(payment.getNote())
                            .annulled(payment.isAnnulled())
                            .registeredBy(payment.getRegisteredBy())
                            .registeredAt(payment.getCreatedAt())
                            .removedBy(currentUser)
                            .removedAt(Instant.now(clock))
                            .reason(reason)
                            .build()
            );
            stayPaymentRepository.delete(payment);
            stayPaymentRepository.flush();
        } catch (DataIntegrityViolationException | OptimisticLockingFailureException exception) {
            throw new ConflictException(
                    "Payment cannot be removed because of a data conflict"
            );
        }
        return toResponseDTO(stay);
    }

    @Override
    @Transactional
    public void cancelStay(UUID stayId) {

        Stay stay = getStayEntityForUpdate(stayId);
        StaySchedule schedule = StaySchedule.at(clock);
        if (stay.statusAt(schedule) != StayStatus.RESERVED) {
            throw new ConflictException("Only a reserved stay can be cancelled");
        }
        stay.setCancelledAt(LocalDateTime.ofInstant(schedule.now(), clock.getZone()));

    }

    @Override
    @Transactional
    public void deleteStay(UUID stayId) {

        Stay stay = getStayEntityForUpdate(stayId);
        UserAccount currentUser = currentUserAccountService.getCurrentUserAccount();
        deletionAuthorizationPolicy.authorize(
                currentUser,
                stay.getCreatedBy(),
                stay.getCreatedAt()
        );
        if (stayPaymentRepository.existsByStay_Id(stayId)) {
            throw new ConflictException(
                    "Stay cannot be deleted while operational payments remain"
            );
        }
        if (currentUser.getRole() == UserRole.STAFF
                && stayPaymentRemovalRepository.existsByStayId(stayId)) {
            throw new ForbiddenException(
                    "Staff cannot delete a stay with payment history"
            );
        }

        try {
            stayRepository.delete(stay);
            stayRepository.flush();
        } catch (DataIntegrityViolationException | OptimisticLockingFailureException exception) {
            throw new ConflictException("Stay cannot be deleted because of a data conflict");
        }

    }

    private Stay getStayEntity(UUID stayId) {
        return stayRepository.findById(stayId)
                .orElseThrow(() -> new ResourceNotFoundException("Stay", stayId));
    }

    private Stay getStayEntityForUpdate(UUID stayId) {
        return stayRepository.findByIdForUpdate(stayId)
                .orElseThrow(() -> new ResourceNotFoundException("Stay", stayId));
    }

    private Cat getCatEntity(UUID id) {
        return catRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Cat", id));
    }

    private LocalDateTime validateEditAndGetEffectiveStart(
            Stay stay, LocalDateTime proposedStart, LocalDateTime proposedEnd) {
        StayStatus status = stay.statusAt(StaySchedule.at(clock));
        if (!status.isOpen()) {
            throw new ConflictException("Closed stays cannot be modified");
        }
        if (status == StayStatus.CHECKED_IN && !proposedStart.toLocalDate().equals(stay.getStartAt().toLocalDate())) {
            throw new ConflictException("The scheduled arrival day cannot change after check-in");
        }
        var actualArrival = stay.actualTime(ARRIVAL, clock.getZone());
        if (actualArrival.isPresent() && proposedEnd.isBefore(actualArrival.get())
                && changesSchedule(stay, proposedStart, proposedEnd)) {
            throw new StayEndBeforeActualArrivalException();
        }
        return actualArrival.orElse(proposedStart);
    }

    private boolean changesSchedule(Stay stay, LocalDateTime proposedStart, LocalDateTime proposedEnd) {
        return !stay.getStartAt().equals(proposedStart) || !stay.getEndAt().equals(proposedEnd);
    }

    private void validateEndDateIsAfterStartDate(LocalDateTime startAt, LocalDateTime endAt) {
        if(startAt.isAfter(endAt) || startAt.isEqual(endAt)) throw new BadRequestException("End time must be after start time");
    }

    private BigDecimal validateRetainedNightlyRate(
            BigDecimal retainedNightlyRate) {
        if (retainedNightlyRate == null) {
            return null;
        }
        if (retainedNightlyRate.signum() <= 0
                || !WholeMonetaryAmount.isSupported(retainedNightlyRate)) {
            throw new ConflictException(
                    "Applicable nightly reference rate is not a valid positive whole amount"
            );
        }
        return WholeMonetaryAmount.canonicalize(retainedNightlyRate);
    }

    private List<Cat> resolvePricingPreviewCats(Set<UUID> catIds) {
        List<Cat> cats = catIds.stream().map(this::getCatEntity).toList();
        UUID ownerId = cats.get(0).getOwner().getId();
        if (cats.stream().anyMatch(cat -> !ownerId.equals(cat.getOwner().getId()))) {
            throw new BadRequestException("Owner must be the same for all the cats");
        }
        return cats;
    }

    private StayQuoteEconomics.RateSelection currentNightlyRate(
            LocalDateTime startAt, LocalDateTime endAt, int catCount, boolean forUpdate) {
        var periods = forUpdate ? nightlyRates.resolveForUpdate(catCount, startAt.toLocalDate(), endAt.toLocalDate())
                : nightlyRates.resolve(catCount, startAt.toLocalDate(), endAt.toLocalDate());
        var rates = periods.stream()
                .map(period -> new StayQuoteResponseDTO.RateOption(
                        period.effectiveFrom(), period.nights(), validateRetainedNightlyRate(period.nightlyRate())))
                .toList();
        return StayQuoteEconomics.selectRate(null, rates);
    }

    private StayPricingPreviewResponseDTO creationPreview(
            long nights, BigDecimal nightlyRate, TransferBasis transfer, StayLitterBreakdown litter) {
        BigDecimal accommodation = stayMapper.calculateSuggestedAmount(nightlyRate, nights);
        BigDecimal suggestion = StayLitterPricing.combine(accommodation, transfer.suggestion(), litter.subtotal());
        return StayPricingPreviewResponseDTO.builder()
                .numberOfNights(nights)
                .retainedNightlyRate(nightlyRate)
                .accommodationSuggestedAmount(accommodation)
                .suggestedAmount(suggestion)
                .litter(litter)
                .arrivalTransferRequired(transfer.arrivalRequired()).departureTransferRequired(transfer.departureRequired())
                .transferWaived(transfer.waived()).retainedTransferRate(transfer.retainedRate()).transferSuggestedAmount(transfer.suggestion()).transferRateUnavailable(transfer.unavailable())
                .confirmation(CreationPricingConfirmationDTO.builder()
                        .numberOfNights(nights)
                        .retainedNightlyRate(nightlyRate)
                        .suggestedAmount(suggestion)
                        .litter(litter)
                        .arrivalTransferRequired(transfer.arrivalRequired()).departureTransferRequired(transfer.departureRequired()).transferWaived(transfer.waived()).retainedTransferRate(transfer.retainedRate()).transferSuggestedAmount(transfer.suggestion())
                        .build())
                .build();
    }

    private TransferBasis transferBasis(boolean arrival, boolean departure, boolean waived, java.util.function.Supplier<Optional<TransferRate>> lookup) {
        BigDecimal rate = arrival || departure ? lookup.get().map(TransferRate::getTransferRate).orElse(null) : null;
        var transfer = StayQuoteEconomics.transfer(arrival, departure, waived, rate);
        return new TransferBasis(arrival, departure, waived, transfer.rate(), transfer.amount(), transfer.unavailable());
    }
    private BigDecimal currentTransferRateForUpdate() {
        return transferRateRepository.findCurrentForUpdate().map(TransferRate::getTransferRate)
                .filter(WholeMonetaryAmount::isSupported).map(WholeMonetaryAmount::canonicalize).orElse(null);
    }
    private record TransferBasis(boolean arrivalRequired, boolean departureRequired, boolean waived, BigDecimal retainedRate, BigDecimal suggestion, boolean unavailable) {}

    private StayDatePricingPreviewResponseDTO dateChangePreview(
            Stay stay, LocalDateTime startAt, LocalDateTime endAt, boolean arrival, boolean departure,
            boolean waived, BigDecimal selectedNightlyRate, BigDecimal selectedTransferRate,
            Map<UUID, LitterChoice> litterChoices) {
        long previousNights = stayMapper.calculateNumberOfNights(
                stay.getStartAt(), stay.getEndAt());
        long nights = stayMapper.calculateNumberOfNights(startAt, endAt);
        var previousLitter = StayLitterPricing.retained(stay, previousNights);
        var litter = StayLitterPricing.forEdit(stay, litterChoices, nights, litterRates::currentRate);
        BigDecimal currentApplicableNightlyRate = currentNightlyRate(
                startAt, endAt, stay.getStayCats().size(), false).nightlyRate();
        BigDecimal previousTransfer = stayMapper.calculateTransferSuggestedAmount(stay);
        int oldTransferLegs = (stay.isArrivalTransferRequired() ? 1 : 0)
                + (stay.isDepartureTransferRequired() ? 1 : 0);
        int newTransferLegs = (arrival ? 1 : 0) + (departure ? 1 : 0);
        BigDecimal retainedTransfer = newTransferLegs == 0 ? null : stay.getRetainedTransferRate();
        if (oldTransferLegs == 0 && newTransferLegs > 0) {
            retainedTransfer = transferBasis(arrival, departure, waived,
                    () -> transferRateRepository.findById(1L)).retainedRate();
        }
        BigDecimal defaultTransferSuggestion = waived || retainedTransfer == null
                ? BigDecimal.ZERO
                : retainedTransfer.multiply(BigDecimal.valueOf(newTransferLegs));
        boolean transferPricingDecisionRequired = previousTransfer.compareTo(defaultTransferSuggestion) != 0;
        if (selectedTransferRate != null && !transferPricingDecisionRequired) {
            throw new StalePricingConfirmationException();
        }
        if (selectedTransferRate != null) {
            BigDecimal current = transferBasis(arrival, departure, waived,
                    () -> transferRateRepository.findById(1L)).retainedRate();
            if (!sameMoney(selectedTransferRate, current)) {
                throw new StalePricingConfirmationException();
            }
            retainedTransfer = current;
        }
        BigDecimal retainedNightlyRate = stay.getRetainedNightlyRate();
        if (selectedNightlyRate != null) {
            if (previousNights == nights
                    || !sameMoney(selectedNightlyRate,
                    currentApplicableNightlyRate)) {
                throw new StalePricingConfirmationException();
            }
            retainedNightlyRate = currentApplicableNightlyRate;
        }
        BigDecimal transferSuggestion = waived || retainedTransfer == null ? BigDecimal.ZERO : retainedTransfer.multiply(BigDecimal.valueOf((arrival ? 1 : 0) + (departure ? 1 : 0)));
        boolean litterChoicesChanged = StayLitterPricing.choicesChanged(previousLitter, litter);
        boolean pricingDecisionRequired = previousNights != nights
                || transferPricingDecisionRequired || litterChoicesChanged;
        if (pricingDecisionRequired) {
            UserAccount currentUser = currentUserAccountService.getCurrentUserAccount();
            authorizePricingChange(currentUser, litterChoicesChanged);
        }
        BigDecimal accommodationSuggestion = stayMapper.calculateSuggestedAmount(
                retainedNightlyRate, nights);
        BigDecimal suggestion = StayLitterPricing.combine(accommodationSuggestion, transferSuggestion, litter.subtotal());
        ExistingStayPricingConfirmationDTO confirmation = pricingDecisionRequired
                ? ExistingStayPricingConfirmationDTO.builder()
                        .previousNumberOfNights(previousNights)
                        .previousAgreedAmount(stay.getAgreedAmount())
                        .previousPricePending(stay.isPricePending())
                        .numberOfNights(nights)
                        .retainedNightlyRate(retainedNightlyRate)
                        .suggestedAmount(suggestion)
                        .previousLitter(previousLitter)
                        .litter(litter)
                        .arrivalTransferRequired(arrival).departureTransferRequired(departure).transferWaived(waived).retainedTransferRate(retainedTransfer).selectedTransferRate(selectedTransferRate).transferSuggestedAmount(transferSuggestion)
                        .build()
                : null;
        return StayDatePricingPreviewResponseDTO.builder()
                .pricingDecisionRequired(pricingDecisionRequired)
                .currentNumberOfNights(previousNights)
                .currentAgreedAmount(stay.getAgreedAmount())
                .currentPricePending(stay.isPricePending())
                .numberOfNights(nights)
                .currentApplicableNightlyRate(currentApplicableNightlyRate)
                .retainedNightlyRate(retainedNightlyRate)
                .accommodationSuggestedAmount(accommodationSuggestion)
                .suggestedAmount(suggestion)
                .litter(litter)
                .arrivalTransferRequired(arrival).departureTransferRequired(departure).transferWaived(waived).retainedTransferRate(retainedTransfer).transferSuggestedAmount(transferSuggestion).transferRateUnavailable((arrival || departure) && !waived && retainedTransfer == null)
                .confirmation(confirmation)
                .build();
    }

    private void authorizePricingChange(UserAccount currentUser, boolean litterChoicesChanged) {
        if (litterChoicesChanged) {
            stayPricingAuthorizationPolicy.authorizeLitterChange(currentUser);
        } else {
            stayPricingAuthorizationPolicy.authorizeNightCountChange(currentUser);
        }
    }

    private void validateCreationConfirmation(
            CreationPricingConfirmationDTO confirmation, long nights,
            BigDecimal retainedRate, BigDecimal suggestion, TransferBasis transfer, StayLitterBreakdown litter) {
        if (confirmation == null || confirmation.getNumberOfNights() == null) {
            throw new BadRequestException("Pricing confirmation is required");
        }
        if (confirmation.getNumberOfNights() != nights
                || !sameMoney(confirmation.getRetainedNightlyRate(), retainedRate)
                || !sameMoney(confirmation.getSuggestedAmount(), suggestion)
                || !java.util.Objects.equals(confirmation.getArrivalTransferRequired(), transfer.arrivalRequired())
                || !java.util.Objects.equals(confirmation.getDepartureTransferRequired(), transfer.departureRequired())
                || !java.util.Objects.equals(confirmation.getTransferWaived(), transfer.waived())
                || !sameMoney(confirmation.getRetainedTransferRate(), transfer.retainedRate())
                || !sameMoney(confirmation.getTransferSuggestedAmount(), transfer.suggestion())
                || !StayLitterPricing.confirmationMatches(confirmation.getLitter(), litter)) {
            throw new StalePricingConfirmationException();
        }
    }

    private BigDecimal validateDateChangeConfirmation(
            ExistingStayPricingConfirmationDTO confirmation,
            long previousNights, long proposedNights, Stay stay, LocalDateTime startAt, LocalDateTime endAt) {
        if (confirmation == null
                || confirmation.getPreviousNumberOfNights() == null
                || confirmation.getNumberOfNights() == null) {
            throw new BadRequestException("Pricing confirmation is required");
        }
        Boolean previousPricePending = confirmation.getPreviousPricePending();
        if (confirmation.getPreviousNumberOfNights() != previousNights
                || !sameMoney(confirmation.getPreviousAgreedAmount(), stay.getAgreedAmount())
                || (previousPricePending != null && previousPricePending != stay.isPricePending())
                || confirmation.getNumberOfNights() != proposedNights) {
            throw new StalePricingConfirmationException();
        }

        BigDecimal submittedRate = confirmation.getRetainedNightlyRate();
        if (submittedRate != null
                && (submittedRate.signum() <= 0
                || !WholeMonetaryAmount.isSupported(submittedRate))) {
            throw new StalePricingConfirmationException();
        }
        BigDecimal selectedRate = canonicalizeNullable(submittedRate);
        BigDecimal originalRate = canonicalizeNullable(
                stay.getRetainedNightlyRate());
        if (sameMoney(selectedRate, originalRate)) {
            return originalRate;
        }

        if (stay.getStayCats().isEmpty()) {
            throw new StalePricingConfirmationException();
        }
        BigDecimal currentRate = currentNightlyRate(
                startAt, endAt, stay.getStayCats().size(), true).nightlyRate();
        if (currentRate == null || !sameMoney(selectedRate, currentRate)) {
            throw new StalePricingConfirmationException();
        }
        return currentRate;
    }

    private boolean sameMoney(BigDecimal clientValue, BigDecimal authoritative) {
        return clientValue == null ? authoritative == null
                : authoritative != null && clientValue.compareTo(authoritative) == 0;
    }

    private BigDecimal validatePendingPrice(PricingDecisionRequestDTO pricingDecision) {
        if (pricingDecision.getAgreedAmount() != null) {
            throw new BadRequestException("Choose either an agreed amount or a pending price");
        }
        return null;
    }

    private BigDecimal validatePricingDecision(
            PricingDecisionRequestDTO pricingDecision,
            BigDecimal suggestedAmount) {
        if (pricingDecision == null) {
            throw new BadRequestException("An explicit pricing decision is required");
        }

        BigDecimal agreedAmount = pricingDecision.getAgreedAmount();
        if (pricingDecision.isPricePending() || agreedAmount == null
                || agreedAmount.signum() < 0
                || !WholeMonetaryAmount.isSupported(agreedAmount)) {
            throw new BadRequestException(
                    "Agreed amount must be a non-negative whole number with at most 19 digits"
            );
        }

        BigDecimal canonicalAgreedAmount =
                WholeMonetaryAmount.canonicalize(agreedAmount);
        if (suggestedAmount != null
                && suggestedAmount.compareTo(canonicalAgreedAmount) != 0
                && (pricingDecision.getReason() == null
                || pricingDecision.getReason().isBlank())) {
            throw new BadRequestException(
                    "A non-blank pricing decision reason is required when the agreed amount differs from the suggestion"
            );
        }
        return canonicalAgreedAmount;
    }

    private BigDecimal validateCorrectionAmount(
            PricingDecisionRequestDTO pricingDecision) {
        if (pricingDecision == null) {
            throw new BadRequestException(
                    "An explicit pricing correction decision is required"
            );
        }

        BigDecimal agreedAmount = pricingDecision.getAgreedAmount();
        if (agreedAmount == null
                || agreedAmount.signum() < 0
                || !WholeMonetaryAmount.isSupported(agreedAmount)) {
            throw new BadRequestException(
                    "Agreed amount must be a non-negative whole number with at most 19 digits"
            );
        }

        return WholeMonetaryAmount.canonicalize(agreedAmount);
    }

    private BigDecimal validatePaymentAmount(BigDecimal amount) {
        if (amount == null
                || amount.signum() <= 0
                || !WholeMonetaryAmount.isSupported(amount)) {
            throw new BadRequestException(
                    "Payment amount must be a positive whole number with at most 19 digits"
            );
        }
        return WholeMonetaryAmount.canonicalize(amount);
    }

    private BigDecimal requirePaymentAgreement(Stay stay) {
        if (stay.isPricePending()) {
            return null;
        }
        if (stay.getAgreedAmount() == null) {
            throw new ConflictException(
                    "The stay agreement must be initialized before changing payments"
            );
        }
        return WholeMonetaryAmount.canonicalize(stay.getAgreedAmount());
    }

    private void validatePaymentTotal(BigDecimal agreement, BigDecimal total, String error) {
        if (agreement != null && total.compareTo(agreement) > 0) {
            throw new ConflictException(error);
        }
        if (!WholeMonetaryAmount.isSupported(total)) {
            throw new ConflictException("Payment total exceeds the supported monetary amount");
        }
    }

    private BigDecimal getActivePaymentTotal(UUID stayId) {
        BigDecimal total = stayPaymentRepository.sumActiveAmountByStayId(stayId);
        return total == null
                ? BigDecimal.ZERO
                : WholeMonetaryAmount.canonicalize(total);
    }

    private void validateAgreementFloor(
            UUID stayId,
            BigDecimal proposedAgreement) {
        if (getActivePaymentTotal(stayId).compareTo(proposedAgreement) > 0) {
            throw new ConflictException(
                    "Agreed amount cannot be lower than active payments"
            );
        }
    }

    private StayPayment getActivePayment(UUID stayId, UUID paymentId) {
        StayPayment payment = getPayment(stayId, paymentId);
        if (payment.isAnnulled()) {
            throw new ConflictException("Annulled payments are immutable");
        }
        return payment;
    }

    private StayPayment getPayment(UUID stayId, UUID paymentId) {
        return stayPaymentRepository
                .findByIdAndStay_Id(paymentId, stayId)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Stay payment",
                        paymentId
                ));
    }

    private String requireReason(String reason, String action) {
        if (reason == null || reason.isBlank()) {
            throw new BadRequestException(
                    "A non-blank reason is required to " + action + " a payment"
            );
        }
        return reason;
    }

    private StayPricingDecision buildPricingDecision(
            Stay stay,
            Long previousNumberOfNights,
            long newNumberOfNights,
            BigDecimal previousAgreedAmount,
            BigDecimal newAgreedAmount,
            String reason,
            UserAccount currentUser) {
        var litter = StayLitterPricing.retained(stay, newNumberOfNights);
        BigDecimal suggestion = StayLitterPricing.combine(
                stayMapper.calculateSuggestedAmount(stay.getRetainedNightlyRate(), newNumberOfNights),
                stayMapper.calculateTransferSuggestedAmount(stay), litter.subtotal());
        return pricingDecisionBuilder(stay, previousNumberOfNights, newNumberOfNights, previousAgreedAmount,
                newAgreedAmount, reason, currentUser)
                .sensitiveContext(suggestion != null && !sameMoney(suggestion, newAgreedAmount)
                        ? sensitiveStayContextFactory.create(stay) : null)
                .build();
    }

    private StayPricingDecision.StayPricingDecisionBuilder pricingDecisionBuilder(
            Stay stay, Long previousNumberOfNights, long newNumberOfNights, BigDecimal previousAgreedAmount,
            BigDecimal newAgreedAmount, String reason, UserAccount currentUser) {
        var litter = StayLitterPricing.retained(stay, newNumberOfNights);
        return StayPricingDecision.builder()
                .stayId(stay.getId())
                .retainedNightlyRate(
                        canonicalizeNullable(stay.getRetainedNightlyRate())
                )
                .arrivalTransferRequired(stay.isArrivalTransferRequired())
                .departureTransferRequired(stay.isDepartureTransferRequired())
                .transferWaived(stay.isTransferWaived())
                .retainedTransferRate(canonicalizeNullable(stay.getRetainedTransferRate()))
                .litterRatePerKg(litter.ratePerKg())
                .litterDailyHalfKilos(StayLitterPricing.dailyHalfKilos(litter))
                .litterChoices(StayLitterPricing.auditChoices(litter))
                .previousNumberOfNights(previousNumberOfNights)
                .newNumberOfNights(newNumberOfNights)
                .previousAgreedAmount(
                        canonicalizeNullable(previousAgreedAmount)
                )
                .newAgreedAmount(newAgreedAmount)
                .decidedBy(currentUser)
                .decidedAt(Instant.now(clock))
                .reason(reason);
    }

    private BigDecimal canonicalizeNullable(BigDecimal amount) {
        return amount == null
                ? null
                : WholeMonetaryAmount.canonicalize(amount);
    }

    private void validateVaccineCoverage(
            List<Cat> cats,
            LocalDateTime stayStartAt,
            LocalDateTime stayEndAt,
            boolean overrideVaccineConflicts,
            UserAccount currentUser) {

        List<VaccineConflictViolationDTO> vaccineConflicts = findVaccineConflicts(cats, stayStartAt, stayEndAt);
        if (!vaccineConflicts.isEmpty()) {
            validateVaccineOverride(vaccineConflicts, overrideVaccineConflicts, currentUser);
        }

    }

    private List<VaccineConflictViolationDTO> findVaccineConflicts(List<Cat> cats, LocalDateTime stayStartAt,
                                                                    LocalDateTime stayEndAt) {
        LocalDate stayStartDate = stayStartAt.toLocalDate();
        LocalDate stayEndDate = stayEndAt.toLocalDate();
        List<VaccineConflictViolationDTO> conflicts = new ArrayList<>();

        for (Cat cat : cats) {
            for (var conflict : StayVaccineCoverage.findConflicts(
                    cat.getLastRabiesDate(), cat.getLastTripleFelineDate(), stayStartDate, stayEndDate)) {
                conflicts.add(VaccineConflictViolationDTO.builder()
                        .catId(cat.getId())
                        .catName(cat.getName())
                        .vaccineType(conflict.vaccineType())
                        .reason(conflict.reason())
                        .vaccinatedOn(conflict.vaccinatedOn())
                        .expiresOn(conflict.expiresOn())
                        .build());
            }
        }

        return conflicts;
    }

    private void validateVaccineOverride(
            List<VaccineConflictViolationDTO> vaccineConflicts,
            boolean overrideVaccineConflicts,
            UserAccount currentUser) {

        if (currentUser.getRole() == UserRole.ADMIN && overrideVaccineConflicts) {
            return;
        }

        throw new VaccineConflictException(vaccineConflicts);
    }

    private StayResponseDTO toResponseDTO(Stay stay) {
        return toResponseDTO(
                stay,
                stayPaymentRepository
                        .findAllByStay_IdOrderByCreatedAtAscIdAsc(stay.getId()),
                Optional.ofNullable(stayPaymentAnnulmentRepository
                        .findAllByStayIdOrderByAnnulledAtAsc(stay.getId()))
                        .orElseGet(List::of)
                        .stream()
                        .collect(Collectors.toMap(
                                StayPaymentAnnulment::getPaymentId,
                                Function.identity()
                        ))
        );
    }

    private StayResponseDTO toResponseDTO(
            Stay stay,
            List<StayPayment> payments,
            Map<UUID, StayPaymentAnnulment> annulmentsByPayment) {
        boolean deletionAuthorized = hasDeletionAuthorization(stay);
        return toResponseDTO(
                stay,
                payments,
                annulmentsByPayment,
                canDeleteStay(
                        deletionAuthorized,
                        !payments.isEmpty(),
                        deletionAuthorized
                                && stayPaymentRemovalRepository.existsByStayId(
                                        stay.getId())
                )
        );
    }

    private StayResponseDTO toResponseDTO(
            Stay stay,
            List<StayPayment> payments,
            Map<UUID, StayPaymentAnnulment> annulmentsByPayment,
            boolean canDelete) {
        return toResponseDTO(stay, payments, annulmentsByPayment, canDelete, StaySchedule.at(clock),
                isFirstPricePending(stay), capturedQuoteDecision(stay).orElse(null));
    }

    private StayResponseDTO toResponseDTO(
            Stay stay,
            List<StayPayment> payments,
            Map<UUID, StayPaymentAnnulment> annulmentsByPayment,
            boolean canDelete,
            StaySchedule schedule,
            boolean firstPricePending,
            StayPricingDecision quotedDecision) {
        StayResponseDTO response = stayMapper.toResponseDTO(
                stay,
                canDelete
        );
        response.setStatus(stay.statusAt(schedule));
        response.setFirstPricePending(firstPricePending);
        if (quotedDecision != null) {
            StayQuotePricing quotePricing = quotedDecision.getQuotePricing();
            response.setQuotePricing(quotePricing);
            response.setOriginalAgreedAmount(quotedDecision.getNewAgreedAmount());
            response.setPricingNumberOfNights(quotePricing.numberOfNights());
            response.setSuggestedAmount(quotePricing.subtotal());
            response.setTransferSuggestedAmount(quotePricing.transferAmount());
        }
        StayPaymentEconomics economics = StayPaymentEconomics.calculate(
                stay.getAgreedAmount(),
                payments,
                stay.getCancelledAt() != null,
                stay.isPricePending()
        );
        response.setTotalPaid(economics.totalPaid());
        response.setRemainingAmount(economics.remainingAmount());
        response.setPaymentCondition(economics.paymentCondition());
        response.setPayments(
                payments.stream()
                        .map(payment -> stayMapper.toPaymentResponseDTO(
                                payment,
                                annulmentsByPayment.get(payment.getId())
                        ))
                        .toList()
        );
        return response;
    }

    private Optional<StayPricingDecision> capturedQuoteDecision(Stay stay) {
        return stay.isQuotePriceCaptured()
                ? stayPricingDecisionRepository.findFirstByStayIdAndQuotePricing_LitterModeIsNotNull(stay.getId())
                : Optional.empty();
    }

    private boolean hasDeletionAuthorization(Stay stay) {
        return deletionAuthorizationPolicy.canDelete(
                stay.getCreatedBy(),
                stay.getCreatedAt()
        );
    }

    private boolean canDeleteStay(
            boolean deletionAuthorized,
            boolean hasOperationalPayments,
            boolean hasRemovalHistory) {
        if (!deletionAuthorized || hasOperationalPayments) {
            return false;
        }
        if (!hasRemovalHistory) {
            return true;
        }
        UserAccount currentUser = currentUserAccountService.getCurrentUserAccount();
        return currentUser != null && currentUser.getRole() == UserRole.ADMIN;
    }

    private Set<UUID> emptyIfNull(Set<UUID> values) {
        return values == null ? Set.of() : values;
    }

}
