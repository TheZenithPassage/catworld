package com.allegaeon.catworld.repository;

import com.allegaeon.catworld.dto.PricingDecisionRequestDTO;
import com.allegaeon.catworld.dto.PaymentRegistrationRequestDTO;
import com.allegaeon.catworld.dto.PendingPricePreviewRequestDTO;
import com.allegaeon.catworld.dto.StayRequestDTO;
import com.allegaeon.catworld.dto.StayCreationPricingPreviewRequestDTO;
import com.allegaeon.catworld.dto.StayDateFilter;
import com.allegaeon.catworld.dto.StayDateMatchMode;
import com.allegaeon.catworld.dto.StayDatePricingPreviewRequestDTO;
import com.allegaeon.catworld.dto.StayResponseDTO;
import com.allegaeon.catworld.dto.StayUpdateDTO;
import com.allegaeon.catworld.dto.StayQuoteCommitRequestDTO;
import com.allegaeon.catworld.dto.StayQuoteRequestDTO;
import com.allegaeon.catworld.dto.sensitiveactivity.PricingOverrideActivityDTO;
import com.allegaeon.catworld.dto.sensitiveactivity.SensitiveEconomicActivityFilter;
import com.allegaeon.catworld.dto.sensitiveactivity.SensitiveEconomicEventType;
import com.allegaeon.catworld.exception.BadRequestException;
import com.allegaeon.catworld.exception.ConflictException;
import com.allegaeon.catworld.exception.ForbiddenException;
import com.allegaeon.catworld.exception.StalePricingConfirmationException;
import com.allegaeon.catworld.model.Cat;
import com.allegaeon.catworld.model.LitterChoice;
import com.allegaeon.catworld.model.LitterPreference;
import com.allegaeon.catworld.model.NightlyReferenceRate;
import com.allegaeon.catworld.model.NightlyReferenceRateKey;
import com.allegaeon.catworld.model.Owner;
import com.allegaeon.catworld.model.PricingReasonCode;
import com.allegaeon.catworld.model.Sex;
import com.allegaeon.catworld.model.Stay;
import com.allegaeon.catworld.model.StayAgreedAmountCorrection;
import com.allegaeon.catworld.model.StayPricingDecision;
import com.allegaeon.catworld.model.UserAccount;
import com.allegaeon.catworld.model.UserRole;
import com.allegaeon.catworld.security.CurrentUserAccountService;
import com.allegaeon.catworld.service.StayService;
import com.allegaeon.catworld.service.StayQuoteService;
import com.allegaeon.catworld.service.LitterRateService;
import com.allegaeon.catworld.service.SensitiveEconomicActivityService;
import jakarta.persistence.LockModeType;
import jakarta.validation.ConstraintViolationException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.lang.reflect.Method;
import java.time.Clock;
import java.time.ZoneId;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertAll;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.when;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:stay_pricing_persistence_context;DB_CLOSE_DELAY=-1;MODE=MySQL",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.database-platform=org.hibernate.dialect.H2Dialect",
        "spring.jpa.hibernate.ddl-auto=none",
        "spring.flyway.enabled=false",
        "catworld.security.username=persistence-admin",
        "catworld.security.password=persistence-password",
        "catworld.security.cors-allowed-origins=http://localhost:4200"
})
@ActiveProfiles("persistence")
@ContextConfiguration(
        initializers = NightlyReferenceRateMigrationTest.LatestSchemaInitializer.class
)
class StayPricingPersistenceTest {

    private static final Instant DECIDED_AT =
            Instant.parse("2026-07-28T12:00:00Z");

    @Autowired
    private StayService stayService;

    @Autowired
    private StayQuoteService stayQuotes;

    @Autowired
    private LitterRateService litterRates;

    @Autowired
    private SensitiveEconomicActivityService economicActivity;

    @Autowired
    private ObjectMapper json;

    @Autowired
    private UserAccountRepository userAccountRepository;

    @Autowired
    private OwnerRepository ownerRepository;

    @Autowired
    private CatRepository catRepository;

    @Autowired
    private StayRepository stayRepository;

    @Autowired
    private StayPricingDecisionRepository stayPricingDecisionRepository;

    @Autowired
    private StayAgreedAmountCorrectionRepository
            stayAgreedAmountCorrectionRepository;

    @Autowired
    private NightlyReferenceRateRepository nightlyReferenceRateRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @MockitoBean
    private CurrentUserAccountService currentUserAccountService;

    @MockitoBean
    private Clock clock;

    @BeforeEach
    void resetData() {
        when(clock.getZone()).thenReturn(ZoneId.of("America/Argentina/Buenos_Aires"));
        jdbcTemplate.update("delete from stay_agreed_amount_corrections");
        jdbcTemplate.update("delete from stay_pricing_decisions");
        jdbcTemplate.update("delete from nightly_reference_rate_changes");
        jdbcTemplate.update("delete from stay_payments");
        jdbcTemplate.update("delete from stay_cat");
        jdbcTemplate.update("delete from stays");
        jdbcTemplate.update("delete from cats");
        jdbcTemplate.update("delete from vets");
        jdbcTemplate.update("delete from owners");
        jdbcTemplate.update("delete from nightly_reference_rates where effective_from > ?", NightlyReferenceRate.BASELINE_EFFECTIVE_FROM);
        jdbcTemplate.update("update nightly_reference_rates set nightly_rate = null");
        jdbcTemplate.update("update transfer_rates set transfer_rate = null");
        jdbcTemplate.update("update litter_rates set litter_rate_per_kg = null");
        jdbcTemplate.update("delete from user_accounts");
        when(clock.instant()).thenReturn(DECIDED_AT);
    }

    @Test
    void directReservationStoresDepositAndConfirmsFirstPriceAgainstItsFloor() {
        var fixture = createPricedStay();
        var start = fixture.startAt().plusDays(8);
        var request = StayRequestDTO.builder()
                .startAt(start)
                .endAt(start.plusDays(2))
                .catIds(fixture.response().getCatIds())
                .deposit(PaymentRegistrationRequestDTO.builder()
                        .amount(new BigDecimal("160000")).paymentDate(start.toLocalDate()).build())
                .build();

        StayResponseDTO pending = stayService.createStay(request);
        UUID id = pending.getStayId();
        assertTrue(pending.isFirstPricePending());
        assertNull(pending.getRetainedNightlyRate());
        assertNull(pending.getSuggestedAmount());
        assertEquals(new BigDecimal("160000"), pending.getTotalPaid());
        assertTrue(stayPricingDecisionRepository.findAllByStayIdOrderByDecidedAtAsc(id).isEmpty());

        long stayCount = stayRepository.count();
        request.setStartAt(start.plusDays(4));
        request.setEndAt(start.plusDays(6));
        request.getDeposit().setAmount(BigDecimal.ZERO);
        assertThrows(BadRequestException.class, () -> stayService.createStay(request));
        assertEquals(stayCount, stayRepository.count());

        var quote = new StayQuoteRequestDTO(start, start.plusDays(2), 1, null, new BigDecimal("79500"),
                false, false, false, StayQuoteRequestDTO.LitterMode.AMOUNT,
                new BigDecimal("10500"), null, new BigDecimal("500"), "Redondeo");
        var preview = stayService.previewFirstPrice(id, quote);
        var belowDeposit = PricingDecisionRequestDTO.builder().agreedAmount(new BigDecimal("150000"))
                .reasonCode(PricingReasonCode.DISCOUNT).build();
        assertThrows(ConflictException.class, () -> stayService.agreeFirstPrice(id,
                new StayQuoteCommitRequestDTO(quote, preview.version(), belowDeposit)));
        assertTrue(stayService.getStay(id).isFirstPricePending());

        var firstPrice = PricingDecisionRequestDTO.builder().agreedAmount(new BigDecimal("170000"))
                .reasonCode(PricingReasonCode.ROUNDING).build();
        stayService.agreeFirstPrice(id, new StayQuoteCommitRequestDTO(quote, preview.version(), firstPrice));
        StayResponseDTO agreed = stayService.getStay(id);
        assertFalse(agreed.isPricePending());
        assertEquals(new BigDecimal("170000"), agreed.getAgreedAmount());
        assertEquals(new BigDecimal("10000"), agreed.getRemainingAmount());
        assertEquals(new BigDecimal("159000"), agreed.getQuotePricing().accommodationAmount());
        assertEquals(new BigDecimal("10500"), agreed.getQuotePricing().litterAmount());
        assertEquals(new BigDecimal("500"), agreed.getQuotePricing().adjustmentAmount());
        var overrides = new SensitiveEconomicActivityFilter(null, null, null,
                SensitiveEconomicEventType.PRICING_OVERRIDE, null, null, id);
        var activity = (PricingOverrideActivityDTO) economicActivity.getActivity(overrides, 0).items().getFirst();
        assertEquals(new BigDecimal("169500"), activity.suggestedAmount());

        stayService.updateStay(id, StayUpdateDTO.builder()
                .expectedEditRevision(stayService.getStay(id).getEditRevision())
                .startAt(start).endAt(start.plusDays(3)).arrivalTransferRequired(true).keepAgreedPrice(true).build());
        StayResponseDTO rescheduled = stayService.getStay(id);
        assertEquals(3L, rescheduled.getNumberOfNights());
        assertEquals(2L, rescheduled.getPricingNumberOfNights());
        assertEquals(2L, rescheduled.getQuotePricing().numberOfNights());
        assertEquals(new BigDecimal("170000"), rescheduled.getAgreedAmount());

        stayService.correctAgreedAmount(id, PricingDecisionRequestDTO.builder()
                .pricePending(true).reason("Agreement reopened").build());
        var reopened = stayService.previewPendingPrice(id);
        assertTrue(reopened.previouslyAgreed());
        assertEquals(2L, reopened.numberOfNights());
        assertEquals(new BigDecimal("159000"), reopened.accommodationSuggestedAmount());
        assertFalse(reopened.arrivalTransferRequired());
        assertEquals(new BigDecimal("170000"), reopened.suggestedAmount());
        assertEquals(new BigDecimal("10500"), reopened.quotePricing().litterAmount());
        assertEquals(new BigDecimal("500"), reopened.quotePricing().adjustmentAmount());

        belowDeposit.setReason("Corrected after reopening");
        belowDeposit.setExpectedPendingPriceVersion(reopened.version());
        assertThrows(ConflictException.class, () -> stayService.correctAgreedAmount(id, belowDeposit));
        var reconfirmed = stayService.correctAgreedAmount(id, PricingDecisionRequestDTO.builder()
                .agreedAmount(reopened.suggestedAmount()).expectedPendingPriceVersion(reopened.version())
                .reason("Original agreement reconfirmed").build());
        assertEquals(new BigDecimal("160000"), reconfirmed.getTotalPaid());
        assertEquals(new BigDecimal("10000"), reconfirmed.getRemainingAmount());
        assertEquals(new BigDecimal("10500"), reconfirmed.getQuotePricing().litterAmount());
    }

