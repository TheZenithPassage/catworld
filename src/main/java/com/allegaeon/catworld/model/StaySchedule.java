package com.allegaeon.catworld.model;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;

/**
 * Which local schedule boundaries the business clock has reached at one instant.
 */
public record StaySchedule(Instant now, LocalDateTime cutoff, boolean includesCutoff) {

    public static StaySchedule at(Clock clock) {
        Instant now = clock.instant();
        var local = now.atZone(clock.getZone());
        var time = local.toLocalDateTime();
        var transition = local.getZone().getRules().getTransition(time);
        if (transition != null && transition.isOverlap() && local.getOffset().equals(transition.getOffsetAfter())) {
            // The first occurrence reached every boundary in the repeated hour.
            // The boundary immediately after it has yet to occur.
            return new StaySchedule(now, transition.getDateTimeBefore(), false);
        }
        return new StaySchedule(now, time, true);
    }

    public boolean hasReached(LocalDateTime boundary) {
        return boundary.isBefore(cutoff) || (includesCutoff && boundary.equals(cutoff));
    }

    public static Instant firstReachedAt(LocalDateTime boundary, ZoneId zone) {
        var rules = zone.getRules();
        var offsets = rules.getValidOffsets(boundary);
        return offsets.isEmpty() ? rules.getTransition(boundary).getInstant()
                : boundary.toInstant(offsets.getFirst());
    }

    public StayStatus status(LocalDateTime startAt, LocalDateTime endAt, boolean cancelled, boolean historicallyClosed) {
        if (cancelled) return StayStatus.CANCELLED;
        if (historicallyClosed || hasReached(endAt)) return StayStatus.CHECKED_OUT;
        return hasReached(startAt) ? StayStatus.CHECKED_IN : StayStatus.RESERVED;
    }
}
