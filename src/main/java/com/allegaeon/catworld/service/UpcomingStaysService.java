package com.allegaeon.catworld.service;

import com.allegaeon.catworld.dto.OperationsArrival;
import com.allegaeon.catworld.dto.OperationsArrival.ArrivalCat;
import com.allegaeon.catworld.dto.OperationsDeparture;
import com.allegaeon.catworld.dto.OperationsDeparture.DepartureCat;
import com.allegaeon.catworld.dto.OperationsPreparation;
import com.allegaeon.catworld.dto.OperationsPreparation.PendingReview;
import com.allegaeon.catworld.dto.OperationsPreparation.PreparationCat;
import com.allegaeon.catworld.dto.OperationsPreparation.VaccineWarning;
import com.allegaeon.catworld.dto.OperationsStayOwner;
import com.allegaeon.catworld.exception.BadRequestException;
import com.allegaeon.catworld.model.LitterPreference;
import com.allegaeon.catworld.model.StaySchedule;
import com.allegaeon.catworld.model.StayStatus;
import com.allegaeon.catworld.model.UserRole;
import com.allegaeon.catworld.repository.CatIntakeReviewRepository;
import com.allegaeon.catworld.repository.CatIntakeReviewRepository.PendingCatReview;
import com.allegaeon.catworld.repository.StayRepository;
import com.allegaeon.catworld.repository.StayRepository.ArrivalRow;
import com.allegaeon.catworld.repository.StayRepository.MovementRow;
import com.allegaeon.catworld.repository.StayRepository.PreparationRow;
import com.allegaeon.catworld.repository.StayRepository.StayCatRow;
import com.allegaeon.catworld.security.CurrentUserAccountService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.math.BigInteger;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;

import static java.util.stream.Collectors.groupingBy;
import static java.util.stream.Collectors.mapping;
import static java.util.stream.Collectors.toList;
import static java.util.stream.Collectors.toSet;

@Service
@RequiredArgsConstructor
public class UpcomingStaysService {
    // Scheduled times are stored as MySQL DATETIME(6).
    private static final LocalDate LAST_STORED_DATE = LocalDate.of(9999, 12, 31);

    private final StayRepository stays;
    private final CatIntakeReviewRepository intakeReviews;
    private final CurrentUserAccountService currentUser;
    private final Clock clock;

    @Transactional(readOnly = true)
    public MovementWindow<OperationsPreparation> preparation(BigInteger daysAhead, LocalDate date) {
        CalendarWindow window = calendarWindow(daysAhead, date);
        LocalDateTime dayStart = date == null ? null : date.atStartOfDay();
        List<PreparationRow> rows = stays.findPreparationRows(window.schedule().cutoff(), dayStart, window.endExclusive())
                .stream().filter(row -> {
                    StayStatus status = statusAt(row, window);
                    return status == StayStatus.RESERVED || (date != null && status == StayStatus.CHECKED_IN);
                }).toList();
        boolean canReview = canManageIntake();
        Map<UUID, List<PendingReview>> reviewsByCat = canReview ? pendingReviews(rows) : Map.of();

        List<OperationsPreparation> preparation = groupByStay(rows).values().stream().map(stayRows -> {
            PreparationRow stay = stayRows.getFirst();
            List<PreparationCat> cats = stayRows.stream()
                    .map(row -> new PreparationCat(row.getCatId(), row.getCatName(), vaccineWarnings(row),
                            canReview ? reviewsFor(row, reviewsByCat) : null))
                    .toList();
            boolean canInvite = canReview && statusAt(stay, window) == StayStatus.RESERVED;
            return new OperationsPreparation(stay.getStayId(), stay.getStartAt(), stay.getEndAt(),
                    ownerOf(stay), cats, canInvite);
        }).filter(stay -> stay.cats().stream().anyMatch(PreparationCat::needsPreparation)).toList();

        Stream<LocalDateTime> boundaries = date == null
                ? preparation.stream().map(OperationsPreparation::startAt)
                : preparation.stream().flatMap(stay -> Stream.of(stay.startAt(), stay.endAt()));
        return new MovementWindow<>(preparation, refreshAfterMs(window, boundaries));
    }