    @Test
    void staleQuoteMustRefreshBeforeConvertingAndCarryKeepsItsChosenAmount() {
        var fixture = createPricedStay(new BigDecimal("85000"), new BigDecimal("170000"));
        var start = fixture.startAt().plusDays(8);
        var quote = new StayQuoteRequestDTO(start, start.plusDays(2), 1, null, null,
                false, false, false, StayQuoteRequestDTO.LitterMode.WAIVED, null, null, null, null);
        var original = stayQuotes.preview(quote);
        assertEquals(new BigDecimal("170000"), original.total());

        var legacyRate = nightlyReferenceRateRepository.findById(NightlyReferenceRateKey.ONE_CAT).orElseThrow();
        legacyRate.setNightlyRate(new BigDecimal("90000"));
        nightlyReferenceRateRepository.saveAndFlush(legacyRate);
        var request = StayRequestDTO.builder()
                .startAt(start).endAt(start.plusDays(2)).catIds(fixture.response().getCatIds())
                .quote(quote).quoteVersion(original.version())
                .pricingDecision(PricingDecisionRequestDTO.builder().agreedAmount(original.total()).build()).build();
        assertThrows(StalePricingConfirmationException.class, () -> stayService.createStay(request));

        var refreshed = stayQuotes.preview(quote);
        assertEquals(new BigDecimal("180000"), refreshed.total());
        request.setQuoteVersion(refreshed.version());
        request.getPricingDecision().setReasonCode(PricingReasonCode.QUOTE_CARRIED);
        var carried = stayService.createStay(request);
        assertEquals(new BigDecimal("170000"), carried.getAgreedAmount());
        assertEquals(new BigDecimal("-10000"), carried.getQuotePricing().adjustmentAmount());
        assertEquals("WAIVED", carried.getQuotePricing().litterMode());

        request.setStartAt(start.plusDays(4));
        request.setEndAt(start.plusDays(6));
        var adoptedQuote = new StayQuoteRequestDTO(request.getStartAt(), request.getEndAt(), 1, null, null,
                false, false, false, StayQuoteRequestDTO.LitterMode.OMITTED, null, null, null, null);
        var adopted = stayQuotes.preview(adoptedQuote);
        request.setQuote(adoptedQuote);
        request.setQuoteVersion(adopted.version());
        request.setPricingDecision(PricingDecisionRequestDTO.builder().agreedAmount(adopted.total()).build());
        var current = stayService.createStay(request);
        assertEquals(new BigDecimal("180000"), current.getAgreedAmount());
        assertEquals("OMITTED", current.getQuotePricing().litterMode());
        assertEquals(BigDecimal.ZERO, current.getQuotePricing().adjustmentAmount());
    }

    @Test
    void capturedReferenceDoesNotBindFirstPriceAndReopeningRequiresWrittenCorrection() {
        var fixture = createPricedStay();
        LocalDateTime start = fixture.startAt().plusDays(10);
        Set<UUID> cats = fixture.response().getCatIds();
        UUID catId = cats.iterator().next();
        litterRates.configure(new BigDecimal("4"));
        var choices = Map.of(catId, LitterChoice.HALF);
        var previous = stayService.previewCreationPricing(StayCreationPricingPreviewRequestDTO.builder()
                .startAt(start).endAt(start.plusDays(2)).catIds(cats).litterChoices(choices).build());
        var pending = stayService.createStay(StayRequestDTO.builder()
                .startAt(start).endAt(start.plusDays(2)).catIds(cats).litterChoices(choices)
                .confirmation(previous.getConfirmation()).pricingDecision(PricingDecisionRequestDTO.builder()
                        .pricePending(true).build()).build());
        UUID id = pending.getStayId();
        var oldLitter = pending.getLitter();
        assertEquals(new BigDecimal("4"), oldLitter.ratePerKg());
        assertEquals(new BigDecimal("4"), oldLitter.subtotal());
        litterRates.configure(new BigDecimal("9"));
        var rate = nightlyReferenceRateRepository.findById(NightlyReferenceRateKey.ONE_CAT).orElseThrow();
        rate.setNightlyRate(new BigDecimal("20"));
        nightlyReferenceRateRepository.saveAndFlush(rate);
        var quote = new StayQuoteRequestDTO(start, start.plusDays(2), 1, null, null,
                false, false, false, StayQuoteRequestDTO.LitterMode.OMITTED, null, null, null, null);
        var preview = stayService.previewFirstPrice(id, quote);
        assertEquals(new BigDecimal("40"), preview.total());

        stayService.agreeFirstPrice(id, new StayQuoteCommitRequestDTO(quote, preview.version(),
                PricingDecisionRequestDTO.builder().agreedAmount(preview.total()).build()));
        var firstAgreement = stayPricingDecisionRepository.findAllByStayIdOrderByDecidedAtAsc(id).getFirst();
        assertEquals(new BigDecimal("10"), firstAgreement.getPreviousNightlyReference());
        assertEquals(new BigDecimal("20"), firstAgreement.getQuotePricing().nightlyAmount());
        assertEquals(BigDecimal.ZERO, firstAgreement.getQuotePricing().litterAmount());
        assertEquals(oldLitter.ratePerKg(), firstAgreement.getLitterRatePerKg());
        assertEquals(catId + "=HALF", firstAgreement.getLitterChoices());

        stayService.correctAgreedAmount(id, PricingDecisionRequestDTO.builder()
                .agreedAmount(new BigDecimal("45")).reason("Revised family agreement").build());
        var reopened = stayService.correctAgreedAmount(id,
                PricingDecisionRequestDTO.builder().pricePending(true).reason("Agreement reopened").build());
        assertTrue(reopened.isPricePending());
        assertFalse(reopened.isFirstPricePending());
        assertThrows(StalePricingConfirmationException.class, () -> stayService.previewFirstPrice(id, quote));
        assertThrows(BadRequestException.class, () -> stayService.correctAgreedAmount(id,
                PricingDecisionRequestDTO.builder().agreedAmount(new BigDecimal("45")).build()));
        assertEquals(new BigDecimal("40"), reopened.getQuotePricing().subtotal());
        var reopenedPreview = stayService.previewPendingPrice(id);
        assertEquals(new BigDecimal("40"), reopenedPreview.suggestedAmount());
        assertEquals(oldLitter, reopenedPreview.litter());
        assertTrue(stayAgreedAmountCorrectionRepository.findAllByStayId(id).stream()
                .anyMatch(correction -> new BigDecimal("45").equals(correction.getPreviousAgreedAmount())
                        && correction.getNewAgreedAmount() == null));
    }

    @Test
    void showsTheOriginalManualAmountAfterCorrectionWithoutAReferenceRate() {
        var fixture = createPricedStay();
        var start = fixture.startAt().plusDays(8);
        var rate = nightlyReferenceRateRepository.findById(NightlyReferenceRateKey.ONE_CAT).orElseThrow();
        rate.setNightlyRate(null);
        nightlyReferenceRateRepository.saveAndFlush(rate);
        var quote = new StayQuoteRequestDTO(start, start.plusDays(2), 1, null, null,
                false, false, false, StayQuoteRequestDTO.LitterMode.OMITTED, null, null, null, null);
        var preview = stayQuotes.preview(quote);
        assertNull(preview.subtotal());

        StayResponseDTO created = stayService.createStay(StayRequestDTO.builder()
                .startAt(start).endAt(start.plusDays(2)).catIds(fixture.response().getCatIds())
                .quote(quote).quoteVersion(preview.version())
                .pricingDecision(PricingDecisionRequestDTO.builder().agreedAmount(new BigDecimal("170000")).build())
                .build());
        stayService.correctAgreedAmount(created.getStayId(), PricingDecisionRequestDTO.builder()
                .agreedAmount(new BigDecimal("180000")).reason("Revised family agreement").build());

        StayResponseDTO corrected = stayService.getStay(created.getStayId());
        assertNull(corrected.getQuotePricing().subtotal());
        assertEquals(new BigDecimal("180000"), corrected.getAgreedAmount());
        assertEquals("170000", json.valueToTree(corrected).path("originalAgreedAmount").asString());
        var dates = new StayDateFilter(start.toLocalDate(), start.plusDays(2).toLocalDate(), StayDateMatchMode.OVERLAPS);
        var listed = stayService.getAllStays(dates).stream()
                .filter(stay -> stay.getStayId().equals(created.getStayId())).findFirst().orElseThrow();
        assertEquals("170000", json.valueToTree(listed).path("originalAgreedAmount").asString());
        var unfiltered = stayService.getAllStays().stream()
                .filter(stay -> stay.getStayId().equals(created.getStayId())).findFirst().orElseThrow();
        assertEquals("170000", json.valueToTree(unfiltered).path("originalAgreedAmount").asString());
    }

