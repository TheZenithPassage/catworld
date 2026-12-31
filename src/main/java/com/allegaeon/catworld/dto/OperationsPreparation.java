package com.allegaeon.catworld.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

public record OperationsPreparation(UUID id, LocalDateTime startAt, LocalDateTime endAt,
                                    OperationsStayOwner owner, List<PreparationCat> cats, boolean canInvite) {
    public record PreparationCat(UUID id, String name, List<VaccineWarning> vaccineWarnings,
                                 @JsonInclude(JsonInclude.Include.NON_NULL) List<PendingReview> pendingReviews) {
        public boolean needsPreparation() {
            return !vaccineWarnings.isEmpty() || (pendingReviews != null && !pendingReviews.isEmpty());
        }
    }

    public record VaccineWarning(VaccineType vaccineType, VaccineConflictReason reason, LocalDate expiresOn) {}

    public record PendingReview(UUID id, Instant submittedAt) {}
}
