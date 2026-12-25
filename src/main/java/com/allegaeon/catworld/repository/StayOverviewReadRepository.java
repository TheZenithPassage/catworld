package com.allegaeon.catworld.repository;

import com.allegaeon.catworld.dto.StayDateFilter;
import com.allegaeon.catworld.model.Stay;
import com.allegaeon.catworld.model.StayCat;
import com.allegaeon.catworld.model.StaySchedule;
import com.allegaeon.catworld.model.StayStatus;
import jakarta.persistence.EntityManager;
import jakarta.persistence.criteria.*;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.stereotype.Repository;

import java.time.Clock;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;

@Repository
@RequiredArgsConstructor
public class StayOverviewReadRepository {
    private final EntityManager entityManager;
    private final Clock clock;

    public Page<Stay> find(int page, int size, Set<StayStatus> statuses,
            UUID ownerId, UUID catId) {
        return find(page, size, statuses, ownerId, catId,
                new StayDateFilter(null, null, null));
    }

    public Page<Stay> find(int page, int size, Set<StayStatus> statuses,
            UUID ownerId, UUID catId, StayDateFilter dates) {
        return find(page, size, statuses, ownerId, catId, dates, StaySchedule.at(clock));
    }

    public Page<Stay> find(int page, int size, Set<StayStatus> statuses,
            UUID ownerId, UUID catId, StayDateFilter dates, StaySchedule schedule) {
        CriteriaBuilder cb = entityManager.getCriteriaBuilder();
        CriteriaQuery<Stay> query = cb.createQuery(Stay.class);
        Root<Stay> stay = query.from(Stay.class);
        stay.fetch("owner", JoinType.INNER);
        List<Predicate> predicates = predicates(cb, query, stay, statuses, ownerId, catId, dates, schedule);
        query.select(stay).where(predicates.toArray(Predicate[]::new))
                .orderBy(cb.asc(stay.get("startAt")), cb.asc(stay.get("id")));

        List<Stay> items = entityManager.createQuery(query).setFirstResult(page * size)
                .setMaxResults(size).getResultList();

        CriteriaQuery<Long> countQuery = cb.createQuery(Long.class);
        Root<Stay> countStay = countQuery.from(Stay.class);
        List<Predicate> countPredicates = predicates(cb, countQuery, countStay, statuses,
                ownerId, catId, dates, schedule);
        countQuery.select(cb.count(countStay)).where(countPredicates.toArray(Predicate[]::new));
        return new PageImpl<>(items, org.springframework.data.domain.PageRequest.of(page, size),
                entityManager.createQuery(countQuery).getSingleResult());
    }

    public List<Stay> findCollection(StayDateFilter dates) {
        CriteriaBuilder cb = entityManager.getCriteriaBuilder();
        CriteriaQuery<Stay> query = cb.createQuery(Stay.class);
        Root<Stay> stay = query.from(Stay.class);
        query.select(stay).where(StayDatePredicates.matching(cb, stay, dates).toArray(Predicate[]::new))
                .orderBy(cb.asc(stay.get("startAt")), cb.asc(stay.get("id")));
        return entityManager.createQuery(query).getResultList();
    }

    public Stream<LocalDateTime> nextOverviewBoundaries(Set<StayStatus> statuses, UUID ownerId,
            UUID catId, StayDateFilter dates, StaySchedule schedule) {
        boolean all = statuses == null || statuses.isEmpty();
        boolean active = all || statuses.contains(StayStatus.CHECKED_IN);
        LocalDateTime arrival = active || statuses.contains(StayStatus.RESERVED)
                ? nextBoundary("startAt", Set.of(StayStatus.RESERVED), ownerId, catId, dates, schedule)
                : null;
        // A departure can enter the filter even while the stay is still reserved.
        Set<StayStatus> beforeDeparture = all || statuses.contains(StayStatus.CHECKED_OUT)
                ? Set.of(StayStatus.RESERVED, StayStatus.CHECKED_IN)
                : Set.of(StayStatus.CHECKED_IN);
        LocalDateTime departure = active || statuses.contains(StayStatus.CHECKED_OUT)
                ? nextBoundary("endAt", beforeDeparture, ownerId, catId, dates, schedule)
                : null;
        return Stream.of(arrival, departure).filter(Objects::nonNull);
    }

    private LocalDateTime nextBoundary(String attribute, Set<StayStatus> currentStatuses,
            UUID ownerId, UUID catId, StayDateFilter dates, StaySchedule schedule) {
        CriteriaBuilder cb = entityManager.getCriteriaBuilder();
        CriteriaQuery<LocalDateTime> query = cb.createQuery(LocalDateTime.class);
        Root<Stay> stay = query.from(Stay.class);
        Path<LocalDateTime> boundary = stay.get(attribute);
        query.select(boundary).where(
                predicates(cb, query, stay, currentStatuses, ownerId, catId, dates, schedule)
                        .toArray(Predicate[]::new))
                .orderBy(cb.asc(boundary));
        return entityManager.createQuery(query).setMaxResults(1).getSingleResultOrNull();
    }

    private List<Predicate> predicates(CriteriaBuilder cb, CriteriaQuery<?> query, Root<Stay> stay,
            Set<StayStatus> statuses, UUID ownerId, UUID catId,
            StayDateFilter dates, StaySchedule schedule) {
        List<Predicate> result = new ArrayList<>(StayDatePredicates.matching(cb, stay, dates, clock.getZone()));
        if (ownerId != null) result.add(cb.equal(stay.get("owner").get("id"), ownerId));
        if (catId != null) {
            Subquery<Integer> cats = query.subquery(Integer.class);
            Root<StayCat> sc = cats.from(StayCat.class);
            cats.select(cb.literal(1)).where(cb.equal(sc.get("stay").get("id"), stay.get("id")),
                    cb.equal(sc.get("cat").get("id"), catId));
            result.add(cb.exists(cats));
        }
        if (statuses != null && !statuses.isEmpty()) {
            result.add(statusPredicate(cb, stay, statuses, schedule));
        }

        return result;
    }

    private Predicate statusPredicate(CriteriaBuilder cb, Root<Stay> stay,
                                      Set<StayStatus> statuses, StaySchedule schedule) {
        Predicate cancelled = cb.isNotNull(stay.get("cancelledAt"));
        Predicate closed = cb.or(cb.equal(stay.get("movementStatus"), StayStatus.CHECKED_OUT),
                reached(cb, stay.get("endAt"), schedule));
        Predicate started = reached(cb, stay.get("startAt"), schedule);
        Predicate[] visible = statuses.stream().map(status -> switch (status) {
            case CANCELLED -> cancelled;
            case CHECKED_OUT -> cb.and(cb.not(cancelled), closed);
            case CHECKED_IN -> cb.and(cb.not(cancelled), cb.not(closed), started);
            case RESERVED -> cb.and(cb.not(cancelled), cb.not(closed), cb.not(started));
        }).toArray(Predicate[]::new);
        return cb.or(visible);
    }

    private Predicate reached(CriteriaBuilder cb, Path<LocalDateTime> boundary, StaySchedule schedule) {
        return schedule.includesCutoff() ? cb.lessThanOrEqualTo(boundary, schedule.cutoff())
                : cb.lessThan(boundary, schedule.cutoff());
    }
}