    @Test
    void litterUsesApprovedDefaultAndRoundsOnceAcrossCatsOnSameDayStay() {
        var fixture = createPricedStay(new BigDecimal("10"), new BigDecimal("20"), true);
        UUID catId = fixture.response().getCatIds().iterator().next();
        Cat existingCat = catRepository.findById(catId).orElseThrow();
        Cat second = catRepository.saveAndFlush(Cat.builder()
                .name("Second litter cat").sex(Sex.FEMALE).birthDate(existingCat.getBirthDate())
                .litterPreference(LitterPreference.OWN).litterDetail("Usa las de CatWorld")
                .litterBrand("Usa las de CatWorld")
                .owner(existingCat.getOwner()).createdBy(fixture.actor()).build());
        litterRates.configure(new BigDecimal("3"));
        LocalDateTime start = fixture.startAt().plusDays(12);
        var preview = stayService.previewCreationPricing(StayCreationPricingPreviewRequestDTO.builder()
                .startAt(start).endAt(start.plusHours(2)).catIds(Set.of(catId, second.getId()))
                .litterChoices(Map.of(second.getId(), LitterChoice.HALF)).build());

        assertEquals(0, preview.getNumberOfNights());
        assertEquals(new BigDecimal("3"), preview.getLitter().subtotal());
        assertTrue(preview.getLitter().cats().stream().allMatch(cat -> cat.choice() == LitterChoice.HALF
                && new BigDecimal("0.5").equals(cat.totalKg())
                && new BigDecimal("1.5").equals(cat.suggestedAmount())));
        var serialized = json.valueToTree(preview).path("litter");
        assertTrue(serialized.path("ratePerKg").isString());
        assertEquals("1.5", serialized.path("cats").get(0).path("suggestedAmount").asString());
        var ownLitter = stayService.previewCreationPricing(StayCreationPricingPreviewRequestDTO.builder()
                .startAt(start).endAt(start.plusHours(2)).catIds(Set.of(catId, second.getId())).build());
        assertEquals(new BigDecimal("2"), ownLitter.getLitter().subtotal());
        assertTrue(ownLitter.getLitter().cats().stream().anyMatch(cat -> cat.choice() == LitterChoice.OWN));
    }

    @Test
    void legacyCreationRechecksThePeriodCoveringMostNights() {
        var fixture = createPricedStay();
        LocalDateTime start = fixture.startAt().plusDays(10);
        Set<UUID> cats = fixture.response().getCatIds();
        var previewRequest = StayCreationPricingPreviewRequestDTO.builder()
                .startAt(start).endAt(start.plusDays(3)).catIds(cats).build();
        var old = stayService.previewCreationPricing(previewRequest);
        assertEquals(new BigDecimal("30"), old.getSuggestedAmount());

        addNightlyPeriod(start.toLocalDate().plusDays(1), "14");
        var request = StayRequestDTO.builder().startAt(start).endAt(start.plusDays(3)).catIds(cats)
                .confirmation(old.getConfirmation()).pricingDecision(PricingDecisionRequestDTO.builder()
                        .agreedAmount(new BigDecimal("30")).build()).build();
        assertThrows(StalePricingConfirmationException.class, () -> stayService.createStay(request));

        var current = stayService.previewCreationPricing(previewRequest);
        assertEquals(new BigDecimal("42"), current.getSuggestedAmount());
        request.setConfirmation(current.getConfirmation());
        request.getPricingDecision().setAgreedAmount(new BigDecimal("42"));
        var created = stayService.createStay(request);
        assertEquals(new BigDecimal("14"), created.getRetainedNightlyRate());
        assertEquals(new BigDecimal("42"), created.getAgreedAmount());
    }

    @Test
    void legacyCreationCannotCommitAnUnresolvedRateTie() {
        var fixture = createPricedStay();
        LocalDateTime start = fixture.startAt().plusDays(10);
        Set<UUID> cats = fixture.response().getCatIds();
        addNightlyPeriod(start.toLocalDate().plusDays(1), "14");
        var preview = stayService.previewCreationPricing(StayCreationPricingPreviewRequestDTO.builder()
                .startAt(start).endAt(start.plusDays(2)).catIds(cats).build());
        assertNull(preview.getRetainedNightlyRate());
        var request = StayRequestDTO.builder().startAt(start).endAt(start.plusDays(2)).catIds(cats)
                .confirmation(preview.getConfirmation()).pricingDecision(PricingDecisionRequestDTO.builder()
                        .agreedAmount(new BigDecimal("28")).reason("Amount offered").build()).build();

        assertThrows(BadRequestException.class, () -> stayService.createStay(request));
    }

    @Test
    void legacyDatePreviewUsesProposedDatesAndKeepsTheAgreementUntilExplicitSelection() {
        var fixture = createPricedStay();
        UUID id = fixture.response().getStayId();
        LocalDateTime start = fixture.startAt();
        LocalDateTime end = start.plusDays(5);
        addNightlyPeriod(start.toLocalDate().plusDays(2), "14");

        var retained = stayService.previewDateChangePricing(id, StayDatePricingPreviewRequestDTO.builder()
                .startAt(start).endAt(end).build());
        assertEquals(new BigDecimal("20"), retained.getCurrentAgreedAmount());
        assertEquals(new BigDecimal("10"), retained.getRetainedNightlyRate());
        assertEquals(new BigDecimal("14"), retained.getCurrentApplicableNightlyRate());
        var selected = stayService.previewDateChangePricing(id, StayDatePricingPreviewRequestDTO.builder()
                .startAt(start).endAt(end).selectedNightlyRate(new BigDecimal("14")).build());
        var update = StayUpdateDTO.builder().expectedEditRevision(stayService.getStay(id).getEditRevision())
                .startAt(start).endAt(end).confirmation(selected.getConfirmation())
                .pricingDecision(PricingDecisionRequestDTO.builder().agreedAmount(new BigDecimal("70")).build())
                .build();

        addNightlyPeriod(start.toLocalDate().plusDays(2), "15");
        assertThrows(StalePricingConfirmationException.class, () -> stayService.updateStay(id, update));
        assertEquals(new BigDecimal("20"), stayService.getStay(id).getAgreedAmount());

        var current = stayService.previewDateChangePricing(id, StayDatePricingPreviewRequestDTO.builder()
                .startAt(start).endAt(end).selectedNightlyRate(new BigDecimal("15")).build());
        update.setConfirmation(current.getConfirmation());
        update.getPricingDecision().setAgreedAmount(new BigDecimal("75"));
        var revised = stayService.updateStay(id, update);
        assertEquals(new BigDecimal("15"), revised.getRetainedNightlyRate());
        assertEquals(new BigDecimal("75"), revised.getAgreedAmount());
    }

    @Test
    void reopenedLegacyAgreementKeepsItsTransferAmountWhileTheScheduleChanges() {
        var fixture = createPricedStay(null, new BigDecimal("20"));
        var id = fixture.response().getStayId();
        var start = fixture.startAt();
        var end = start.plusDays(2);
        var reopened = stayService.correctAgreedAmount(id, PricingDecisionRequestDTO.builder()
                .pricePending(true).reason("Agreement reopened").build());

        var unavailable = stayService.updateStay(id, StayUpdateDTO.builder().startAt(start).endAt(end)
                .expectedEditRevision(reopened.getEditRevision()).keepAgreedPrice(true)
                .arrivalTransferRequired(true).build());
        assertTrue(unavailable.isArrivalTransferRequired());
        assertNull(unavailable.getRetainedTransferRate());

        jdbcTemplate.update("update transfer_rates set transfer_rate = 50 where id = 1");
        var laterTime = end.plusHours(1);
        var rescheduled = stayService.updateStay(id, StayUpdateDTO.builder().startAt(start).endAt(laterTime)
                .expectedEditRevision(unavailable.getEditRevision()).keepAgreedPrice(true).build());
        assertEquals(laterTime, rescheduled.getEndAt());
        assertNull(rescheduled.getRetainedTransferRate());

        var removed = stayService.updateStay(id, StayUpdateDTO.builder().startAt(start).endAt(laterTime)
                .expectedEditRevision(rescheduled.getEditRevision()).keepAgreedPrice(true)
                .arrivalTransferRequired(false).build());
        stayService.updateStay(id, StayUpdateDTO.builder().startAt(start).endAt(laterTime)
                .expectedEditRevision(removed.getEditRevision()).keepAgreedPrice(true)
                .departureTransferRequired(true).build());

        var current = stayService.getStay(id);
        assertTrue(current.isPricePending());
        assertFalse(current.isFirstPricePending());
        assertNull(current.getAgreedAmount());
        assertEquals(new BigDecimal("50"), current.getRetainedTransferRate());
        assertEquals(BigDecimal.ZERO, current.getTransferSuggestedAmount());
        var historical = stayService.previewPendingPrice(id);
        assertTrue(historical.previouslyAgreed());
        assertEquals(BigDecimal.ZERO, historical.transferSuggestedAmount());
    }

