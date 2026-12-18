package com.allegaeon.catworld.practice;

import com.allegaeon.catworld.dto.CatIntakeDtos.Approval;
import com.allegaeon.catworld.dto.CatIntakeDtos.ReviewPhoto;
import com.allegaeon.catworld.dto.CatRequestDTO;
import com.allegaeon.catworld.dto.OwnerRequestDTO;
import com.allegaeon.catworld.dto.PricingDecisionRequestDTO;
import com.allegaeon.catworld.dto.StayRequestDTO;
import com.allegaeon.catworld.model.CatIntakeInvitation;
import com.allegaeon.catworld.model.CatIntakePhoto;
import com.allegaeon.catworld.model.CatIntakeReview;
import com.allegaeon.catworld.model.Sex;
import com.allegaeon.catworld.model.UserRole;
import com.allegaeon.catworld.repository.CatIntakeInvitationRepository;
import com.allegaeon.catworld.repository.CatIntakePhotoRepository;
import com.allegaeon.catworld.repository.CatIntakeReviewRepository;
import com.allegaeon.catworld.repository.OwnerRepository;
import com.allegaeon.catworld.service.CatIntakeService;
import com.allegaeon.catworld.service.ICatService;
import com.allegaeon.catworld.service.IOwnerService;
import com.allegaeon.catworld.service.IStayService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageOutputStream;
import java.awt.Color;
import java.awt.Font;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/** Prerequisites for practicing a household's vaccination follow-up. */
@Component
@RequiredArgsConstructor
class PracticeFamilyScenarios {
    private static final String OWNER_NAME = "Julia Sosa";
    private static final String FIRST_CAT = "Bruma";
    private static final String SECOND_CAT = "Tilo";
    private static final String RABIES_FIELD = "lastRabiesDate";
    private static final List<String> VACCINE_REQUEST = List.of(RABIES_FIELD, "vaccineEvidence");

    private final IOwnerService owners;
    private final ICatService cats;
    private final IStayService stays;
    private final OwnerRepository ownerRecords;
    private final CatIntakeInvitationRepository invitations;
    private final CatIntakeReviewRepository reviews;
    private final CatIntakePhotoRepository photos;
    private final CatIntakeService intake;
    private final Clock clock;
    private final ObjectMapper json;

    Map<String, String> prepare(String scenario, LocalDate referenceDate, Map<String, String> prerequisites) {
        if (!PracticeContext.active()) throw new ResponseStatusException(HttpStatus.GONE);
        boolean admin = PracticeContext.role() == UserRole.ADMIN;
        return switch (scenario) {
            case "family" -> family(referenceDate);
            case "reply" -> {
                requireRole(admin);
                yield reply(prerequisites);
            }
            case "review-second" -> {
                requireRole(admin);
                approveReview(id(prerequisites, "reviewId"));
                yield prerequisites;
            }
            case "family-second" -> {
                requireRole(!admin);
                recordRabiesDate(id(prerequisites, "catId"), vaccineDate(prerequisites));
                yield prerequisites;
            }
            case "family-complete" -> {
                if (admin) {
                    approveReview(id(prerequisites, "reviewId"));
                    approveReview(id(prerequisites, "secondReviewId"));
                } else {
                    recordRabiesDate(id(prerequisites, "catId"), vaccineDate(prerequisites));
                    recordRabiesDate(id(prerequisites, "secondCatId"), vaccineDate(prerequisites));
                }
                yield prerequisites;
            }
            default -> throw new IllegalArgumentException("Unknown family scenario");
        };
    }

    private Map<String, String> family(LocalDate referenceDate) {
        var ownerId = owners.createOwner(OwnerRequestDTO.builder().fullName(OWNER_NAME).primaryPhone("000").build())
                .getId();
        var vaccineDate = referenceDate.minusDays(21);
        var birthYear = referenceDate.minusYears(3).getYear();
        var firstCat = createCat(ownerId, FIRST_CAT, Sex.FEMALE, birthYear, vaccineDate);
        var secondCat = createCat(ownerId, SECOND_CAT, Sex.MALE, birthYear, vaccineDate);
        var arrival = referenceDate.plusDays(4);
        var departure = referenceDate.plusDays(7);
        var stay = stays.createStay(StayRequestDTO.builder()
                .ownerId(ownerId).catIds(Set.of(firstCat, secondCat))
                .startAt(arrival.atTime(11, 0)).endAt(departure.atTime(16, 0))
                .pricingDecision(PricingDecisionRequestDTO.builder().pricePending(true).build())
                .build());

        // Represent a gap discovered after booking without bypassing the booking policy for either role.
        recordRabiesDate(firstCat, null);
        recordRabiesDate(secondCat, null);
        return Map.of("ownerId", ownerId.toString(), "ownerName", OWNER_NAME,
                "catId", firstCat.toString(), "catName", FIRST_CAT,
                "secondCatId", secondCat.toString(), "secondCatName", SECOND_CAT,
                "stayId", stay.getStayId().toString(), "arrivalDate", arrival.toString(),
                "departureDate", departure.toString(), "vaccineDate", vaccineDate.toString());
    }

