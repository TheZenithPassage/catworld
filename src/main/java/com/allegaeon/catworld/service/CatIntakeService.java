package com.allegaeon.catworld.service;

import com.allegaeon.catworld.dto.CatIntakeDtos.*;
import com.allegaeon.catworld.exception.BadRequestException;
import com.allegaeon.catworld.exception.CatIntakePhotoException;
import com.allegaeon.catworld.exception.CatIntakeVaccineDateException;
import com.allegaeon.catworld.exception.CatPhotoErrorCode;
import com.allegaeon.catworld.exception.CatPhotoException;
import com.allegaeon.catworld.exception.ConflictException;
import com.allegaeon.catworld.exception.ResourceNotFoundException;
import com.allegaeon.catworld.model.Cat;
import com.allegaeon.catworld.model.CatInformationalPhoto;
import com.allegaeon.catworld.model.CatIntakeInvitation;
import com.allegaeon.catworld.model.CatIntakePhoto;
import com.allegaeon.catworld.model.CatPhotoFrame;
import com.allegaeon.catworld.repository.CatPhotoRepository;
import com.allegaeon.catworld.model.CatIntakeReview;
import com.allegaeon.catworld.model.LitterPreference;
import com.allegaeon.catworld.repository.CatInformationalPhotoRepository;
import com.allegaeon.catworld.repository.CatIntakeInvitationRepository;
import com.allegaeon.catworld.repository.CatIntakePhotoRepository;
import com.allegaeon.catworld.repository.CatIntakeReviewRepository;
import com.allegaeon.catworld.repository.CatRepository;
import com.allegaeon.catworld.repository.OwnerRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.util.UriComponentsBuilder;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collection;
import java.util.Collections;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import static com.allegaeon.catworld.service.CatIntakeCatalog.FOOD_BRAND;
import static com.allegaeon.catworld.service.CatIntakeCatalog.FOOD_DETAIL;
import static com.allegaeon.catworld.service.CatIntakeFields.LITTER_DETAIL;
import static com.allegaeon.catworld.service.CatIntakeFields.LITTER_VALUE;
import static com.allegaeon.catworld.service.CatIntakeRequestScope.*;

@Service
@RequiredArgsConstructor
public class CatIntakeService {
    private static final Duration INVITATION_LIFETIME = Duration.ofDays(7);
    private static final int MAX_CATS = 20;
    private static final int MAX_PHOTOS_PER_CAT = 5;
    private static final long MAX_PHOTO_BYTES = 8L * 1024 * 1024;
    private static final long MAX_TOTAL_PHOTO_BYTES = 32L * 1024 * 1024;
    private static final Pattern TOKEN_PATTERN = Pattern.compile("[A-Za-z0-9_-]{43}");
    private static final Pattern PHOTO_KEY_PATTERN = Pattern.compile("[A-Za-z0-9_-]{1,48}");

    private final CatIntakeInvitationRepository invitations;
    private final CatIntakeReviewRepository reviews;
    private final CatIntakePhotoRepository intakePhotos;
    private final CatPhotoRepository catPhotos;
    private final CatInformationalPhotoRepository gallery;
    private final OwnerRepository owners;
    private final CatRepository cats;
    private final CatMutationTransactionService catMutations;
    private final CatIntakeFields fields;
    private final HouseholdIntakePreparation preparation;
    private final CatProfileOptionService profileOptions;
    private final FoodBrandService foodBrands;
    private final LibVipsCatPhotoNormalizer normalizer;
    private final Optional<DemoActivityService> demoActivity;
    private final PlatformTransactionManager transactions;
    private final ObjectMapper json;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();

    @Value("${CATWORLD_INTAKE_URL:https://fichas.catworld.com.ar/}")
    private String intakeUrl;

    public String recipientOrigin() {
        URI url = URI.create(intakeUrl);
        String scheme = url.getScheme() == null ? "" : url.getScheme().toLowerCase(Locale.ROOT);
        if ((!scheme.equals("https") && !scheme.equals("http")) || url.getHost() == null || url.getUserInfo() != null) {
            throw new IllegalArgumentException("CATWORLD_INTAKE_URL must use an absolute HTTP or HTTPS URL");
        }
        int port = url.getPort();
        boolean defaultPort = port == -1 || (scheme.equals("https") ? port == 443 : port == 80);
        return scheme + "://" + url.getHost().toLowerCase(Locale.ROOT) + (defaultPort ? "" : ":" + port);
    }

    @Transactional
    public IssuedInvite issue(InviteRequest request) {
        var owner = owners.findByIdForUpdate(request.ownerId())
                .orElseThrow(() -> new ResourceNotFoundException("Owner", request.ownerId()));
        var candidates = candidates(owner.getId(), request.stayId());
        var requested = select(request.requests(), candidates, request.allowNewCats());
        Map<UUID, Map<String, String>> scope = new LinkedHashMap<>();
        requested.forEach((catId, requestedFields) -> scope.put(catId,
                retain(CatIntakeFields.snapshot(candidates.get(catId).cat()), visibleFields(requestedFields))));

        Instant now = clock.instant();
        invitations.findOutstandingByOwnerForUpdate(owner.getId()).forEach(invitation -> revoke(invitation, now));
        byte[] secret = new byte[32];
        random.nextBytes(secret);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(secret);
        var invitation = invitations.save(new CatIntakeInvitation(owner, digest(token),
                request.allowNewCats(), json.writeValueAsString(scope), json.writeValueAsString(requested),
                now.plus(INVITATION_LIFETIME), true));
        String url = UriComponentsBuilder.fromUriString(intakeUrl).replaceQuery(null)
                .fragment("token=" + token).build().toUriString();
        return new IssuedInvite(invitation.getId(), url, invitation.getExpiresAt());
    }

    @Transactional(readOnly = true)
    public Optional<ActiveInvite> active(UUID ownerId) {
        return activeInvitation(ownerId).map(invitation -> {
            var scope = scopeOf(invitation.getScopeSnapshot());
            var eligible = eligibleCats(ownerId, scope.keySet(), false);
            var requested = requestedForOpenScope(invitation.getRequestedFieldsSnapshot(), ownerId, eligible);
            return new ActiveInvite(invitation.getId(), ownerId, eligible.stream().map(Cat::getId).toList(),
                    invitation.isAllowNewCats(), invitation.getExpiresAt(), eligible.stream()
                    .map(cat -> new CatRequest(cat.getId(), publicRequests(requested.getOrDefault(cat.getId(), List.of()))))
                    .toList());
        });
    }