    @Test
    void firstPriceThroughLegacyCorrectionNeedsACurrentVersionAndPreservesEarlierReferences() {
        var fixture = createPricedStay(new BigDecimal("10"), null, true);
        UUID id = fixture.response().getStayId();
        var old = stayService.previewPendingPrice(id);
        assertEquals(new BigDecimal("10"), old.retainedNightlyRate());
        addNightlyPeriod(fixture.startAt().toLocalDate(), "14");
        var request = PricingDecisionRequestDTO.builder().agreedAmount(new BigDecimal("28"))
                .reason("Agreed with the family").build();
        assertThrows(StalePricingConfirmationException.class, () -> stayService.correctAgreedAmount(id, request));
        request.setExpectedPendingPriceVersion(old.version());
        assertThrows(StalePricingConfirmationException.class, () -> stayService.correctAgreedAmount(id, request));
        assertTrue(stayService.getStay(id).isPricePending());

        var current = stayService.previewPendingPrice(id);
        assertEquals(new BigDecimal("14"), current.retainedNightlyRate());
        request.setExpectedPendingPriceVersion(current.version());
        var agreed = stayService.correctAgreedAmount(id, request);
        assertEquals(new BigDecimal("28"), agreed.getAgreedAmount());
        var decision = stayPricingDecisionRepository.findAllByStayIdOrderByDecidedAtAsc(id).getFirst();
        assertEquals(new BigDecimal("10"), decision.getPreviousNightlyReference());
        assertEquals(new BigDecimal("14"), decision.getRetainedNightlyRate());

        stayService.correctAgreedAmount(id, PricingDecisionRequestDTO.builder()
                .pricePending(true).reason("Family requested a correction").build());
        addNightlyPeriod(fixture.startAt().toLocalDate(), "16");
        assertEquals(new BigDecimal("14"), stayService.previewPendingPrice(id).retainedNightlyRate());
        request.setExpectedPendingPriceVersion(null);
        assertEquals(new BigDecimal("28"), stayService.correctAgreedAmount(id, request).getAgreedAmount());
    }

    private void addNightlyPeriod(LocalDate effectiveFrom, String oneCatRate) {
        var periods = Arrays.stream(NightlyReferenceRateKey.values())
                .map(key -> NightlyReferenceRate.builder().effectiveFrom(effectiveFrom).key(key)
                        .nightlyRate(key == NightlyReferenceRateKey.ONE_CAT ? new BigDecimal(oneCatRate) : null).build())
                .toList();
        nightlyReferenceRateRepository.saveAllAndFlush(periods);
    }

    @Test
    void missingTransferRateKeepsTheFirstPriceSuggestionAndRequiresAReasonForAnOverride() {
        var fixture = createPricedStay();
        LocalDateTime start = fixture.startAt().plusDays(10);
        Set<UUID> cats = fixture.response().getCatIds();
        UUID id = stayService.createStay(StayRequestDTO.builder()
                .startAt(start).endAt(start.plusDays(2)).catIds(cats).arrivalTransferRequired(true)
                .build()).getStayId();
        var quote = stayService.previewFirstPrice(id, new StayQuoteRequestDTO(start, start.plusDays(2),
                1, null, null, true, false, false, StayQuoteRequestDTO.LitterMode.OMITTED,
                null, null, null, null));
        var litterChoices = Map.of(cats.iterator().next(), LitterChoice.OWN);
        var legacy = stayService.previewPendingPrice(id, new PendingPricePreviewRequestDTO(litterChoices));

        assertTrue(quote.transferRateUnavailable());
        assertTrue(legacy.transferRateUnavailable());
        assertEquals(quote.transferAmount(), legacy.transferSuggestedAmount());
        assertEquals(new BigDecimal("20"), legacy.suggestedAmount());
        assertEquals(quote.subtotal(), legacy.suggestedAmount());

        var decision = PricingDecisionRequestDTO.builder().agreedAmount(new BigDecimal("25"))
                .expectedPendingPriceVersion(legacy.version()).litterChoices(litterChoices).build();
        assertThrows(BadRequestException.class, () -> stayService.correctAgreedAmount(id, decision));
        assertTrue(stayService.getStay(id).isFirstPricePending());
        assertTrue(stayAgreedAmountCorrectionRepository.findAllByStayId(id).isEmpty());

        decision.setReason("Family agreed to a special price");
        var agreed = stayService.correctAgreedAmount(id, decision);
        assertEquals(new BigDecimal("25"), agreed.getAgreedAmount());
        assertEquals(legacy.suggestedAmount(), agreed.getSuggestedAmount());
        assertEquals(decision.getReason(), stayAgreedAmountCorrectionRepository.findAllByStayId(id).getFirst().getReason());
    }

    @Test
    void legacyLitterDescriptionDoesNotChangeTheCurrentFirstPriceQuote() {
        var fixture = createPricedStay(new BigDecimal("10"), null, true);
        UUID stayId = fixture.response().getStayId();
        UUID catId = fixture.response().getCatIds().iterator().next();
        Cat cat = catRepository.findById(catId).orElseThrow();
        cat.setLitterPreference(LitterPreference.OWN);
        cat.setLitterDetail("Bentonita");
        catRepository.saveAndFlush(cat);
        var legacyOwn = stayService.previewPendingPrice(stayId);
        var start = fixture.startAt();
        var quote = new StayQuoteRequestDTO(start, start.plusDays(2), 1, null, null,
                false, false, false, StayQuoteRequestDTO.LitterMode.OMITTED, null, null, null, null);
        var firstPriceBefore = stayService.previewFirstPrice(stayId, quote);
        cat.setLitterPreference(null);
        cat.setLitterBrand("Bentonita");
        catRepository.saveAndFlush(cat);
        var legacyUnknown = stayService.previewPendingPrice(stayId);
        var firstPriceAfter = stayService.previewFirstPrice(stayId, quote);
        assertEquals(LitterChoice.OWN, legacyOwn.litter().cats().getFirst().choice());
        assertNull(legacyUnknown.litter().cats().getFirst().choice());
        assertTrue(legacyOwn.suggestedAmount() != null);
        assertNull(legacyUnknown.suggestedAmount());
        assertEquals(firstPriceBefore.subtotal(), firstPriceAfter.subtotal());
        assertNull(stayService.getStay(stayId).getAgreedAmount());
        stayService.agreeFirstPrice(stayId, new StayQuoteCommitRequestDTO(quote, firstPriceAfter.version(),
                PricingDecisionRequestDTO.builder().agreedAmount(firstPriceAfter.total()).build()));
        var agreed = stayService.getStay(stayId).getAgreedAmount();
        cat.setLitterPreference(LitterPreference.OWN);
        cat.setLitterDetail("Bentonita");
        catRepository.saveAndFlush(cat);
        assertEquals(agreed, stayService.getStay(stayId).getAgreedAmount());
    }

    @Test
    void firstPendingConfirmationChecksCurrentRateAndCanAdjustLitterAfterCheckout() {
        var fixture = createPricedStay(new BigDecimal("10"), new BigDecimal("20"), true);
        UUID catId = fixture.response().getCatIds().iterator().next();
        UUID stayId = fixture.response().getStayId();
        var missingRate = stayService.previewPendingPrice(stayId);
        assertTrue(missingRate.litter().rateUnavailable());
        assertNull(missingRate.suggestedAmount());
        when(clock.instant()).thenReturn(Instant.parse("2027-08-05T12:00:00Z"));
        litterRates.configure(new BigDecimal("3"));
        var request = new PendingPricePreviewRequestDTO(Map.of(catId, LitterChoice.ONE));
        var old = stayService.previewPendingPrice(stayId, request);
        assertEquals(new BigDecimal("26"), old.suggestedAmount());
        litterRates.configure(new BigDecimal("5"));
        var decision = PricingDecisionRequestDTO.builder().agreedAmount(new BigDecimal("26"))
                .expectedPendingPriceVersion(old.version()).litterChoices(request.litterChoices()).build();
        assertThrows(StalePricingConfirmationException.class, () -> stayService.correctAgreedAmount(stayId, decision));

        var current = stayService.previewPendingPrice(stayId, request);
        decision.setExpectedPendingPriceVersion(current.version());
        decision.setAgreedAmount(new BigDecimal("30"));
        var confirmed = stayService.correctAgreedAmount(stayId, decision);
        assertFalse(confirmed.isPricePending());
        assertEquals(LitterChoice.ONE, confirmed.getLitter().cats().getFirst().choice());
        assertEquals(new BigDecimal("5"), confirmed.getLitter().ratePerKg());
        assertEquals(new BigDecimal("30"), confirmed.getAgreedAmount());
        var correction = stayAgreedAmountCorrectionRepository.findAllByStayId(stayId).getFirst();
        assertEquals(new BigDecimal("5"), correction.getLitterRatePerKg());
        assertEquals(catId + "=ONE", correction.getLitterChoices());
    }