    @Transactional(readOnly = true)
    public MovementWindow<OperationsArrival> arrivals(BigInteger daysAhead) {
        CalendarWindow window = calendarWindow(daysAhead, null);
        List<ArrivalRow> rows = stays.findArrivalRows(window.schedule().cutoff(), window.endExclusive()).stream()
                .filter(row -> statusAt(row, window) == StayStatus.RESERVED).toList();
        boolean includeReviews = canManageIntake();
        Map<UUID, List<PendingReview>> pendingReviews = includeReviews ? pendingReviews(rows) : Map.of();

        List<OperationsArrival> arrivals = groupByStay(rows).values().stream().map(stayRows -> {
            ArrivalRow stay = stayRows.getFirst();
            List<ArrivalCat> cats = stayRows.stream()
                    .filter(row -> row.getCatId() != null)
                    .map(row -> toArrivalCat(row, includeReviews ? reviewsFor(row, pendingReviews) : null))
                    .toList();
            return new OperationsArrival(stay.getStayId(), stay.getStartAt(), stay.getEndAt(),
                    ownerOf(stay), cats, stay.getTransferRequired(), StayStatus.RESERVED, false, false);
        }).toList();
        return new MovementWindow<>(arrivals, refreshAfterMs(window, arrivals.stream().map(OperationsArrival::startAt)));
    }

    @Transactional(readOnly = true)
    public MovementWindow<OperationsDeparture> departures(BigInteger daysAhead) {
        CalendarWindow window = calendarWindow(daysAhead, null);
        List<MovementRow> rows = stays.findDepartureRows(window.schedule().cutoff(), window.endExclusive()).stream()
                .filter(row -> statusAt(row, window) != StayStatus.CHECKED_OUT).toList();

        List<OperationsDeparture> departures = groupByStay(rows).values().stream().map(stayRows -> {
            MovementRow stay = stayRows.getFirst();
            List<DepartureCat> cats = stayRows.stream()
                    .filter(row -> row.getCatId() != null)
                    .map(row -> new DepartureCat(row.getCatId(), row.getCatName()))
                    .toList();
            return new OperationsDeparture(stay.getStayId(), stay.getStartAt(), stay.getEndAt(),
                    ownerOf(stay), cats, stay.getTransferRequired(), statusAt(stay, window), false, false);
        }).toList();
        var boundaries = departures.stream().flatMap(stay -> Stream.of(stay.startAt(), stay.endAt()));
        return new MovementWindow<>(departures, refreshAfterMs(window, boundaries));
    }

    private CalendarWindow calendarWindow(BigInteger daysAhead, LocalDate selectedDay) {
        if (daysAhead.signum() < 0) {
            throw new BadRequestException("daysAhead must be a non-negative integer");
        }
        StaySchedule schedule = StaySchedule.at(clock);
        LocalDate today = schedule.now().atZone(clock.getZone()).toLocalDate();
        LocalDate lastDay = selectedDay;
        if (selectedDay == null) {
            long daysToLastStoredDate = ChronoUnit.DAYS.between(today, LAST_STORED_DATE);
            lastDay = daysAhead.compareTo(BigInteger.valueOf(daysToLastStoredDate)) < 0
                    ? today.plusDays(daysAhead.longValueExact()) : LAST_STORED_DATE;
        }
        LocalDateTime endExclusive = lastDay.isBefore(LAST_STORED_DATE) ? lastDay.plusDays(1).atStartOfDay() : null;
        Instant nextBusinessMidnight = today.plusDays(1).atStartOfDay(clock.getZone()).toInstant();
        return new CalendarWindow(schedule, endExclusive, nextBusinessMidnight);
    }