    @Transactional(readOnly = true)
    public EligibleCats eligible(UUID ownerId, UUID stayId) {
        if (!owners.existsById(ownerId)) throw new ResourceNotFoundException("Owner", ownerId);
        var candidates = candidates(ownerId, stayId);
        if (candidates.isEmpty()) return new EligibleCats(List.of());
        Map<UUID, UUID> pending = new LinkedHashMap<>();
        reviews.findPendingForCats(candidates.keySet()).forEach(row -> pending.put(row.getCatId(), row.getId()));
        var active = activeInvitation(ownerId).orElse(null);
        var byCat = active == null ? Map.<UUID, CatIntakeReview>of()
                : existingReviews(reviews.findByInvitation_IdOrderBySubmittedAtAscIdAsc(active.getId()));
        var activeRequests = active == null ? Map.<UUID, List<String>>of()
                : requestedForOpenScope(active.getRequestedFieldsSnapshot(), ownerId,
                        eligibleCats(ownerId, scopeOf(active.getScopeSnapshot()).keySet(), false));
        return new EligibleCats(candidates.values().stream().map(candidate -> {
            var cat = candidate.cat();
            var review = byCat.get(cat.getId());
            var requested = publicRequests(activeRequests.getOrDefault(cat.getId(), List.of()));
            var outstanding = review == null ? requested : review.isPending()
                    ? unanswered(requested, fieldsOf(review.getProposedFields()), reviewPhotos(review.getId())) : List.<String>of();
            return new EligibleCat(cat.getId(), cat.getName(), candidate.missing(), candidate.populated(),
                    pending.get(cat.getId()), outstanding);
        }).toList());
    }

    private Map<UUID, Candidate> candidates(UUID ownerId, UUID stayId) {
        var living = preparation.livingCats(ownerId);
        var prepared = preparation.prepare(ownerId, living, stayId);
        Map<UUID, Candidate> result = new LinkedHashMap<>();
        living.forEach(cat -> result.put(cat.getId(), candidate(cat, prepared.get(cat.getId()))));
        return result;
    }

    private Optional<CatIntakeInvitation> activeInvitation(UUID ownerId) {
        return invitations.findByOwner_IdAndRevokedAtIsNullAndSubmittedAtIsNullAndExpiresAtAfter(ownerId, clock.instant());
    }

    @Transactional
    public void revoke(UUID id) {
        var invitation = invitations.findByIdForUpdate(id)
                .orElseThrow(() -> new ResourceNotFoundException("Cat intake invitation", id));
        if (invitation.getSubmittedAt() == null && invitation.getRevokedAt() == null) {
            revoke(invitation, clock.instant());
        }
    }

    public boolean hasOpenLink(String authorization) {
        String hash = digestFromAuthorization(authorization);
        return hash != null && invitations.existsByTokenHashAndRevokedAtIsNullAndSubmittedAtIsNullAndExpiresAtAfter(
                hash, clock.instant());
    }

    @Transactional(readOnly = true)
    public RecipientForm form(String authorization) {
        var invite = openScope(requireDigest(authorization));
        var scope = scopeOf(invite.getScopeSnapshot());
        var eligible = eligibleCats(invite.getOwnerId(), scope.keySet(), false);
        requireAccessible(invite.getAllowNewCats(), eligible);
        var requested = requestedForOpenScope(invite.getRequestedFieldsSnapshot(), invite.getOwnerId(), eligible);
        var submitted = reviews.findByInvitation_IdOrderBySubmittedAtAscIdAsc(invite.getId());
        var byCat = existingReviews(submitted);
        var catalog = catalog();
        var result = new ArrayList<ScopedCat>();
        var eligibleById = eligible.stream().collect(Collectors.toMap(Cat::getId, Function.identity()));
        scope.forEach((catId, original) -> {
            var draft = byCat.get(catId);
            var cat = eligibleById.get(catId);
            if (cat == null) return;
            if (draft != null && !draft.isPending()) {
                result.add(new ScopedCat(catId, retain(original, Set.of("name")), List.of(), List.of(), null, 0,
                        Map.of(), List.of(), Map.of(), CatStatus.CLOSED, List.of()));
                return;
            }
            var catRequests = publicRequests(requested.getOrDefault(catId, List.of()));
            if (!invite.getExplicitRequests() || !catRequests.isEmpty() || draft != null) {
                var optional = invite.getExplicitRequests() ? List.<String>of()
                        : REQUEST_FIELDS.stream().filter(field -> !catRequests.contains(field)).toList();
                result.add(scopedCat(catId, original, catRequests, optional, draft, catalog,
                        fields.originalSelections(original, cat)));
            }
        });
        if (invite.getAllowNewCats()) {
            submitted.stream().filter(review -> review.getCatId() == null && review.isPending())
                    .map(draft -> scopedCat(null, Map.of(), REQUEST_FIELDS, List.of(), draft, catalog, Map.of()))
                    .forEach(result::add);
        }
        if (invite.getExplicitRequests() && !invite.getAllowNewCats()
                && result.stream().noneMatch(cat -> cat.status() != CatStatus.CLOSED)) throw unavailable();
        var publicCatalog = retain(catalog.options(), RECIPIENT_FIELDS);
        Instant now = clock.instant();
        var zone = clock.getZone();
        LocalDate today = LocalDate.ofInstant(now, zone);
        Instant nextDay = today.plusDays(1).atStartOfDay(zone).toInstant();
        return new RecipientForm(invite.getAllowNewCats(), result, invite.getExpiresAt(),
                publicCatalog.get(FOOD_BRAND), publicCatalog, catalog.varieties(), vaccineDateRange(today),
                Duration.between(now, nextDay).toMillis());
    }