    @Test
    void firstPendingPriceResolvesPreferencesAndKeepsManualAmountsAboveThePaymentFloor() {
        var fixture = createPricedStay(new BigDecimal("18000"), null, true);
        UUID stayId = fixture.response().getStayId();
        UUID catId = fixture.response().getCatIds().iterator().next();
        var stay = stayRepository.findById(stayId).orElseThrow();
        stay.setEndAt(stay.getStartAt().plusDays(4));
        stay.setArrivalTransferRequired(true);
        stay.setRetainedTransferRate(new BigDecimal("6000"));
        stayRepository.saveAndFlush(stay);
        jdbcTemplate.update("update transfer_rates set transfer_rate = 6000 where id = 1");
        litterRates.configure(new BigDecimal("4000"));

        var half = stayService.previewPendingPrice(stayId);
        assertEquals(new BigDecimal("86000"), half.suggestedAmount());
        var one = stayService.previewPendingPrice(stayId,
                new PendingPricePreviewRequestDTO(Map.of(catId, LitterChoice.ONE)));
        assertEquals(new BigDecimal("94000"), one.suggestedAmount());

        Cat cat = catRepository.findById(catId).orElseThrow();
        cat.setLitterPreference(LitterPreference.OWN);
        cat.setLitterDetail("Usa las de CatWorld");
        cat.setLitterBrand("Usa las de CatWorld");
        catRepository.saveAndFlush(cat);
        assertThrows(StalePricingConfirmationException.class, () -> stayService.correctAgreedAmount(stayId,
                PricingDecisionRequestDTO.builder().agreedAmount(new BigDecimal("86000"))
                        .expectedPendingPriceVersion(half.version()).build()));
        var own = stayService.previewPendingPrice(stayId);
        assertEquals(new BigDecimal("78000"), own.suggestedAmount());
        assertEquals(LitterChoice.OWN, own.litter().cats().getFirst().choice());

        cat.setLitterPreference(null);
        catRepository.saveAndFlush(cat);
        var unknown = stayService.previewPendingPrice(stayId);
        assertNull(unknown.suggestedAmount());
        assertNull(unknown.litter().cats().getFirst().choice());
        assertFalse(unknown.litter().rateUnavailable());

        stayService.registerPayment(stayId, PaymentRegistrationRequestDTO.builder()
                .amount(new BigDecimal("20000")).paymentDate(LocalDateTime.ofInstant(DECIDED_AT, clock.getZone()).toLocalDate())
                .build());
        assertThrows(ConflictException.class, () -> stayService.correctAgreedAmount(stayId,
                PricingDecisionRequestDTO.builder().agreedAmount(new BigDecimal("19999"))
                        .expectedPendingPriceVersion(unknown.version()).build()));
        var confirmed = stayService.correctAgreedAmount(stayId,
                PricingDecisionRequestDTO.builder().agreedAmount(new BigDecimal("79000"))
                        .expectedPendingPriceVersion(unknown.version()).build());
        assertEquals(new BigDecimal("79000"), confirmed.getAgreedAmount());
        assertEquals(new BigDecimal("20000"), confirmed.getTotalPaid());
        assertNull(confirmed.getLitter().cats().getFirst().choice());
    }

    @Test
    void firstPendingPricePrefersAnExplicitOwnChoiceAndKeepsTheSharedRate() {
        var fixture = createPricedStay(new BigDecimal("10"), null, true);
        UUID first = fixture.response().getCatIds().iterator().next();
        Cat cat = catRepository.findById(first).orElseThrow();
        UUID second = catRepository.saveAndFlush(Cat.builder()
                .name("Second litter cat").sex(Sex.FEMALE).birthDate(cat.getBirthDate())
                .lastRabiesDate(cat.getLastRabiesDate()).lastTripleFelineDate(cat.getLastTripleFelineDate())
                .litterBrand("Usa las de CatWorld").owner(cat.getOwner()).createdBy(fixture.actor()).build()).getId();
        var rate = nightlyReferenceRateRepository.findById(NightlyReferenceRateKey.TWO_CATS).orElseThrow();
        rate.setNightlyRate(new BigDecimal("10"));
        nightlyReferenceRateRepository.saveAndFlush(rate);
        litterRates.configure(new BigDecimal("4"));
        LocalDateTime start = fixture.startAt().plusDays(12);
        var overrides = Map.of(first, LitterChoice.OWN);
        var cats = Set.of(first, second);
        var creation = stayService.previewCreationPricing(StayCreationPricingPreviewRequestDTO.builder()
                .startAt(start).endAt(start.plusDays(2)).catIds(cats).litterChoices(overrides).build());
        UUID stayId = stayService.createStay(StayRequestDTO.builder()
                .startAt(start).endAt(start.plusDays(2)).catIds(cats).litterChoices(overrides)
                .confirmation(creation.getConfirmation()).pricingDecision(PricingDecisionRequestDTO.builder()
                        .pricePending(true).build()).build()).getStayId();
        var initial = stayService.previewPendingPrice(stayId);
        assertEquals(new BigDecimal("4"), initial.litter().subtotal());
        assertEquals(LitterChoice.OWN,
                initial.litter().cats().stream().filter(row -> row.catId().equals(first)).findFirst().orElseThrow().choice());

        litterRates.configure(new BigDecimal("9"));
        var confirmed = stayService.correctAgreedAmount(stayId, PricingDecisionRequestDTO.builder()
                .agreedAmount(initial.suggestedAmount()).expectedPendingPriceVersion(initial.version()).build());
        assertEquals(new BigDecimal("4"), confirmed.getLitter().ratePerKg());
        assertEquals(new BigDecimal("4"), confirmed.getLitter().subtotal());
        assertTrue(stayAgreedAmountCorrectionRepository.findAllByStayId(stayId).getFirst()
                .getLitterChoices().contains(first + "=OWN"));
    }

    @Test
    void retainedLitterSurvivesProfileAndTariffChangesAndRepricingCannotUndercutPayments() {
        var fixture = createPricedStay();
        UUID catId = fixture.response().getCatIds().iterator().next();
        UUID stayId = fixture.response().getStayId();
        Cat cat = catRepository.findById(catId).orElseThrow();
        cat.setLitterBrand("Usa las de CatWorld");
        catRepository.saveAndFlush(cat);
        litterRates.configure(new BigDecimal("5"));
        assertEquals(LitterChoice.OWN, stayService.getStay(stayId).getLitter().cats().getFirst().choice());

        LocalDateTime start = fixture.startAt();
        var useLitter = Map.of(catId, LitterChoice.ONE);
        var preview = stayService.previewDateChangePricing(stayId, StayDatePricingPreviewRequestDTO.builder()
                .startAt(start).endAt(start.plusDays(2)).litterChoices(useLitter).build());
        var add = StayUpdateDTO.builder().expectedEditRevision(stayService.getStay(stayId).getEditRevision())
                .startAt(start).endAt(start.plusDays(2)).litterChoices(useLitter)
                .confirmation(preview.getConfirmation()).pricingDecision(PricingDecisionRequestDTO.builder()
                        .agreedAmount(new BigDecimal("31")).reason("Whole-stay amount agreed with the tutor").build()).build();
        stayService.updateStay(stayId, add);
        litterRates.configure(new BigDecimal("9"));
        cat.setLitterBrand("Own brand");
        catRepository.saveAndFlush(cat);
        stayService.registerPayment(stayId, PaymentRegistrationRequestDTO.builder()
                .amount(new BigDecimal("28")).paymentDate(LocalDateTime.ofInstant(DECIDED_AT, clock.getZone()).toLocalDate())
                .build());

        assertEquals(new BigDecimal("5"), stayService.getStay(stayId).getLitter().ratePerKg());
        assertThrows(ConflictException.class,
                () -> stayService.updateStay(stayId, updateRequest(stayId, start, 1, new BigDecimal("15"), null)));
        assertEquals(new BigDecimal("31"), stayService.getStay(stayId).getAgreedAmount());
        assertEquals(new BigDecimal("10"), stayService.getStay(stayId).getLitter().subtotal());
        var filter = new SensitiveEconomicActivityFilter(null, null, null,
                SensitiveEconomicEventType.PRICING_OVERRIDE, null, null, stayId);
        var activity = (PricingOverrideActivityDTO) economicActivity.getActivity(filter, 0).items().getFirst();
        assertEquals(new BigDecimal("30"), activity.suggestedAmount());

        StayResponseDTO rescheduled = stayService.updateStay(stayId, StayUpdateDTO.builder()
                .expectedEditRevision(stayService.getStay(stayId).getEditRevision())
                .startAt(start).endAt(start.plusDays(3)).keepAgreedPrice(true).build());
        assertEquals(3L, rescheduled.getNumberOfNights());
        assertEquals(2L, rescheduled.getPricingNumberOfNights());
        assertEquals(new BigDecimal("10"), rescheduled.getLitter().subtotal());
        assertEquals(new BigDecimal("31"), rescheduled.getAgreedAmount());
        assertEquals(new BigDecimal("28"), rescheduled.getTotalPaid());
    }

