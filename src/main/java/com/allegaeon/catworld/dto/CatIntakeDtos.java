package com.allegaeon.catworld.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.allegaeon.catworld.model.CatPhotoFrame;
import jakarta.validation.constraints.NotNull;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

public final class CatIntakeDtos {
    private CatIntakeDtos() {}

    public record InviteRequest(@NotNull UUID ownerId, boolean allowNewCats, UUID stayId, List<CatRequest> requests) {}
    public record CatRequest(UUID catId, List<String> fields) {}
    public record IssuedInvite(UUID id, String url, Instant expiresAt) {}
    public record ActiveInvite(UUID id, UUID ownerId, List<UUID> catIds, boolean allowNewCats, Instant expiresAt,
                               List<CatRequest> requests) {}
    public record EligibleCats(List<EligibleCat> cats) {}
    public record EligibleCat(UUID catId, String catName, List<String> requestedFields, List<String> updateFields,
                              UUID pendingReviewId, List<String> outstandingFields) {}

    public record ScopedCat(UUID catId, Map<String, String> fields, List<String> requestedFields,
                            List<String> optionalFields, UUID draftId,
                            long revision, Map<String, String> proposedFields, List<ReviewPhoto> photos,
                            Map<String, UUID> optionIds, CatStatus status, List<String> outstandingFields) {}
    public enum CatStatus { NO_REQUESTS, REQUESTED, SUBMITTED, CLOSED }
    public record RecipientForm(boolean allowNewCats, List<ScopedCat> cats, Instant expiresAt,
                                List<CatProfileOptionDto> brands, Map<String, List<CatProfileOptionDto>> catalogOptions,
                                List<FoodVarietyOption> foodVarieties, VaccineDateRange vaccineDateRange,
                                long dateLimitsRefreshAfterMs) {}
    public record VaccineDateRange(LocalDate min, LocalDate max) {}
    public record SubmittedCat(UUID catId, UUID draftId, Long revision, Map<String, String> fields,
                               List<UUID> retainedPhotoIds, List<String> photoKeys, Map<String, UUID> optionIds,
                               String portraitKey, CatPhotoFrame portraitFrame, Boolean removePortrait) {
        public SubmittedCat(UUID catId, UUID draftId, Long revision, Map<String, String> fields,
                            List<UUID> retainedPhotoIds, List<String> photoKeys, Map<String, UUID> optionIds) {
            this(catId, draftId, revision, fields, retainedPhotoIds, photoKeys, optionIds, null, null, false);
        }

        public boolean removesPortrait() {
            return Boolean.TRUE.equals(removePortrait);
        }
    }
    public record Submission(List<SubmittedCat> cats) {}
    // Positions refer to this submission's cats and photoKeys. A missing evidence index identifies the portrait.
    public record SubmittedPhotoPart(int catIndex,
                                     @JsonInclude(JsonInclude.Include.NON_NULL) Integer evidenceIndex) {}
    public record SubmittedPhotoError(String code, SubmittedPhotoPart photo) {}

    public record ReviewRow(UUID id, UUID ownerId, String ownerName, UUID catId, String catName, Instant submittedAt) {}
    public record ReviewPhoto(UUID id, @JsonInclude(JsonInclude.Include.NON_NULL) CatPhotoFrame frame) {
        public ReviewPhoto(UUID id) {
            this(id, null);
        }
    }
    public record ReviewDetail(UUID id, UUID ownerId, String ownerName, UUID catId, String catName, Instant submittedAt,
                               Map<String, String> current, Map<String, String> proposed, List<String> conflictFields,
                               List<String> unansweredRequestedFields, List<ReviewPhoto> photos,
                               Instant catUpdatedAt, long revision, String proposedFoodDetailBrand,
                               List<String> retiredCatalogFields, UUID currentFoodBrandId) {}
    public record Approval(Map<String, String> fields, List<UUID> photoIds, Instant expectedCatUpdatedAt,
                           Long expectedReviewRevision, UUID foodVarietyId, Map<String, UUID> catalogOptionIds,
                           Map<String, String> confirmedCatalogText, UUID foodVarietyBrandId,
                           Set<String> unavailableCatalogFields) {
        public Approval(Map<String, String> fields, List<UUID> photoIds, Instant expectedCatUpdatedAt,
                        Long expectedReviewRevision, UUID foodVarietyId, Map<String, UUID> catalogOptionIds,
                        Map<String, String> confirmedCatalogText) {
            this(fields, photoIds, expectedCatUpdatedAt, expectedReviewRevision, foodVarietyId, catalogOptionIds,
                    confirmedCatalogText, null, null);
        }
    }
    public record Dismissal(Instant expectedCatUpdatedAt, @NotNull Long expectedReviewRevision) {}
}