    @Transactional(readOnly = true)
    public byte[] recipientPhoto(String authorization, UUID photoId) {
        var invite = openScope(requireDigest(authorization));
        var review = intakePhotos.findPendingReview(invite.getId(), photoId).orElseThrow(CatIntakeService::unavailable);
        UUID catId = review.getCatId();
        boolean eligible = catId == null ? invite.getAllowNewCats()
                : scopeOf(invite.getScopeSnapshot()).containsKey(catId)
                  && cats.findById(catId).filter(cat -> isEligible(cat, invite.getOwnerId())).isPresent();
        if (!eligible) {
            throw unavailable();
        }
        if (catId != null && invite.getExplicitRequests()) {
            var requested = requestedFromSnapshot(invite.getRequestedFieldsSnapshot()).getOrDefault(catId, List.of());
            boolean portrait = intakePhotos.findPortrait(review.getId()).filter(photo -> photo.getId().equals(photoId)).isPresent();
            if (!requested.contains(portrait ? PORTRAIT : EVIDENCE)) throw unavailable();
        }
        return intakePhotos.findContent(review.getId(), photoId).orElseThrow(CatIntakeService::unavailable);
    }

    public byte[] recipientPhotoPreview(String authorization, MultipartFile photo) {
        var invite = openScope(requireDigest(authorization));
        var scope = scopeOf(invite.getScopeSnapshot());
        var eligible = eligibleCats(invite.getOwnerId(), scope.keySet(), false);
        requireAccessible(invite.getAllowNewCats(), eligible);
        if (invite.getExplicitRequests() && !invite.getAllowNewCats()) {
            var requested = requestedFromSnapshot(invite.getRequestedFieldsSnapshot());
            var byCat = existingReviews(reviews.findByInvitation_IdOrderBySubmittedAtAscIdAsc(invite.getId()));
            boolean canStagePhoto = eligible.stream().map(Cat::getId)
                    .filter(id -> !byCat.containsKey(id) || byCat.get(id).isPending())
                    .map(id -> requested.getOrDefault(id, List.of()))
                    .anyMatch(keys -> keys.contains(PORTRAIT) || keys.contains(EVIDENCE));
            if (!canStagePhoto) throw unavailable();
        }
        validatePhotoSize(photo);
        demoActivity.ifPresent(activity -> activity.reservePhotoUpload(photo, List.of()));
        return normalizer.normalize(photo).bytes();
    }