    @Test
    void litterRateAllowsStaffReadAndAdministratorConfigurationAndClear() {
        var admin = createPersistenceFixture().actor();
        when(currentUserAccountService.getCurrentUserAccount()).thenReturn(admin);
        assertThrows(BadRequestException.class, () -> litterRates.configure(new BigDecimal("1.5")));
        assertNull(litterRates.get().litterRatePerKg());
        var rate = new BigDecimal("9999999999999999999");
        litterRates.configure(rate);
        var staff = UserAccount.builder().role(UserRole.STAFF).build();
        when(currentUserAccountService.getCurrentUserAccount()).thenReturn(staff);
        assertEquals(rate, litterRates.get().litterRatePerKg());
        assertThrows(ForbiddenException.class, litterRates::clear);
        assertThrows(ForbiddenException.class, () -> litterRates.configure(BigDecimal.ONE));
        when(currentUserAccountService.getCurrentUserAccount()).thenReturn(admin);
        litterRates.clear();
        assertNull(litterRates.get().litterRatePerKg());
    }

    @Test
    void pricingAndCorrectionEvidenceSurviveCancellationAndStayDeletion() {
        PricingFixture fixture = createPricedStay();
        UUID stayId = fixture.response().getStayId();

        stayService.updateStay(
                stayId,
                updateRequest(stayId, fixture.startAt(), 3, new BigDecimal("30"), null)
        );
        stayService.updateStay(
                stayId,
                updateRequest(
                        stayId, fixture.startAt(),
                        4,
                        new BigDecimal("35"),
                        "Client negotiated a whole-stay amount"
                )
        );
        stayService.correctAgreedAmount(
                stayId,
                PricingDecisionRequestDTO.builder()
                        .agreedAmount(new BigDecimal("40"))
                        .reason("Administrative agreement correction")
                        .build()
        );

        List<StayPricingDecision> decisions =
                stayPricingDecisionRepository.findAllByStayIdOrderByDecidedAtAsc(stayId);
        assertEquals(3, decisions.size());
        assertEquals(2, decisions.get(0).getNewNumberOfNights());
        assertEquals(new BigDecimal("20"), decisions.get(0).getNewAgreedAmount());
        assertEquals(2L, decisions.get(1).getPreviousNumberOfNights());
        assertEquals(3, decisions.get(1).getNewNumberOfNights());
        assertEquals(new BigDecimal("20"), decisions.get(1).getPreviousAgreedAmount());
        assertEquals(new BigDecimal("30"), decisions.get(1).getNewAgreedAmount());
        assertEquals(3L, decisions.get(2).getPreviousNumberOfNights());
        assertEquals(4, decisions.get(2).getNewNumberOfNights());
        assertEquals(new BigDecimal("30"), decisions.get(2).getPreviousAgreedAmount());
        assertEquals(new BigDecimal("35"), decisions.get(2).getNewAgreedAmount());
        assertEquals(
                "Client negotiated a whole-stay amount",
                decisions.get(2).getReason()
        );
        assertTrue(decisions.stream().allMatch(
                decision -> DECIDED_AT.equals(decision.getDecidedAt())
                        && fixture.actor().getId().equals(decision.getDecidedBy().getId())
                        && new BigDecimal("10")
                        .compareTo(decision.getRetainedNightlyRate()) == 0
        ));
        List<StayAgreedAmountCorrection> corrections =
                stayAgreedAmountCorrectionRepository.findAllByStayId(stayId);
        assertEquals(1, corrections.size());
        assertEquals(
                new BigDecimal("35"),
                corrections.get(0).getPreviousAgreedAmount()
        );
        assertEquals(
                new BigDecimal("40"),
                corrections.get(0).getNewAgreedAmount()
        );
        assertEquals(
                "Administrative agreement correction",
                corrections.get(0).getReason()
        );

        stayService.cancelStay(stayId);
        Stay cancelled = stayRepository.findById(stayId).orElseThrow();
        assertEquals(new BigDecimal("10"), cancelled.getRetainedNightlyRate());
        assertEquals(new BigDecimal("40"), cancelled.getAgreedAmount());
        assertEquals(3, stayPricingDecisionRepository
                .findAllByStayIdOrderByDecidedAtAsc(stayId)
                .size());
        assertEquals(1, stayAgreedAmountCorrectionRepository
                .findAllByStayId(stayId)
                .size());

        stayService.deleteStay(stayId);

        assertFalse(stayRepository.existsById(stayId));
        assertEquals(3, stayPricingDecisionRepository
                .findAllByStayIdOrderByDecidedAtAsc(stayId)
                .size());
        assertEquals(1, stayAgreedAmountCorrectionRepository
                .findAllByStayId(stayId)
                .size());
    }

    @Test
    void dateChangePreservesRetainedRateByDefaultAndAdoptsExplicitCurrentFallback() {
        PricingFixture retainedFixture = createPricedStay(
                new BigDecimal("20"), new BigDecimal("40"));
        PricingFixture currentFixture = createPricedStay(
                new BigDecimal("20"), new BigDecimal("40"));
        NightlyReferenceRate thirtyPlusRate = nightlyReferenceRateRepository
                .findById(NightlyReferenceRateKey.ONE_CAT_30_PLUS)
                .orElseThrow();
        thirtyPlusRate.setNightlyRate(null);
        nightlyReferenceRateRepository.saveAndFlush(thirtyPlusRate);
        NightlyReferenceRate fallbackRate = nightlyReferenceRateRepository
                .findById(NightlyReferenceRateKey.ONE_CAT_15_TO_29)
                .orElseThrow();
        fallbackRate.setNightlyRate(new BigDecimal("17"));
        nightlyReferenceRateRepository.saveAndFlush(fallbackRate);

        var retainedPreview = stayService.previewDateChangePricing(
                retainedFixture.response().getStayId(),
                StayDatePricingPreviewRequestDTO.builder()
                        .startAt(retainedFixture.startAt())
                        .endAt(retainedFixture.startAt().plusDays(40))
                        .build());
        stayService.updateStay(
                retainedFixture.response().getStayId(),
                StayUpdateDTO.builder()
                        .expectedEditRevision(retainedFixture.response().getEditRevision())
                        .startAt(retainedFixture.startAt())
                        .endAt(retainedFixture.startAt().plusDays(40))
                        .pricingDecision(PricingDecisionRequestDTO.builder()
                                .agreedAmount(new BigDecimal("800"))
                                .build())
                        .confirmation(retainedPreview.getConfirmation())
                        .build());

        Stay retainedStay = stayRepository
                .findById(retainedFixture.response().getStayId())
                .orElseThrow();
        assertEquals(0, retainedStay.getRetainedNightlyRate()
                .compareTo(new BigDecimal("20")));

        var currentPreview = stayService.previewDateChangePricing(
                currentFixture.response().getStayId(),
                StayDatePricingPreviewRequestDTO.builder()
                        .startAt(currentFixture.startAt())
                        .endAt(currentFixture.startAt().plusDays(40))
                        .selectedNightlyRate(new BigDecimal("17"))
                        .build());
        stayService.updateStay(
                currentFixture.response().getStayId(),
                StayUpdateDTO.builder()
                        .expectedEditRevision(currentFixture.response().getEditRevision())
                        .startAt(currentFixture.startAt())
                        .endAt(currentFixture.startAt().plusDays(40))
                        .pricingDecision(PricingDecisionRequestDTO.builder()
                                .agreedAmount(new BigDecimal("680"))
                                .build())
                        .confirmation(currentPreview.getConfirmation())
                        .build());

        Stay currentStay = stayRepository
                .findById(currentFixture.response().getStayId())
                .orElseThrow();
        assertEquals(0, currentStay.getRetainedNightlyRate()
                .compareTo(new BigDecimal("17")));
    }

    @Test
    void refreshedDateChangeKeepsTheNewlyPendingPrice() {
        PricingFixture fixture = createPricedStay();
        UUID stayId = fixture.response().getStayId();
        LocalDateTime start = fixture.startAt();
        LocalDateTime proposedEnd = start.plusDays(3);
        var originalUpdate = updateRequest(stayId, start, 3, new BigDecimal("30"), null);
        stayService.correctAgreedAmount(stayId, PricingDecisionRequestDTO.builder()
                .pricePending(true).reason("Agreement is provisional").build());

        assertThrows(StalePricingConfirmationException.class,
                () -> stayService.updateStay(stayId, originalUpdate));
        assertEquals(start.plusDays(2), stayRepository.findById(stayId).orElseThrow().getEndAt());

        var preview = stayService.previewDateChangePricing(stayId,
                StayDatePricingPreviewRequestDTO.builder().startAt(start).endAt(proposedEnd).build());
        var updated = stayService.updateStay(stayId, StayUpdateDTO.builder()
                .expectedEditRevision(stayService.getStay(stayId).getEditRevision())
                .startAt(start).endAt(proposedEnd).confirmation(preview.getConfirmation()).build());

        assertEquals(proposedEnd, updated.getEndAt());
        assertTrue(updated.isPricePending());
        assertNull(updated.getAgreedAmount());
        assertEquals(1, stayPricingDecisionRepository.findAllByStayIdOrderByDecidedAtAsc(stayId).size());
    }