    private long refreshAfterMs(CalendarWindow window, Stream<LocalDateTime> boundaries) {
        Instant refresh = boundaries.filter(boundary -> !window.schedule().hasReached(boundary))
                .map(boundary -> StaySchedule.firstReachedAt(boundary, clock.getZone()))
                .reduce(window.nextBusinessMidnight(), (first, second) -> first.isBefore(second) ? first : second);
        return Math.max(1, Duration.between(clock.instant(), refresh).plusNanos(999_999).toMillis());
    }

    public record MovementWindow<T>(List<T> movements, long refreshAfterMs) {}

    private record CalendarWindow(StaySchedule schedule, LocalDateTime endExclusive, Instant nextBusinessMidnight) {}

    private static StayStatus statusAt(StayCatRow stay, CalendarWindow window) {
        return window.schedule().status(stay.getStartAt(), stay.getEndAt(), false,
                stay.getMovementStatus() == StayStatus.CHECKED_OUT);
    }

    private static OperationsStayOwner ownerOf(StayCatRow row) {
        return new OperationsStayOwner(row.getOwnerId(), row.getOwnerName());
    }

    private static <T extends StayCatRow> Map<UUID, List<T>> groupByStay(List<T> rows) {
        return rows.stream().collect(groupingBy(StayCatRow::getStayId, LinkedHashMap::new, toList()));
    }

    private boolean canManageIntake() {
        return currentUser.getCurrentUserAccount().getRole() == UserRole.ADMIN;
    }

    private Map<UUID, List<PendingReview>> pendingReviews(List<? extends PreparationRow> rows) {
        Set<UUID> catIds = rows.stream().filter(row -> Objects.equals(row.getOwnerId(), row.getCatOwnerId()))
                .map(PreparationRow::getCatId).collect(toSet());
        if (catIds.isEmpty()) {
            return Map.of();
        }
        return intakeReviews.findPendingForCats(catIds).stream()
                .collect(groupingBy(PendingCatReview::getCatId,
                        mapping(review -> new PendingReview(review.getId(), review.getSubmittedAt()), toList())));
    }

    private static List<PendingReview> reviewsFor(PreparationRow row, Map<UUID, List<PendingReview>> reviewsByCat) {
        return Objects.equals(row.getOwnerId(), row.getCatOwnerId())
                ? reviewsByCat.getOrDefault(row.getCatId(), List.of()) : List.of();
    }

    private static List<VaccineWarning> vaccineWarnings(PreparationRow row) {
        return StayVaccineCoverage.findConflicts(
                        row.getLastRabiesDate(), row.getLastTripleFelineDate(),
                        row.getStartAt().toLocalDate(), row.getEndAt().toLocalDate()).stream()
                .map(conflict -> new VaccineWarning(conflict.vaccineType(), conflict.reason(), conflict.expiresOn()))
                .toList();
    }

    private ArrivalCat toArrivalCat(ArrivalRow row, List<PendingReview> pendingReviews) {
        String foodBrand = StringUtils.hasText(row.getFoodBrand()) ? row.getFoodBrand() : null;
        LitterPreference litterChoice = row.getLitterChoice();
        String litterDetail = row.getLitterDetail();
        if (litterChoice == null) {
            String legacyLitterBrand = row.getLegacyLitterBrand();
            litterChoice = LitterPreference.fromLegacyValue(legacyLitterBrand);
            litterDetail = LitterPreference.detailFromLegacyValue(legacyLitterBrand);
        }
        String litterBrand = litterChoice == null ? null : litterChoice.legacyValueWithDetail(litterDetail);
        return new ArrivalCat(row.getCatId(), row.getCatName(), foodBrand, litterBrand, litterChoice,
                vaccineWarnings(row), HouseholdIntakePreparation.missingProfileFields(row.getProfile(), row.getHasPhoto()), pendingReviews);
    }
}