    public void submit(String authorization, Submission submission, Map<String, List<MultipartFile>> parts) {
        String hash = requireDigest(authorization);
        openScope(hash);
        var normalized = normalizePhotos(parts, submissionPhotoParts(submission));

        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            var locked = invitations.findByTokenHashForUpdate(hash).orElseThrow(CatIntakeService::unavailable);
            Instant now = clock.instant();
            if (!locked.isOpenAt(now)) throw unavailable();
            var scope = scopeOf(locked.getScopeSnapshot());
            UUID ownerId = locked.getOwner().getId();
            var eligible = eligibleCats(ownerId, scope.keySet(), true);
            requireAccessible(locked.isAllowNewCats(), eligible);
            var requests = requestedForOpenScope(locked.getRequestedFieldsSnapshot(), ownerId, eligible);
            var submitted = reviews.findByInvitation_IdOrderBySubmittedAtAscIdAsc(locked.getId());
            var byCat = existingReviews(submitted);
            var byDraft = submitted.stream().filter(review -> review.getDraftId() != null)
                    .collect(Collectors.toMap(CatIntakeReview::getDraftId, review -> review));
            var eligibleById = eligible.stream().collect(Collectors.toMap(Cat::getId, cat -> cat));
            var vaccineDates = vaccineDateRange(LocalDate.ofInstant(now, clock.getZone()));
            var catalog = catalog();
            var drafts = prepareDrafts(submission, locked, scope, requests, eligibleById, byCat, byDraft, catalog, vaccineDates);
            // A deletion may have committed since the catalog snapshot was read.
            profileOptions.lockSubmittedReferences(catalog.submittedReferences(drafts.stream().map(Draft::proposal).toList()));
            drafts.forEach(draft -> saveDraft(locked, draft, normalized, now));
        });
    }

    @Transactional(readOnly = true)
    public List<ReviewRow> pending() {
        return reviews.findPendingRows().stream().map(row -> new ReviewRow(row.getId(), row.getOwnerId(),
                row.getOwnerName(), row.getCatId(), row.getCatName(), row.getSubmittedAt())).toList();
    }

    @Transactional(readOnly = true)
    public ReviewDetail review(UUID id) {
        var review = requirePendingReview(reviews.findById(id), id);
        var owner = review.getInvitation().getOwner();
        requireReviewScope(review);
        var cat = review.getCatId() == null ? null : requireReviewCat(cats.findById(review.getCatId()), owner.getId());
        var current = cat == null ? null : CatIntakeFields.snapshot(cat);
        var original = fieldsOf(review.getOriginalFields());
        var proposed = fieldsOf(review.getProposedFields());
        List<String> conflicts = current == null ? List.of() : proposed.keySet().stream()
                .filter(key -> fields.isConflict(key, original, current)).toList();
        var proposal = proposalOf(review);
        var catalog = catalog();
        String varietyBrand = catalog.reviewVarietyBrand(proposal, cat == null ? null : cat.getFoodBrandId());
        return new ReviewDetail(id, owner.getId(), owner.getFullName(), review.getCatId(), review.getCatName(),
                review.getSubmittedAt(), cat == null ? null : CatIntakeFields.displayedSnapshot(cat), proposed, conflicts,
                unansweredRequestedFields(review, proposed),
                reviewPhotos(id),
                cat == null ? null : cat.getUpdatedAt(), review.getRevision(), varietyBrand,
                catalog.retiredFields(proposal), cat == null ? null : cat.getFoodBrandId());
    }

    @Transactional(readOnly = true)
    public byte[] reviewPhoto(UUID reviewId, UUID photoId) {
        var review = requirePendingReview(reviews.findById(reviewId), reviewId);
        requireReviewScope(review);
        if (review.getCatId() != null) {
            requireReviewCat(cats.findById(review.getCatId()), review.getInvitation().getOwner().getId());
        }
        return intakePhotos.findContent(reviewId, photoId)
                .orElseThrow(() -> new ResourceNotFoundException("Cat intake photo", photoId));
    }

    @Transactional
    public void approve(UUID id, Approval approval) {
        // Registering a new cat also writes an owner foreign key. Use issuance's owner-then-invitation lock order.
        owners.findByNewCatReviewForUpdate(id);
        var invitation = lockReviewInvitation(id);
        var review = lockPendingReview(id, approval.expectedReviewRevision());
        UUID ownerId = invitation.getOwner().getId();
        var cat = lockCurrentCat(review, ownerId, approval.expectedCatUpdatedAt());

        var accepted = fields.nonBlank(approval.fields());
        var proposal = proposalOf(review);
        var catalog = catalog();
        var retiredFields = new HashSet<>(catalog.retiredFields(proposal));
        var replacements = approvalSelections(approval);
        var unavailable = approval.unavailableCatalogFields() == null
                ? Set.<String>of() : approval.unavailableCatalogFields();
        var reviewedOptions = catalog.revalidateApproval(accepted, cat == null ? null : cat.getDisplayedFoodBrand(),
                cat == null ? null : cat.getFoodBrandId(), cat == null ? null : cat.getCoat(),
                proposal, replacements, retiredFields, unavailable, approval.foodVarietyBrandId());
        if (accepted.keySet().stream().anyMatch(key -> !fields.canReview(key, proposal.fields()))) {
            throw new BadRequestException("Select fields proposed in this review");
        }
        List<UUID> photoIds = approval.photoIds() == null ? List.of() : approval.photoIds();
        if (cat != null && accepted.isEmpty() && photoIds.isEmpty()) {
            throw new BadRequestException("Select at least one field or photo to approve");
        }
        validatePhotoCount(Math.max(0, photoIds.size() - 1));
        if (photoIds.stream().anyMatch(Objects::isNull) || new HashSet<>(photoIds).size() != photoIds.size()) {
            throw new BadRequestException("Invalid selection of intake photos");
        }
        List<CatIntakePhoto> acceptedPhotos = photoIds.isEmpty() ? List.of() : intakePhotos.findByReview_IdAndIdIn(id, photoIds);
        if (acceptedPhotos.size() != photoIds.size()) {
            throw new BadRequestException("Select photos belonging to this review");
        }

        var evidence = acceptedPhotos.stream().filter(photo -> photo.getFrame() == null).toList();
        validatePhotoCount(evidence.size());
        var request = fields.request(ownerId, cat, fields.merge(cat, accepted));
        retiredFields.retainAll(accepted.keySet());
        retiredFields.removeAll(replacements.keySet());
        request.setUnlinkedIntakeOptions(retiredFields);
        request.setIntakeReplacedCatalogFields(Set.copyOf(replacements.keySet()));
        request.setUnavailableCatalogFields(unavailable);
        request.setFoodVarietyBrandId(approval.foodVarietyBrandId());
        request.setReviewedIntake(true);
        request.setConfirmedCatalogText(approval.confirmedCatalogText());
        if (accepted.containsKey(FOOD_BRAND)) {
            request.setFoodBrand(accepted.get(FOOD_BRAND));
            request.setFoodBrandId(replacements.remove(FOOD_BRAND));
        }
        if (accepted.containsKey(FOOD_DETAIL)) {
            request.setFoodDetail(accepted.get(FOOD_DETAIL));
            request.setFoodVarietyId(replacements.remove(FOOD_DETAIL));
        }
        if (accepted.containsKey(LITTER_DETAIL)) {
            request.setLitterPreference(LitterPreference.OWN);
            request.setLitterDetail(accepted.get(LITTER_DETAIL));
        } else if (accepted.containsKey(LITTER_VALUE) && LitterPreference.OWN.legacyValue().equals(accepted.get(LITTER_VALUE))) {
            request.setLitterPreference(LitterPreference.OWN);
            request.setLitterDetail(null);
        }
        request.setCatalogOptionIds(replacements);
        if (cat == null) {
            cat = catMutations.createFromIntake(request, reviewedOptions);
        } else {
            if (!accepted.isEmpty()) {
                catMutations.applyProfile(cat, request, reviewedOptions);
            }
            if (!acceptedPhotos.isEmpty()) {
                cat.setUpdatedAt(Instant.now());
            }
        }
        Cat approvedCat = cat;
        Instant now = clock.instant();
        acceptedPhotos.stream().filter(photo -> photo.getFrame() != null).findFirst().ifPresent(photo -> {
            var normalized = new NormalizedCatPhoto(photo.getContent(), photo.getPortraitWidth(),
                    photo.getPortraitHeight(), photo.getPortraitSha256());
            catPhotos.save(CatMutationTransactionService.photoEntity(approvedCat.getId(), normalized, photo.getFrame()));
        });
        gallery.saveAll(evidence.stream()
                .map(photo -> new CatInformationalPhoto(approvedCat, now, photo.getContent())).toList());
        intakePhotos.deleteByReview(id);
        review.approve(approvedCat.getId(), now);
        closeIfComplete(invitation, now);
    }

    private static Map<String, UUID> approvalSelections(Approval approval) {
        var result = new LinkedHashMap<String, UUID>();
        if (approval.catalogOptionIds() != null) result.putAll(approval.catalogOptionIds());
        if (approval.foodVarietyId() != null) {
            var previous = result.putIfAbsent(FOOD_DETAIL, approval.foodVarietyId());
            if (previous != null && !previous.equals(approval.foodVarietyId())) {
                throw new BadRequestException("Select only one food variety");
            }
        }
        return result;
    }

    @Transactional
    public void dismiss(UUID id, Dismissal dismissal) {
        var invitation = lockReviewInvitation(id);
        var review = lockPendingReview(id, dismissal.expectedReviewRevision());
        lockCurrentCat(review, invitation.getOwner().getId(), dismissal.expectedCatUpdatedAt());
        Instant now = clock.instant();
        intakePhotos.deleteByReview(id);
        review.dismiss(now);
        closeIfComplete(invitation, now);
    }

    private CatIntakeInvitation lockReviewInvitation(UUID id) {
        // Submission and review decisions share this lock before reading or changing proposals.
        return invitations.findByReviewIdForUpdate(id)
                .orElseThrow(() -> new ResourceNotFoundException("Cat intake review", id));
    }

    private CatIntakeReview lockPendingReview(UUID id, Long expectedRevision) {
        var review = requirePendingReview(reviews.findByIdForUpdate(id), id);
        requireReviewScope(review);
        if (!Objects.equals(review.getRevision(), expectedRevision)) {
            throw new ConflictException("The proposal has changed since this review was opened");
        }
        return review;
    }

    private Cat lockCurrentCat(CatIntakeReview review, UUID ownerId, Instant expectedCatUpdatedAt) {
        if (review.getCatId() == null) return null;
        var cat = requireReviewCat(cats.findByIdForUpdate(review.getCatId()), ownerId);
        if (!Objects.equals(cat.getUpdatedAt(), expectedCatUpdatedAt)) {
            throw new ConflictException("The cat has changed since this review was opened");
        }
        return cat;
    }

    private Map<String, SubmittedPhotoPart> submissionPhotoParts(Submission submission) {
        if (submission == null || submission.cats() == null || submission.cats().isEmpty() || submission.cats().size() > MAX_CATS) {
            throw new BadRequestException("Include between 1 and 20 cats");
        }
        Map<String, SubmittedPhotoPart> expectedPhotos = new LinkedHashMap<>();
        for (int catIndex = 0; catIndex < submission.cats().size(); catIndex++) {
            var submitted = submission.cats().get(catIndex);
            if (submitted == null) throw new BadRequestException("Cat details are required");
            var photoKeys = photoKeys(submitted);
            validatePhotoCount(photoKeys.size());
            for (int evidenceIndex = 0; evidenceIndex < photoKeys.size(); evidenceIndex++) {
                registerPhotoPart(expectedPhotos, photoKeys.get(evidenceIndex),
                        new SubmittedPhotoPart(catIndex, evidenceIndex));
            }
            if (submitted.portraitKey() != null) {
                if (submitted.removesPortrait()) throw new BadRequestException("Select one operation for the profile photo");
                if (submitted.portraitFrame() == null) throw new BadRequestException("Profile photo framing is required");
                submitted.portraitFrame().checked();
                registerPhotoPart(expectedPhotos, submitted.portraitKey(), new SubmittedPhotoPart(catIndex, null));
            } else if (submitted.portraitFrame() != null) {
                throw new BadRequestException("Profile photo is required to set framing");
            }
        }
        return expectedPhotos;
    }

    private static void registerPhotoPart(Map<String, SubmittedPhotoPart> expectedPhotos, String key,
                                          SubmittedPhotoPart photo) {
        if (key == null || "submission".equals(key) || !PHOTO_KEY_PATTERN.matcher(key).matches()
                || expectedPhotos.putIfAbsent(key, photo) != null) {
            throw new BadRequestException("Invalid intake photo reference");
        }
    }

    private List<Draft> prepareDrafts(Submission submission, CatIntakeInvitation invite,
                                      Map<UUID, Map<String, String>> scope, Map<UUID, List<String>> requests, Map<UUID, Cat> eligible,
                                      Map<UUID, CatIntakeReview> byCat, Map<UUID, CatIntakeReview> byDraft,
                                      CatIntakeCatalog catalog, VaccineDateRange vaccineDates) {
        Set<UUID> includedCats = new HashSet<>();
        Set<UUID> includedDrafts = new HashSet<>();
        List<Draft> drafts = new ArrayList<>();
        for (int catIndex = 0; catIndex < submission.cats().size(); catIndex++) {
            var submitted = submission.cats().get(catIndex);
            UUID catId = submitted.catId();
            UUID draftId = submitted.draftId();
            Cat current = catId == null ? null : eligible.get(catId);
            if (catId == null && (!invite.isAllowNewCats() || draftId == null)) {
                throw new BadRequestException("New cats require a draft ID and registration permission");
            }
            if ((catId != null && (current == null || !includedCats.add(catId)))
                    || (draftId != null && !includedDrafts.add(draftId))) {
                throw new BadRequestException("A cat or draft is duplicated or outside this link's scope");
            }
            var previous = previousDraft(submitted, byCat, byDraft);
            var original = catId == null ? Map.<String, String>of() : scope.get(catId);
            var previousProposal = proposalOf(previous);
            var selection = submitted.optionIds() == null ? Map.<String, UUID>of() : submitted.optionIds();
            // Earlier links granted their selected cats optional profile updates beyond their outstanding requests.
            var editable = catId == null || !invite.isExplicitRequests() ? REQUEST_FIELDS
                    : publicRequests(requests.getOrDefault(catId, List.of()));
            var writable = writableFields(editable);
            if (submitted.fields() == null || !writable.containsAll(submitted.fields().keySet())
                    || !writable.containsAll(selection.keySet())) {
                throw new BadRequestException("An intake field was not requested for this cat");
            }
            boolean changesUnrequestedPortrait = (submitted.portraitKey() != null || submitted.removesPortrait())
                    && !editable.contains(PORTRAIT);
            boolean stagesUnrequestedEvidence = !photoKeys(submitted).isEmpty() && !editable.contains(EVIDENCE);
            if (changesUnrequestedPortrait || stagesUnrequestedEvidence) {
                throw new BadRequestException("This photo was not requested for this cat");
            }
            var originalIds = fields.originalSelections(original, current);
            var displayed = catalog.displayOriginal(original, originalIds);
            var proposal = catalog.propose(fields.nonBlank(submitted.fields()), selection, displayed, originalIds,
                    previousProposal);
            proposal = preserveEarlierFields(proposal, previousProposal, writable);
            var proposed = proposal.fields();
            boolean requiresFullRegistration = catId == null && (previous == null || invite.isExplicitRequests());
            if (requiresFullRegistration) fields.requireRegistrationDetails(proposed);
            validateVaccineDates(proposed, previousProposal.fields(), vaccineDates, catIndex);
            var oldPhotoIds = previous == null ? List.<UUID>of() : intakePhotos.findIdsByReview(previous.getId());
            var retained = retainedPhotoIds(submitted, oldPhotoIds);
            var uploads = photoKeys(submitted);
            boolean hadPortrait = previous != null && intakePhotos.findPortrait(previous.getId()).isPresent();
            boolean removePortrait = hadPortrait && submitted.removesPortrait();
            boolean hasPortrait = submitted.portraitKey() != null || hadPortrait && !removePortrait;
            if (previous != null && proposal.equals(previousProposal)
                    && retained.size() == oldPhotoIds.size() && uploads.isEmpty() && submitted.portraitKey() == null
                    && !removePortrait) continue;
            if (requiresFullRegistration && (!hasPortrait || !proposed.keySet().containsAll(VACCINE_FIELDS))) {
                throw new BadRequestException("New cats require a profile photo and both vaccination dates");
            }
            if (!Collections.disjoint(proposed.keySet(), VACCINE_FIELDS) && retained.isEmpty() && uploads.isEmpty()) {
                throw new BadRequestException("Vaccination dates require a supporting photo for this cat");
            }

            var baseline = fields.comparisonBaseline(original, proposed);
            if (previous != null) {
                // A previously staged value can predate today's request rules.
                fieldsOf(previous.getOriginalFields()).forEach((key, value) -> {
                    if (!writable.contains(key)) baseline.put(key, value);
                });
            }
            UUID stableDraftId = previous != null ? previous.getDraftId() : draftId == null ? UUID.randomUUID() : draftId;
            var draft = new Draft(previous, catId, stableDraftId, proposed.getOrDefault("name",
                    current == null ? null : current.getName()), baseline, proposal, retained, uploads,
                    submitted.portraitKey(), submitted.portraitFrame(), hasPortrait, removePortrait);
            if (draft.hasProposal()) {
                var merged = fields.merge(current, proposed);
                // The household range above uses the business clock and only validates changed doses.
                merged.keySet().removeAll(VACCINE_FIELDS);
                fields.request(invite.getOwner().getId(), current, merged);
            } else if (previous == null) {
                continue;
            }
            drafts.add(draft);
        }
        return drafts;
    }

    private static CatIntakeCatalog.Proposal preserveEarlierFields(CatIntakeCatalog.Proposal updated,
                                                                  CatIntakeCatalog.Proposal previous,
                                                                  Set<String> writable) {
        var proposed = new LinkedHashMap<>(updated.fields());
        var optionIds = new LinkedHashMap<>(updated.optionIds());
        previous.fields().forEach((key, value) -> {
            if (!writable.contains(key)) proposed.put(key, value);
        });
        previous.optionIds().forEach((key, value) -> {
            if (!writable.contains(key) && proposed.containsKey(key)) optionIds.put(key, value);
        });
        String foodDetailBrand = updated.foodDetailBrand();
        if (!writable.contains(FOOD_DETAIL) && proposed.containsKey(FOOD_DETAIL)) {
            foodDetailBrand = previous.foodDetailBrand();
            UUID brandId = previous.optionIds().get(CatIntakeCatalog.FOOD_DETAIL_BRAND_ID);
            if (brandId != null) optionIds.put(CatIntakeCatalog.FOOD_DETAIL_BRAND_ID, brandId);
        }
        return new CatIntakeCatalog.Proposal(proposed, optionIds, foodDetailBrand);
    }

    private static VaccineDateRange vaccineDateRange(LocalDate today) {
        return new VaccineDateRange(today.minusYears(1), today);
    }

    private static void validateVaccineDates(Map<String, String> proposed, Map<String, String> previous,
                                             VaccineDateRange range, int catIndex) {
        for (String field : VACCINE_FIELDS) {
            if (Objects.equals(proposed.get(field), previous.get(field))) continue;
            LocalDate value = CatIntakeFields.date(proposed, field);
            if (value != null && (value.isBefore(range.min()) || value.isAfter(range.max()))) {
                throw new CatIntakeVaccineDateException(catIndex, field, range);
            }
        }
    }

    private CatIntakeReview previousDraft(SubmittedCat submitted, Map<UUID, CatIntakeReview> byCat,
                                          Map<UUID, CatIntakeReview> byDraft) {
        var draftId = submitted.draftId();
        var named = draftId == null ? null : byDraft.get(draftId);
        if (named != null && !Objects.equals(named.getCatId(), submitted.catId())) {
            throw new BadRequestException("Draft does not belong to this cat");
        }
        var existing = submitted.catId() == null ? named : byCat.get(submitted.catId());
        if (existing == null) {
            if (submitted.revision() != null && submitted.revision() != 0) throw staleDraft();
        } else if (!existing.isPending() || !Objects.equals(existing.getRevision(), submitted.revision())
                || (draftId != null && !draftId.equals(existing.getDraftId()))) {
            throw staleDraft();
        }
        return existing;
    }

    private static List<UUID> retainedPhotoIds(SubmittedCat submitted, List<UUID> existingIds) {
        var retained = submitted.retainedPhotoIds() == null ? existingIds : submitted.retainedPhotoIds();
        validatePhotoCount(retained.size() + photoKeys(submitted).size());
        if (retained.stream().anyMatch(Objects::isNull)
                || new HashSet<>(retained).size() != retained.size() || !existingIds.containsAll(retained)) {
            throw new BadRequestException("Invalid selection of photos for this cat");
        }
        return retained;
    }

    private static List<String> photoKeys(SubmittedCat submitted) {
        return submitted.photoKeys() == null ? List.of() : submitted.photoKeys();
    }

    private static void validatePhotoCount(int count) {
        if (count > MAX_PHOTOS_PER_CAT) {
            throw new BadRequestException("Up to five photos are allowed per cat");
        }
    }

    private void saveDraft(CatIntakeInvitation invitation, Draft draft, Map<String, NormalizedCatPhoto> normalized,
                           Instant now) {
        var previous = draft.previous();
        if (!draft.hasProposal()) {
            reviews.delete(previous);
            return;
        }
        String original = json.writeValueAsString(draft.original());
        String proposed = json.writeValueAsString(draft.proposed());
        String optionIds = json.writeValueAsString(draft.proposal().optionIds());
        String foodDetailBrand = draft.proposal().foodDetailBrand();
        CatIntakeReview review;
        if (previous == null) {
            review = reviews.save(new CatIntakeReview(invitation, draft.catId(), draft.draftId(), draft.catName(),
                    original, proposed, optionIds, foodDetailBrand, now));
        } else {
            review = previous;
            review.replaceProposal(draft.catName(), original, proposed, optionIds, foodDetailBrand, now);
            if (draft.retainedPhotoIds().isEmpty()) intakePhotos.deleteEvidence(review.getId());
            else intakePhotos.deleteUnretained(review.getId(), draft.retainedPhotoIds());
        }
        if (previous != null && (draft.portraitKey() != null || draft.removePortrait())) {
            intakePhotos.deletePortrait(review.getId());
        }
        if (draft.portraitKey() != null) {
            var photo = normalized.get(draft.portraitKey());
            intakePhotos.save(new CatIntakePhoto(review, photo.bytes(), draft.portraitFrame(),
                    photo.width(), photo.height(), photo.sha256()));
        }
        intakePhotos.saveAll(draft.photoKeys().stream()
                .map(key -> new CatIntakePhoto(review, normalized.get(key).bytes())).toList());
    }

    private Map<String, NormalizedCatPhoto> normalizePhotos(Map<String, List<MultipartFile>> parts,
                                                            Map<String, SubmittedPhotoPart> expectedPhotos) {
        Map<String, MultipartFile> uploads = new LinkedHashMap<>();
        parts.forEach((key, files) -> {
            if ("submission".equals(key)) return;
            var photo = expectedPhotos.get(key);
            if (photo == null || files.size() != 1) {
                throw new BadRequestException("Unexpected or empty intake photo");
            }
            var file = files.getFirst();
            if (file.isEmpty()) {
                throw new CatIntakePhotoException(CatPhotoErrorCode.CAT_PHOTO_UNDECODABLE, photo);
            }
            try {
                validatePhotoSize(file);
            } catch (CatPhotoException rejection) {
                throw new CatIntakePhotoException(rejection, photo);
            }
            uploads.put(key, file);
        });
        if (!uploads.keySet().equals(expectedPhotos.keySet())) throw new BadRequestException("Missing intake photo");
        if (uploads.values().stream().mapToLong(MultipartFile::getSize).sum() > MAX_TOTAL_PHOTO_BYTES) {
            throw new CatPhotoException(CatPhotoErrorCode.CAT_PHOTO_FILE_TOO_LARGE);
        }
        demoActivity.ifPresent(activity -> activity.reservePhotoUpload(null, List.copyOf(uploads.values())));
        Map<String, NormalizedCatPhoto> result = new LinkedHashMap<>();
        uploads.forEach((key, upload) -> {
            try {
                result.put(key, normalizer.normalize(upload));
            } catch (CatPhotoException rejection) {
                throw new CatIntakePhotoException(rejection, expectedPhotos.get(key));
            }
        });
        return result;
    }

    private static void validatePhotoSize(MultipartFile photo) {
        if (photo.getSize() > MAX_PHOTO_BYTES) {
            throw new CatPhotoException(CatPhotoErrorCode.CAT_PHOTO_FILE_TOO_LARGE);
        }
    }

    private List<Cat> eligibleCats(UUID ownerId, Collection<UUID> ids, boolean lock) {
        if (ids.isEmpty()) return List.of();
        return lock ? cats.findScopedForUpdate(ids, ownerId) : cats.findByOwner_IdAndIdInAndDeceasedFalse(ownerId, ids);
    }

    private static void requireAccessible(boolean allowNewCats, List<Cat> eligible) {
        if (!allowNewCats && eligible.isEmpty()) throw unavailable();
    }

    private Map<UUID, List<String>> requestedForOpenScope(String snapshot, UUID ownerId, List<Cat> eligible) {
        if (snapshot != null) return requestedFromSnapshot(snapshot);
        // V17 stored the selected cats, but its request did not save field-level flags.
        return preparation.prepare(ownerId, eligible, null).entrySet().stream().collect(Collectors.toMap(
                Map.Entry::getKey, entry -> entry.getValue().requestedFields()));
    }

    private Map<UUID, List<String>> requestedFromSnapshot(String snapshot) {
        return json.readValue(snapshot, new TypeReference<>() {});
    }

    private List<String> unansweredRequestedFields(CatIntakeReview review, Map<String, String> proposed) {
        var snapshot = review.getInvitation().getRequestedFieldsSnapshot();
        if (snapshot == null) return List.of();
        var requested = review.getCatId() == null
                ? REQUEST_FIELDS.stream().filter(OPTIONAL_REGISTRATION_FIELDS::contains).toList()
                : requestedFromSnapshot(snapshot).getOrDefault(review.getCatId(), List.of());
        return unanswered(requested, proposed, reviewPhotos(review.getId()));
    }

    private static List<String> unanswered(List<String> requested, Map<String, String> proposed, List<ReviewPhoto> photos) {
        boolean hasPortrait = photos.stream().anyMatch(photo -> photo.frame() != null);
        boolean hasEvidence = photos.stream().anyMatch(photo -> photo.frame() == null);
        return requested.stream()
                .filter(key -> !proposed.containsKey(key))
                .filter(key -> !BIRTH_DATE.equals(key) || !proposed.containsKey(BIRTH_YEAR))
                .filter(key -> !PORTRAIT.equals(key) || !hasPortrait)
                .filter(key -> !EVIDENCE.equals(key) || !hasEvidence)
                .filter(key -> !"litterDetail".equals(key)
                        || LitterPreference.fromLegacyValue(proposed.get(LITTER_VALUE)) != LitterPreference.SHARED)
                .toList();
    }

    private List<ReviewPhoto> reviewPhotos(UUID reviewId) {
        var result = new ArrayList<>(intakePhotos.findIdsByReview(reviewId).stream().map(ReviewPhoto::new).toList());
        intakePhotos.findPortrait(reviewId).ifPresent(portrait -> result.add(new ReviewPhoto(portrait.getId(), portrait.getFrame())));
        return result;
    }

    private ScopedCat scopedCat(UUID id, Map<String, String> original, List<String> requested, List<String> optional,
                                CatIntakeReview draft,
                                CatIntakeCatalog catalog, Map<String, UUID> originalIds) {
        var editable = new ArrayList<>(requested);
        editable.addAll(optional);
        var visible = visibleFields(editable);
        var displayed = retain(catalog.displayOriginal(original, originalIds), visible);
        var proposal = proposalOf(draft);
        var proposed = retain(proposal.fields(), writableFields(editable));
        var selections = retain(catalog.displaySelections(originalIds, proposal), visible);
        var photos = draft == null ? List.<ReviewPhoto>of() : reviewPhotos(draft.getId());
        var status = draft != null ? CatStatus.SUBMITTED : requested.isEmpty() ? CatStatus.NO_REQUESTS : CatStatus.REQUESTED;
        return new ScopedCat(id, displayed, requested, optional, draft == null ? null : draft.getDraftId(),
                draft == null ? 0 : draft.getRevision(), proposed, photos, selections,
                status, unanswered(requested, proposed, photos));
    }

    private void closeIfComplete(CatIntakeInvitation invite, Instant now) {
        if (!invite.isOpenAt(now)) return;
        var scope = scopeOf(invite.getScopeSnapshot());
        UUID ownerId = invite.getOwner().getId();
        var eligible = eligibleCats(ownerId, scope.keySet(), false);
        var eligibleIds = catIds(eligible);
        // Use a current read under the invitation lock, including decisions committed while waiting for it.
        var submitted = reviews.findByInvitationIdForUpdate(invite.getId());
        if (submitted.stream().anyMatch(review -> review.isPending()
                && (review.getCatId() == null || eligibleIds.contains(review.getCatId())))) return;
        var resolvedIds = existingReviews(submitted).keySet();
        var requested = requestedForOpenScope(invite.getRequestedFieldsSnapshot(), ownerId, eligible);
        boolean needsAnswer = eligibleIds.stream().filter(id -> !resolvedIds.contains(id))
                .map(id -> requested.getOrDefault(id, List.of()))
                .anyMatch(keys -> !(invite.isExplicitRequests() ? publicRequests(keys) : keys).isEmpty());
        if (!needsAnswer) invite.close(now, identifiersOnly(scope));
    }

    private void revoke(CatIntakeInvitation invitation, Instant now) {
        invitation.revoke(now, identifiersOnly(scopeOf(invitation.getScopeSnapshot())));
    }

    private String identifiersOnly(Map<UUID, Map<String, String>> scope) {
        return json.writeValueAsString(scope.keySet().stream().collect(Collectors.toMap(id -> id, id -> Map.of())));
    }

    private static Set<UUID> catIds(List<Cat> cats) {
        return cats.stream().map(Cat::getId).collect(Collectors.toSet());
    }

    private static Map<UUID, CatIntakeReview> existingReviews(List<CatIntakeReview> submitted) {
        return submitted.stream().filter(review -> review.getCatId() != null)
                .collect(Collectors.toMap(CatIntakeReview::getCatId, review -> review));
    }

    private static CatIntakeReview requirePendingReview(Optional<CatIntakeReview> review, UUID id) {
        return review.filter(CatIntakeReview::isPending)
                .orElseThrow(() -> new ResourceNotFoundException("Cat intake review", id));
    }

    private void requireReviewScope(CatIntakeReview review) {
        var invitation = review.getInvitation();
        if (review.getCatId() == null) {
            if (invitation.isAllowNewCats()) return;
        } else {
            var scope = scopeOf(invitation.getScopeSnapshot());
            // Consumed V17 invitations discarded their selected IDs. Their review's cat ID is retained.
            if (scope.containsKey(review.getCatId()) ||
                    (invitation.getRequestedFieldsSnapshot() == null && scope.isEmpty() && invitation.getSubmittedAt() != null)) {
                return;
            }
        }
        throw new ConflictException("The proposal is outside this invitation's scope");
    }

    private static Cat requireReviewCat(Optional<Cat> candidate, UUID ownerId) {
        return candidate.filter(cat -> isEligible(cat, ownerId))
                .orElseThrow(() -> new ConflictException("The cat is no longer available for this tutor"));
    }

    private static boolean isEligible(Cat cat, UUID ownerId) {
        return !cat.isDeceased() && ownerId.equals(cat.getOwner().getId());
    }

    private CatIntakeInvitationRepository.OpenScope openScope(String hash) {
        return invitations.findOpenScope(hash, clock.instant()).orElseThrow(CatIntakeService::unavailable);
    }

    private Map<UUID, Map<String, String>> scopeOf(String snapshot) {
        Map<UUID, Map<String, String>> scope = json.readValue(snapshot, new TypeReference<>() {});
        scope.replaceAll((id, saved) -> fields.sharedFields(saved));
        return scope;
    }

    private Map<String, String> fieldsOf(String snapshot) {
        return fields.sharedFields(json.readValue(snapshot, new TypeReference<>() {}));
    }

    private CatIntakeCatalog catalog() {
        return new CatIntakeCatalog(profileOptions.approvedOptions(), foodBrands.approvedVarieties(),
                profileOptions.allManagedOptions());
    }

    private CatIntakeCatalog.Proposal proposalOf(CatIntakeReview review) {
        if (review == null) return new CatIntakeCatalog.Proposal(Map.of(), Map.of(), null);
        Map<String, UUID> optionIds = review.getProposedOptionIds() == null ? Map.of()
                : json.readValue(review.getProposedOptionIds(), new TypeReference<>() {});
        return new CatIntakeCatalog.Proposal(fieldsOf(review.getProposedFields()), optionIds,
                review.getProposedFoodDetailBrand());
    }

    private static String requireDigest(String authorization) {
        String hash = digestFromAuthorization(authorization);
        if (hash == null) throw unavailable();
        return hash;
    }

    private static String digestFromAuthorization(String authorization) {
        if (authorization == null || !authorization.regionMatches(true, 0, "Bearer ", 0, 7)) return null;
        String token = authorization.substring(7);
        return TOKEN_PATTERN.matcher(token).matches() ? digest(token) : null;
    }

    private static String digest(String token) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(token.getBytes(StandardCharsets.US_ASCII)));
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 is unavailable", exception);
        }
    }

    private static ResponseStatusException unavailable() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Intake link unavailable");
    }

    private static ConflictException staleDraft() {
        return new ConflictException("The proposal has changed since this form was opened");
    }

    private record Draft(CatIntakeReview previous, UUID catId, UUID draftId, String catName, Map<String, String> original,
                         CatIntakeCatalog.Proposal proposal, List<UUID> retainedPhotoIds, List<String> photoKeys,
                         String portraitKey, CatPhotoFrame portraitFrame, boolean hasPortrait, boolean removePortrait) {
        private Map<String, String> proposed() {
            return proposal.fields();
        }

        private boolean hasProposal() {
            return !proposed().isEmpty() || !retainedPhotoIds.isEmpty() || !photoKeys.isEmpty() || hasPortrait;
        }
    }
}