    @Test
    void failedDecisionInsertRollsBackNightAndAgreementMutation() {
        PricingFixture fixture = createPricedStay();
        UUID stayId = fixture.response().getStayId();
        UserAccount missingAdmin = UserAccount.builder()
                .id(UUID.randomUUID())
                .username("missing-admin")
                .role(UserRole.ADMIN)
                .enabled(true)
                .build();
        when(currentUserAccountService.getCurrentUserAccount())
                .thenReturn(missingAdmin);

        assertThrows(
                RuntimeException.class,
                () -> stayService.updateStay(
                        stayId,
                        updateRequest(
                                stayId, fixture.startAt(),
                                3,
                                new BigDecimal("30"),
                                null
                        )
                )
        );

        Stay unchanged = stayRepository.findById(stayId).orElseThrow();
        assertEquals(fixture.startAt().plusDays(2), unchanged.getEndAt());
        assertEquals(new BigDecimal("20"), unchanged.getAgreedAmount());
        assertEquals(1, stayPricingDecisionRepository
                .findAllByStayIdOrderByDecidedAtAsc(stayId)
                .size());
    }

    @Test
    void legacyNullAgreementCorrectionIsRejectedWithoutPersistence() {
        PersistenceFixture fixture = createPersistenceFixture();
        Stay legacyStay = stay(fixture, null, null);
        legacyStay = stayRepository.saveAndFlush(legacyStay);
        when(currentUserAccountService.getCurrentUserAccount())
                .thenReturn(fixture.actor());

        UUID stayId = legacyStay.getId();

        assertThrows(
                ConflictException.class,
                () -> stayService.correctAgreedAmount(
                        stayId,
                        correctionRequest(
                                new BigDecimal("25"),
                                "Recorded inherited agreement"
                        )
                )
        );

        Stay unchanged = stayRepository.findById(stayId).orElseThrow();
        assertNull(unchanged.getAgreedAmount());
        assertTrue(stayAgreedAmountCorrectionRepository.findAllByStayId(stayId).isEmpty());
    }

    @Test
    void legacyDateEditPreservesAnUninitializedAgreement() {
        var fixture = createPricedStay(new BigDecimal("10"), null, true);
        UUID id = fixture.response().getStayId();
        Stay legacy = stayRepository.findById(id).orElseThrow();
        legacy.setPricePending(false);
        stayRepository.saveAndFlush(legacy);

        LocalDateTime start = fixture.startAt();
        var update = updateRequest(id, start, 3, new BigDecimal("30"), "Recorded inherited agreement");
        assertThrows(ConflictException.class, () -> stayService.updateStay(id, update));

        var saved = stayService.updateStay(id, StayUpdateDTO.builder().startAt(start).endAt(start.plusDays(3))
                .expectedEditRevision(stayService.getStay(id).getEditRevision())
                .keepAgreedPrice(true).build());
        assertEquals(start.plusDays(3), saved.getEndAt());
        assertNull(saved.getAgreedAmount());
        assertFalse(saved.isPricePending());
        assertTrue(stayPricingDecisionRepository.findAllByStayIdOrderByDecidedAtAsc(id).isEmpty());
    }

    @Test
    void numericNoOpLeavesManagedStayTimestampAndCorrectionHistoryUnchanged() {
        PricingFixture fixture = createPricedStay();
        UUID stayId = fixture.response().getStayId();
        Stay before = stayRepository.findById(stayId).orElseThrow();
        Instant updatedAt = before.getUpdatedAt();

        stayService.correctAgreedAmount(
                stayId,
                correctionRequest(new BigDecimal("20.0"), null)
        );

        Stay after = stayRepository.findById(stayId).orElseThrow();
        assertEquals(new BigDecimal("20"), after.getAgreedAmount());
        assertEquals(updatedAt, after.getUpdatedAt());
        assertEquals(
                0,
                stayAgreedAmountCorrectionRepository.findAllByStayId(stayId).size()
        );
    }

    @Test
    void failedCorrectionEventInsertRollsBackAgreementMutation() {
        PricingFixture fixture = createPricedStay();
        UUID stayId = fixture.response().getStayId();
        UserAccount missingAdmin = UserAccount.builder()
                .id(UUID.randomUUID())
                .username("missing-correction-admin")
                .role(UserRole.ADMIN)
                .enabled(true)
                .build();
        when(currentUserAccountService.getCurrentUserAccount())
                .thenReturn(missingAdmin);

        assertThrows(
                RuntimeException.class,
                () -> stayService.correctAgreedAmount(
                        stayId,
                        correctionRequest(
                                new BigDecimal("30"),
                                "Correction that must roll back"
                        )
                )
        );

        Stay unchanged = stayRepository.findById(stayId).orElseThrow();
        assertEquals(new BigDecimal("20"), unchanged.getAgreedAmount());
        assertEquals(
                0,
                stayAgreedAmountCorrectionRepository.findAllByStayId(stayId).size()
        );
    }

    @Test
    void concurrentCorrectionsFormAccurateSerializedChain() throws Exception {
        PricingFixture fixture = createPricedStay();
        UUID stayId = fixture.response().getStayId();
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService executor = Executors.newFixedThreadPool(2);

        try {
            Future<StayResponseDTO> correctionToThirty = executor.submit(() -> {
                ready.countDown();
                start.await();
                return stayService.correctAgreedAmount(
                        stayId,
                        correctionRequest(
                                new BigDecimal("30"),
                                "First competing correction"
                        )
                );
            });
            Future<StayResponseDTO> correctionToForty = executor.submit(() -> {
                ready.countDown();
                start.await();
                return stayService.correctAgreedAmount(
                        stayId,
                        correctionRequest(
                                new BigDecimal("40"),
                                "Second competing correction"
                        )
                );
            });

            assertTrue(ready.await(5, TimeUnit.SECONDS));
            start.countDown();
            correctionToThirty.get(10, TimeUnit.SECONDS);
            correctionToForty.get(10, TimeUnit.SECONDS);
        } finally {
            executor.shutdownNow();
        }

        List<StayAgreedAmountCorrection> corrections =
                stayAgreedAmountCorrectionRepository.findAllByStayId(stayId);
        assertEquals(2, corrections.size());
        StayAgreedAmountCorrection first = corrections.stream()
                .filter(correction -> new BigDecimal("20").compareTo(
                        correction.getPreviousAgreedAmount()) == 0)
                .findFirst()
                .orElseThrow();
        StayAgreedAmountCorrection second = corrections.stream()
                .filter(correction -> correction != first
                        && first.getNewAgreedAmount().compareTo(
                        correction.getPreviousAgreedAmount()) == 0)
                .findFirst()
                .orElseThrow();

        assertEquals(
                Set.of(new BigDecimal("30"), new BigDecimal("40")),
                Set.of(first.getNewAgreedAmount(), second.getNewAgreedAmount())
        );
        Stay finalStay = stayRepository.findById(stayId).orElseThrow();
        assertEquals(
                0,
                second.getNewAgreedAmount().compareTo(finalStay.getAgreedAmount())
        );
    }

    @Test
    void stayUpdateLookupDeclaresPessimisticWriteLock() throws Exception {
        Method lockedLookup = StayRepository.class.getMethod(
                "findByIdForUpdate",
                UUID.class
        );

        assertEquals(
                LockModeType.PESSIMISTIC_WRITE,
                lockedLookup.getAnnotation(Lock.class).value()
        );
    }

    @Test
    void directRepositoryWritesRejectFractionalMonetaryValues() {
        PersistenceFixture fixture = createPersistenceFixture();

        assertAll(
                () -> assertStayRejected(
                        fixture,
                        new BigDecimal("10.5"),
                        new BigDecimal("20")
                ),
                () -> assertStayRejected(
                        fixture,
                        new BigDecimal("10"),
                        new BigDecimal("20.5")
                ),
                () -> assertDecisionRejected(
                        fixture.actor(),
                        new BigDecimal("10.5"),
                        new BigDecimal("20"),
                        new BigDecimal("20")
                ),
                () -> assertDecisionRejected(
                        fixture.actor(),
                        new BigDecimal("10"),
                        new BigDecimal("20.5"),
                        new BigDecimal("20")
                ),
                () -> assertDecisionRejected(
                        fixture.actor(),
                        new BigDecimal("10"),
                        new BigDecimal("20"),
                        new BigDecimal("20.5")
                )
        );

        assertEquals(0, jdbcTemplate.queryForObject(
                "select count(*) from stays",
                Integer.class
        ));
        assertEquals(0, jdbcTemplate.queryForObject(
                "select count(*) from stay_pricing_decisions",
                Integer.class
        ));
    }

    @Test
    void directRepositoryWritesRejectInvalidMonetaryBoundsAndMissingDecisionAmount() {
        PersistenceFixture fixture = createPersistenceFixture();

        assertAll(
                () -> assertStayRejected(
                        fixture,
                        BigDecimal.ZERO,
                        new BigDecimal("20")
                ),
                () -> assertStayRejected(
                        fixture,
                        new BigDecimal("10"),
                        new BigDecimal("-1")
                ),
                () -> assertDecisionRejected(
                        fixture.actor(),
                        BigDecimal.ZERO,
                        new BigDecimal("20"),
                        new BigDecimal("20")
                ),
                () -> assertDecisionRejected(
                        fixture.actor(),
                        new BigDecimal("10"),
                        new BigDecimal("-1"),
                        new BigDecimal("20")
                ),
                () -> assertDecisionRejected(
                        fixture.actor(),
                        new BigDecimal("10"),
                        new BigDecimal("20"),
                        new BigDecimal("-1")
                ),
                () -> assertDecisionRejected(
                        fixture.actor(),
                        new BigDecimal("10"),
                        new BigDecimal("20"),
                        null
                )
        );
    }