    private UUID createCat(UUID ownerId, String name, Sex sex, int birthYear, LocalDate vaccineDate) {
        return cats.createCat(CatRequestDTO.builder().ownerId(ownerId).name(name).sex(sex).birthYear(birthYear)
                .lastTripleFelineDate(vaccineDate).lastRabiesDate(vaccineDate).build()).getId();
    }

    private Map<String, String> reply(Map<String, String> family) {
        var owner = ownerRecords.getReferenceById(id(family, "ownerId"));
        var firstCat = id(family, "catId");
        var secondCat = id(family, "secondCatId");
        var scope = json.writeValueAsString(Map.of(firstCat, Map.of(), secondCat, Map.of()));
        var requests = json.writeValueAsString(Map.of(firstCat, VACCINE_REQUEST, secondCat, VACCINE_REQUEST));
        var now = clock.instant();

        // This fixture represents received answers. No recipient token exists for this closed row.
        String placeholderHash = (UUID.randomUUID().toString() + UUID.randomUUID()).replace("-", "");
        var invitation = new CatIntakeInvitation(owner, placeholderHash, false, scope, requests, now, true);
        invitation.close(now, scope);
        invitations.save(invitation);

        var date = vaccineDate(family);
        var result = new LinkedHashMap<>(family);
        result.put("reviewId", createReview(invitation, firstCat, FIRST_CAT, date, now).toString());
        result.put("secondReviewId", createReview(invitation, secondCat, SECOND_CAT, date, now).toString());
        return Map.copyOf(result);
    }

    private UUID createReview(CatIntakeInvitation invitation, UUID catId, String name, LocalDate date, Instant now) {
        var proposed = json.writeValueAsString(Map.of(RABIES_FIELD, date.toString()));
        var review = reviews.save(new CatIntakeReview(invitation, catId, UUID.randomUUID(), name, "{}", proposed, now));
        photos.save(new CatIntakePhoto(review, vaccineEvidence(name, date)));
        return review.getId();
    }

    private void approveReview(UUID reviewId) {
        if (!reviews.findById(reviewId).orElseThrow().isPending()) return;
        var review = intake.review(reviewId);
        var photoIds = review.photos().stream().map(ReviewPhoto::id).toList();
        intake.approve(reviewId, new Approval(review.proposed(), photoIds, review.catUpdatedAt(),
                review.revision(), null, null, null));
    }

    private void recordRabiesDate(UUID catId, LocalDate date) {
        var cat = cats.getCat(catId);
        if (Objects.equals(cat.getLastRabiesDate(), date)) return;
        cats.updateCat(catId, CatRequestDTO.builder()
                .expectedUpdatedAt(cat.getUpdatedAt()).ownerId(cat.getOwnerId()).vetId(cat.getVetId())
                .name(cat.getName()).sex(cat.getSex()).personality(cat.getPersonality()).notes(cat.getNotes())
                .coat(cat.getCoat()).color(cat.getColor())
                .lastInternalDewormingDate(cat.getLastInternalDewormingDate())
                .lastExternalDewormingDate(cat.getLastExternalDewormingDate())
                .lastTripleFelineDate(cat.getLastTripleFelineDate()).lastRabiesDate(date)
                .build());
    }

    private static UUID id(Map<String, String> facts, String key) {
        return UUID.fromString(facts.get(key));
    }

    private static LocalDate vaccineDate(Map<String, String> facts) {
        return LocalDate.parse(facts.get("vaccineDate"));
    }

    private static void requireRole(boolean permitted) {
        if (!permitted) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
    }

    private static byte[] vaccineEvidence(String catName, LocalDate vaccineDate) {
        var image = new BufferedImage(640, 360, BufferedImage.TYPE_INT_RGB);
        var graphics = image.createGraphics();
        try {
            graphics.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
            graphics.setColor(Color.WHITE);
            graphics.fillRect(0, 0, image.getWidth(), image.getHeight());
            graphics.setColor(new Color(72, 43, 74));
            graphics.fillRect(0, 0, image.getWidth(), 104);
            graphics.setColor(Color.WHITE);
            graphics.setFont(new Font(Font.SANS_SERIF, Font.BOLD, 28));
            graphics.drawString("CatWorld · PRÁCTICA / PRACTICE", 32, 63);
            graphics.setColor(new Color(62, 54, 60));
            graphics.setFont(new Font(Font.SANS_SERIF, Font.PLAIN, 25));
            graphics.drawString("Antirrábica / Rabies", 32, 162);
            graphics.drawString(catName, 32, 217);
            graphics.drawString(vaccineDate.toString(), 32, 261);
            graphics.setFont(new Font(Font.SANS_SERIF, Font.BOLD, 17));
            graphics.drawString("EJEMPLO FICTICIO / FICTIONAL SAMPLE", 32, 325);
        } finally {
            graphics.dispose();
        }

        var bytes = new ByteArrayOutputStream();
        try (var output = new MemoryCacheImageOutputStream(bytes)) {
            if (!ImageIO.write(image, "jpeg", output)) throw new IllegalStateException("JPEG encoder unavailable");
        } catch (IOException failure) {
            throw new UncheckedIOException(failure);
        }
        return bytes.toByteArray();
    }
}