    @Test
    void directRepositoryWritesRejectOverCapacityMonetaryValues() {
        PersistenceFixture fixture = createPersistenceFixture();
        BigDecimal overCapacity = new BigDecimal("10000000000000000000");

        assertAll(
                () -> assertStayRejected(
                        fixture,
                        overCapacity,
                        new BigDecimal("20")
                ),
                () -> assertStayRejected(
                        fixture,
                        new BigDecimal("10"),
                        overCapacity
                ),
                () -> assertDecisionRejected(
                        fixture.actor(),
                        overCapacity,
                        new BigDecimal("20"),
                        new BigDecimal("20")
                ),
                () -> assertDecisionRejected(
                        fixture.actor(),
                        new BigDecimal("10"),
                        overCapacity,
                        new BigDecimal("20")
                ),
                () -> assertDecisionRejected(
                        fixture.actor(),
                        new BigDecimal("10"),
                        new BigDecimal("20"),
                        overCapacity
                )
        );
    }

    @Test
    void directCorrectionWritesRejectInvalidImmutableEvidence() {
        PersistenceFixture fixture = createPersistenceFixture();
        BigDecimal overCapacity = new BigDecimal("10000000000000000000");

        assertAll(
                () -> assertCorrectionRejected(
                        fixture.actor(),
                        new BigDecimal("20.5"),
                        new BigDecimal("25"),
                        "Reason"
                ),
                () -> assertCorrectionRejected(
                        fixture.actor(),
                        new BigDecimal("20"),
                        new BigDecimal("25.5"),
                        "Reason"
                ),
                () -> assertCorrectionRejected(
                        fixture.actor(),
                        new BigDecimal("-1"),
                        new BigDecimal("25"),
                        "Reason"
                ),
                () -> assertCorrectionRejected(
                        fixture.actor(),
                        new BigDecimal("20"),
                        overCapacity,
                        "Reason"
                ),
                () -> assertCorrectionRejected(
                        fixture.actor(),
                        new BigDecimal("20"),
                        new BigDecimal("20"),
                        "No numerical change"
                ),
                () -> assertCorrectionRejected(
                        fixture.actor(),
                        null,
                        new BigDecimal("25"),
                        "   "
                )
        );
    }

    private void assertStayRejected(
            PersistenceFixture fixture,
            BigDecimal retainedNightlyRate,
            BigDecimal agreedAmount) {
        assertThrows(
                ConstraintViolationException.class,
                () -> stayRepository.saveAndFlush(stay(
                        fixture,
                        retainedNightlyRate,
                        agreedAmount
                ))
        );
    }

    private void assertDecisionRejected(
            UserAccount actor,
            BigDecimal retainedNightlyRate,
            BigDecimal previousAgreedAmount,
            BigDecimal newAgreedAmount) {
        assertThrows(
                ConstraintViolationException.class,
                () -> stayPricingDecisionRepository.saveAndFlush(decision(
                        actor,
                        retainedNightlyRate,
                        previousAgreedAmount,
                        newAgreedAmount
                ))
        );
    }

    private void assertCorrectionRejected(
            UserAccount actor,
            BigDecimal previousAgreedAmount,
            BigDecimal newAgreedAmount,
            String reason) {
        assertThrows(
                RuntimeException.class,
                () -> stayAgreedAmountCorrectionRepository.saveAndFlush(
                        StayAgreedAmountCorrection.builder()
                                .stayId(UUID.randomUUID())
                                .previousAgreedAmount(previousAgreedAmount)
                                .newAgreedAmount(newAgreedAmount)
                                .decidedBy(actor)
                                .decidedAt(DECIDED_AT)
                                .reason(reason)
                                .build()
                )
        );
    }

    private PersistenceFixture createPersistenceFixture() {
        UserAccount actor = userAccountRepository.saveAndFlush(UserAccount.builder()
                .username("direct-persistence-" + UUID.randomUUID())
                .passwordHash(passwordEncoder.encode("password"))
                .role(UserRole.ADMIN)
                .enabled(true)
                .build());
        Owner owner = ownerRepository.saveAndFlush(Owner.builder()
                .fullName("Direct Persistence Owner")
                .primaryPhone("555-0188")
                .createdBy(actor)
                .build());
        return new PersistenceFixture(actor, owner);
    }

    private Stay stay(
            PersistenceFixture fixture,
            BigDecimal retainedNightlyRate,
            BigDecimal agreedAmount) {
        LocalDateTime startAt = LocalDateTime.of(2027, 8, 1, 12, 0);
        return Stay.builder()
                .startAt(startAt)
                .endAt(startAt.plusDays(2))
                .retainedNightlyRate(retainedNightlyRate)
                .agreedAmount(agreedAmount)
                .owner(fixture.owner())
                .createdBy(fixture.actor())
                .build();
    }

    private StayPricingDecision decision(
            UserAccount actor,
            BigDecimal retainedNightlyRate,
            BigDecimal previousAgreedAmount,
            BigDecimal newAgreedAmount) {
        return StayPricingDecision.builder()
                .stayId(UUID.randomUUID())
                .retainedNightlyRate(retainedNightlyRate)
                .previousNumberOfNights(1L)
                .newNumberOfNights(2)
                .previousAgreedAmount(previousAgreedAmount)
                .newAgreedAmount(newAgreedAmount)
                .decidedBy(actor)
                .decidedAt(DECIDED_AT)
                .build();
    }

    private PricingFixture createPricedStay() {
        return createPricedStay(new BigDecimal("10"), new BigDecimal("20"));
    }

    private PricingFixture createPricedStay(
            BigDecimal retainedNightlyRate,
            BigDecimal agreedAmount) {
        return createPricedStay(retainedNightlyRate, agreedAmount, false);
    }

    private PricingFixture createPricedStay(BigDecimal retainedNightlyRate, BigDecimal agreedAmount, boolean pendingLitter) {
        UserAccount actor = userAccountRepository.saveAndFlush(UserAccount.builder()
                .username("pricing-admin-" + UUID.randomUUID())
                .passwordHash(passwordEncoder.encode("password"))
                .role(UserRole.ADMIN)
                .enabled(true)
                .build());
        Owner owner = ownerRepository.saveAndFlush(Owner.builder()
                .fullName("Pricing Owner")
                .primaryPhone("555-0177")
                .createdBy(actor)
                .build());
        LocalDateTime startAt = LocalDateTime.of(2027, 8, 1, 12, 0);
        Cat cat = catRepository.saveAndFlush(Cat.builder()
                .name("Milo")
                .litterBrand(pendingLitter ? "Usa las de CatWorld" : null)
                .birthDate(startAt.minusYears(3).toLocalDate())
                .sex(Sex.MALE)
                .owner(owner)
                .createdBy(actor)
                .lastRabiesDate(startAt.plusYears(1).toLocalDate())
                .lastTripleFelineDate(startAt.plusYears(1).toLocalDate())
                .createdBy(actor)
                .build());
        NightlyReferenceRate rate = nightlyReferenceRateRepository
                .findById(NightlyReferenceRateKey.ONE_CAT)
                .orElseThrow();
        rate.setNightlyRate(retainedNightlyRate);
        nightlyReferenceRateRepository.saveAndFlush(rate);
        when(currentUserAccountService.getCurrentUserAccount()).thenReturn(actor);

        Set<UUID> catIds = Set.of(cat.getId());
        var confirmation = stayService.previewCreationPricing(
                        StayCreationPricingPreviewRequestDTO.builder()
                                .startAt(startAt)
                                .endAt(startAt.plusDays(2))
                                .catIds(catIds)
                                .build())
                .getConfirmation();

        StayResponseDTO response = stayService.createStay(StayRequestDTO.builder()
                .startAt(startAt)
                .endAt(startAt.plusDays(2))
                .catIds(catIds)
                .pricingDecision(PricingDecisionRequestDTO.builder()
                        .agreedAmount(pendingLitter ? null : agreedAmount)
                        .pricePending(pendingLitter)
                        .build())
                .confirmation(confirmation)
                .build());

        return new PricingFixture(actor, startAt, response);
    }

    private StayUpdateDTO updateRequest(
            UUID stayId,
            LocalDateTime startAt,
            long nights,
            BigDecimal agreedAmount,
            String reason) {
        var confirmation = stayService.previewDateChangePricing(
                        stayId,
                        StayDatePricingPreviewRequestDTO.builder()
                                .startAt(startAt)
                                .endAt(startAt.plusDays(nights))
                                .build())
                .getConfirmation();
        return StayUpdateDTO.builder()
                .expectedEditRevision(stayService.getStay(stayId).getEditRevision())
                .startAt(startAt)
                .endAt(startAt.plusDays(nights))
                .pricingDecision(PricingDecisionRequestDTO.builder()
                        .agreedAmount(agreedAmount)
                        .reason(reason)
                        .build())
                .confirmation(confirmation)
                .build();
    }

    private PricingDecisionRequestDTO correctionRequest(
            BigDecimal agreedAmount,
            String reason) {
        return PricingDecisionRequestDTO.builder()
                .agreedAmount(agreedAmount)
                .reason(reason)
                .build();
    }

    private record PricingFixture(
            UserAccount actor,
            LocalDateTime startAt,
            StayResponseDTO response) {
    }

    private record PersistenceFixture(
            UserAccount actor,
            Owner owner) {
    }
}
