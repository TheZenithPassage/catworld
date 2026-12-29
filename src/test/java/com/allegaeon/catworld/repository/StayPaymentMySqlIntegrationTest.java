package com.allegaeon.catworld.repository;

import com.allegaeon.catworld.dto.MonthlyCollections;
import com.allegaeon.catworld.dto.PaymentEditRequestDTO;
import com.allegaeon.catworld.dto.PaymentRegistrationRequestDTO;
import com.allegaeon.catworld.dto.PricingDecisionRequestDTO;
import com.allegaeon.catworld.dto.StayRequestDTO;
import com.allegaeon.catworld.dto.StayUpdateDTO;
import com.allegaeon.catworld.exception.ConflictException;
import com.allegaeon.catworld.exception.ForbiddenException;
import com.allegaeon.catworld.exception.StayBookingConflictException;
import com.allegaeon.catworld.model.Cat;
import com.allegaeon.catworld.model.Owner;
import com.allegaeon.catworld.model.Sex;
import com.allegaeon.catworld.model.Stay;
import com.allegaeon.catworld.model.StayCat;
import com.allegaeon.catworld.model.StayStatus;
import com.allegaeon.catworld.model.StayPayment;
import com.allegaeon.catworld.model.StayPaymentEdit;
import com.allegaeon.catworld.model.UserAccount;
import com.allegaeon.catworld.model.UserRole;
import com.allegaeon.catworld.security.CurrentUserAccountService;
import com.allegaeon.catworld.service.MonthlyPaymentsService;
import com.allegaeon.catworld.service.StayService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.ZoneId;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Collections;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.when;

@EnabledIfEnvironmentVariable(
        named = "CATWORLD_NATIVE_MYSQL_URL",
        matches = ".+"
)
@SpringBootTest(properties = {
        "spring.datasource.driver-class-name=com.mysql.cj.jdbc.Driver",
        "spring.jpa.database-platform=org.hibernate.dialect.MySQLDialect",
        "spring.jpa.hibernate.ddl-auto=validate",
        "spring.flyway.enabled=true",
        "catworld.security.username=native-admin",
        "catworld.security.password=native-password",
        "catworld.security.cors-allowed-origins=http://localhost:4200"
})
class StayPaymentMySqlIntegrationTest {

    private static final Instant MUTATED_AT =
            Instant.parse("2026-07-30T12:00:00Z");

    @DynamicPropertySource
    static void nativeMySqlProperties(DynamicPropertyRegistry registry) {
        registry.add(
                "spring.datasource.url",
                () -> System.getenv("CATWORLD_NATIVE_MYSQL_URL")
        );
        registry.add(
                "spring.datasource.username",
                () -> System.getenv("CATWORLD_NATIVE_MYSQL_USERNAME")
        );
        registry.add(
                "spring.datasource.password",
                () -> System.getenv("CATWORLD_NATIVE_MYSQL_PASSWORD")
        );
    }

    @Autowired
    private StayService stayService;

    @Autowired
    private MonthlyPaymentsService monthlyPaymentsService;

    @Autowired
    private UserAccountRepository userAccountRepository;

    @Autowired
    private OwnerRepository ownerRepository;

    @Autowired
    private CatRepository catRepository;

    @Autowired
    private StayRepository stayRepository;

    @Autowired
    private StayCatRepository stayCatRepository;

    @Autowired
    private StayAgreedAmountCorrectionRepository correctionRepository;

    @Autowired
    private StayPaymentRepository stayPaymentRepository;

    @Autowired
    private StayPaymentEditRepository stayPaymentEditRepository;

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
        jdbcTemplate.update("delete from stay_payment_removals");
        jdbcTemplate.update("delete from stay_payment_annulments");
        jdbcTemplate.update("delete from stay_payment_edits");
        jdbcTemplate.update("delete from stay_payments");
        jdbcTemplate.update("delete from stay_agreed_amount_corrections");
        jdbcTemplate.update("delete from stay_pricing_decisions");
        jdbcTemplate.update("delete from sensitive_stay_context_cats");
        jdbcTemplate.update("delete from sensitive_stay_contexts");
        jdbcTemplate.update("delete from nightly_reference_rate_changes");
        jdbcTemplate.update("delete from stay_cat");
        jdbcTemplate.update("delete from stays");
        jdbcTemplate.update("delete from cats");
        jdbcTemplate.update("delete from vets");
        jdbcTemplate.update("delete from owners");
        jdbcTemplate.update("update nightly_reference_rates set nightly_rate = null");
        jdbcTemplate.update("delete from user_accounts");
        when(clock.instant()).thenReturn(MUTATED_AT);
    }

    @Test
    void mysqlSupportsPendingPricesWithExistingPayments() {
        Fixture fixture = createFixture(new BigDecimal("100"));
        UUID stayId = fixture.stay().getId();
        when(currentUserAccountService.getCurrentUserAccount()).thenReturn(fixture.actor());
        stayService.registerPayment(stayId, registration(new BigDecimal("30")));

        var pending = stayService.correctAgreedAmount(stayId, PricingDecisionRequestDTO.builder()
                .pricePending(true).reason("Original price was provisional").build());

        assertTrue(pending.isPricePending());
        assertNull(pending.getRemainingAmount());
        assertEquals(new BigDecimal("30"), pending.getTotalPaid());
        var corrections = correctionRepository.findAllByStayId(stayId);
        assertEquals(1, corrections.size());
        assertNull(corrections.getFirst().getNewAgreedAmount());
        var confirmed = stayService.correctAgreedAmount(stayId, PricingDecisionRequestDTO.builder()
                .agreedAmount(new BigDecimal("80")).reason("Price confirmed").build());
        assertFalse(confirmed.isPricePending());
        assertEquals(new BigDecimal("50"), confirmed.getRemainingAmount());
    }

    @Test
    void correctedDepositReopensOutstandingBalanceInTheRescheduledMonth() {
        BigDecimal originalAgreement = new BigDecimal("100000");
        BigDecimal originalDeposit = new BigDecimal("25000");
        BigDecimal correctedDeposit = new BigDecimal("20000");
        var fixture = createFixture(originalAgreement, LocalDateTime.of(2026, 8, 31, 12, 0));
        Stay stay = fixture.stay();
        UUID stayId = stay.getId();
        when(currentUserAccountService.getCurrentUserAccount()).thenReturn(fixture.actor());
        Cat cat = catRepository.saveAndFlush(Cat.builder().name("Mora").birthDate(LocalDate.of(2023, 5, 1))
                .sex(Sex.FEMALE).owner(stay.getOwner()).createdBy(fixture.actor()).build());
        stayCatRepository.saveAndFlush(StayCat.builder().stay(stay).cat(cat).build());
        var paid = stayService.registerPayment(stayId, registration(originalDeposit));
        var originalPayment = paid.getPayments().getFirst();
        assertEquals("75000", outstanding("2026-08", cat.getId()).knownTotal());

        var newArrival = stay.getStartAt().plusDays(1);
        var rescheduled = stayService.updateStay(stayId, StayUpdateDTO.builder().expectedEditRevision(paid.getEditRevision())
                .startAt(newArrival).endAt(stay.getEndAt()).keepAgreedPrice(true).build());
        assertEquals(1, rescheduled.getNumberOfNights());
        assertEquals(2, rescheduled.getPricingNumberOfNights());
        assertEquals(originalAgreement, rescheduled.getAgreedAmount());
        assertEquals(originalDeposit, rescheduled.getTotalPaid());
        assertTrue(outstanding("2026-08", cat.getId()).stays().items().isEmpty());
        assertEquals("75000", outstanding("2026-09", cat.getId()).knownTotal());

        stayService.correctAgreedAmount(stayId, PricingDecisionRequestDTO.builder().agreedAmount(originalDeposit)
                .reason("Family accepted the revised price").build());
        assertTrue(outstanding("2026-09", cat.getId()).stays().items().isEmpty());
        var receipt = monthlyPaymentsService.getReceipts("2026-07", "month", null, cat.getId(), 0)
                .payments().items().getFirst();
        assertEquals(originalPayment.getPaymentId(), receipt.id());
        assertEquals(originalPayment.getPaymentDate(), receipt.paymentDate());
        assertEquals("25000", receipt.amount());

        stayService.editPayment(receipt.stayId(), receipt.id(), PaymentEditRequestDTO.builder().amount(correctedDeposit)
                .reason("Deposit corrected against the receipt").build());
        var reloaded = stayService.getStay(stayId);
        assertEquals(originalDeposit, reloaded.getAgreedAmount());
        assertEquals(correctedDeposit, reloaded.getTotalPaid());
        assertEquals(new BigDecimal("5000"), reloaded.getRemainingAmount());
        assertEquals(1, reloaded.getPayments().size());

        var september = outstanding("2026-09", cat.getId());
        var row = september.stays().items().getFirst();
        assertEquals(stayId, row.stayId());
        assertEquals(newArrival, row.arrival());
        assertEquals("5000", row.remainingAmount());
        assertEquals("5000", september.knownTotal());
        assertTrue(outstanding("2026-08", cat.getId()).stays().items().isEmpty());

        var july = monthlyPaymentsService.getReceipts("2026-07", "month", null, cat.getId(), 0);
        assertEquals("20000", july.totalAmount());
        assertEquals(1, july.payments().totalElements());
        assertEquals(receipt.id(), july.payments().items().getFirst().id());
        assertEquals(receipt.paymentDate(), july.payments().items().getFirst().paymentDate());
        assertEquals("0", monthlyPaymentsService.getReceipts("2026-09", "month", null, cat.getId(), 0).totalAmount());

        var correction = correctionRepository.findAllByStayId(stayId).getFirst();
        assertEquals(originalAgreement, correction.getPreviousAgreedAmount());
        assertEquals(originalDeposit, correction.getNewAgreedAmount());
        var edit = stayPaymentEditRepository.findAllByStayIdOrderByEditedAtAsc(stayId).getFirst();
        assertEquals(receipt.id(), edit.getPaymentId());
        assertEquals(receipt.paymentDate(), edit.getPaymentDate());
        assertEquals(originalDeposit, edit.getPreviousAmount());
        assertEquals(correctedDeposit, edit.getNewAmount());
    }

    @Test
    void overlappingBookingAndRetryLeaveOnePendingReservationWithItsDeposit() throws Exception {
        UserAccount actor = createActor();
        Owner owner = createOwner(actor);
        LocalDateTime start = LocalDateTime.of(2026, 8, 1, 12, 0);
        Cat cat = catRepository.saveAndFlush(Cat.builder()
                .name("Native Booking Cat")
                .birthDate(start.toLocalDate().minusYears(3))
                .sex(Sex.FEMALE)
                .owner(owner)
                .createdBy(actor)
                .lastRabiesDate(start.toLocalDate().minusMonths(1))
                .lastTripleFelineDate(start.toLocalDate().minusMonths(1))
                .build());
        BigDecimal deposit = new BigDecimal("30");
        StayRequestDTO original = StayRequestDTO.builder()
                .startAt(start).endAt(start.plusDays(2)).catIds(Set.of(cat.getId()))
                .deposit(registration(deposit)).build();
        StayRequestDTO overlapping = StayRequestDTO.builder()
                .startAt(start.plusDays(1)).endAt(start.plusDays(3)).catIds(Set.of(cat.getId()))
                .deposit(registration(new BigDecimal("20"))).build();

        var firstBookingThread = new AtomicReference<Thread>();
        var firstBookingCheckedAvailability = new CountDownLatch(1);
        var releaseFirstBooking = new CountDownLatch(1);
        when(currentUserAccountService.getCurrentUserAccount()).thenAnswer(invocation -> {
            if (Thread.currentThread() == firstBookingThread.get()) {
                firstBookingCheckedAvailability.countDown();
                assertTrue(releaseFirstBooking.await(15, TimeUnit.SECONDS));
            }
            return actor;
        });

        UUID bookedStayId;
        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            var firstBooking = executor.submit(() -> {
                firstBookingThread.set(Thread.currentThread());
                return stayService.createStay(original);
            });
            assertTrue(firstBookingCheckedAvailability.await(5, TimeUnit.SECONDS));
            var competingBooking = executor.submit(() -> assertThrows(
                    StayBookingConflictException.class, () -> stayService.createStay(overlapping)));
            awaitCatLockWait();
            releaseFirstBooking.countDown();

            bookedStayId = firstBooking.get(10, TimeUnit.SECONDS).getStayId();
            assertEquals(cat.getName(), competingBooking.get(10, TimeUnit.SECONDS).getCatName());
        } finally {
            releaseFirstBooking.countDown();
            executor.shutdownNow();
        }

        // The operator repeats the original request after losing its response.
        assertThrows(StayBookingConflictException.class, () -> stayService.createStay(original));
        assertEquals(1, stayRepository.count());
        assertEquals(1, stayPaymentRepository.count());
        StayPayment storedDeposit = payments(bookedStayId).getFirst();
        assertEquals(deposit, storedDeposit.getAmount());
        assertEquals(original.getDeposit().getPaymentDate(), storedDeposit.getPaymentDate());
        var reloaded = stayService.getStay(bookedStayId);
        assertTrue(reloaded.isPricePending());
        assertEquals(deposit, reloaded.getTotalPaid());
        assertNull(reloaded.getRemainingAmount());
    }

    private void awaitCatLockWait() throws InterruptedException {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(8);
        while (System.nanoTime() < deadline) {
            Integer waits = jdbcTemplate.queryForObject("""
                    select count(*)
                    from performance_schema.data_lock_waits w
                    join performance_schema.data_locks l
                      on l.engine_lock_id = w.requesting_engine_lock_id
                    where l.object_schema = database() and l.object_name = 'cats'
                      and l.lock_type = 'RECORD'
                    """, Integer.class);
            if (waits != null && waits > 0) {
                return;
            }
            Thread.sleep(25);
        }
        throw new AssertionError("Expected the overlapping booking to wait for the cat row lock");
    }

    @Test
    void fullFlywaySchemaPreservesExactValuesAndRollsBackFailedAudit() {
        assertEquals(
                List.of("1", "2", "3", "4", "5", "6", "7", "8", "9", "10"),
                jdbcTemplate.queryForList(
                        """
                        select version
                        from flyway_schema_history
                        where success = 1 and cast(version as unsigned) <= 10
                        order by installed_rank
                        limit 10
                        """,
                        String.class
                )
        );
        assertEquals(
                "decimal",
                jdbcTemplate.queryForObject(
                        """
                        select data_type
                        from information_schema.columns
                        where table_schema = database()
                          and table_name = 'stay_payments'
                          and column_name = 'amount'
                        """,
                        String.class
                )
        );
        assertEquals(
                19,
                jdbcTemplate.queryForObject(
                        """
                        select numeric_precision
                        from information_schema.columns
                        where table_schema = database()
                          and table_name = 'stay_payments'
                          and column_name = 'amount'
                        """,
                        Integer.class
                )
        );
        assertEquals(
                0,
                jdbcTemplate.queryForObject(
                        """
                        select numeric_scale
                        from information_schema.columns
                        where table_schema = database()
                          and table_name = 'stay_payments'
                          and column_name = 'amount'
                        """,
                        Integer.class
                )
        );

        Fixture fixture = createFixture(new BigDecimal("100"));
        when(currentUserAccountService.getCurrentUserAccount())
                .thenReturn(fixture.actor());
        stayService.registerPayment(
                fixture.stay().getId(),
                registration(new BigDecimal("40"))
        );
        StayPayment payment = payments(fixture.stay().getId()).get(0);
        stayService.editPayment(
                fixture.stay().getId(),
                payment.getId(),
                PaymentEditRequestDTO.builder()
                        .amount(new BigDecimal("45"))
                        .reason("Native exact edit")
                        .build()
        );

        StayPayment exactPayment = payments(fixture.stay().getId()).get(0);
        StayPaymentEdit exactEdit =
                stayPaymentEditRepository
                        .findAllByStayIdOrderByEditedAtAsc(
                                fixture.stay().getId()
                        )
                        .get(0);
        assertEquals(new BigDecimal("45"), exactPayment.getAmount());
        assertEquals(0, exactPayment.getAmount().scale());
        assertEquals(new BigDecimal("40"), exactEdit.getPreviousAmount());
        assertEquals(new BigDecimal("45"), exactEdit.getNewAmount());
        assertEquals(0, exactEdit.getPreviousAmount().scale());
        assertEquals(0, exactEdit.getNewAmount().scale());

        when(currentUserAccountService.getCurrentUserAccount())
                .thenReturn(missingAdmin());
        assertThrows(
                RuntimeException.class,
                () -> stayService.editPayment(
                        fixture.stay().getId(),
                        payment.getId(),
                        PaymentEditRequestDTO.builder()
                                .amount(new BigDecimal("50"))
                                .reason("Native rollback proof")
                                .build()
                )
        );

        assertEquals(
                new BigDecimal("45"),
                jdbcTemplate.queryForObject(
                        "select amount from stay_payments",
                        BigDecimal.class
                )
        );
        assertEquals(1, stayPaymentEditRepository.count());
    }

    @Test
    void concurrentRegistrationsSerializeAtTheSharedStayLock() throws Exception {
        Fixture fixture = createFixture(new BigDecimal("100"));
        when(currentUserAccountService.getCurrentUserAccount())
                .thenReturn(fixture.actor());
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService executor = Executors.newFixedThreadPool(2);

        try {
            Future<String> first = registrationTask(
                    executor,
                    fixture.stay().getId(),
                    ready,
                    start
            );
            Future<String> second = registrationTask(
                    executor,
                    fixture.stay().getId(),
                    ready,
                    start
            );
            assertTrue(ready.await(5, TimeUnit.SECONDS));
            start.countDown();

            List<String> outcomes = List.of(
                    futureOutcome(first),
                    futureOutcome(second)
            );
            assertEquals(1, Collections.frequency(outcomes, "committed"));
            assertEquals(1, Collections.frequency(outcomes, "conflict"));
        } finally {
            executor.shutdownNow();
        }

        assertEquals(
                new BigDecimal("70"),
                stayPaymentRepository.sumActiveAmountByStayId(
                        fixture.stay().getId()
                )
        );
        assertEquals(1, payments(fixture.stay().getId()).size());
    }

    @Test
    void paymentHoldingStayLockForcesDownwardCorrectionToSeeCommittedTotal()
            throws Exception {
        Fixture fixture = createFixture(new BigDecimal("100"));
        AtomicReference<Thread> paymentThread = new AtomicReference<>();
        AtomicReference<Thread> correctionThread = new AtomicReference<>();
        CountDownLatch paymentReachedPostLockAuthorization =
                new CountDownLatch(1);
        CountDownLatch releasePaymentAuthorization = new CountDownLatch(1);
        CountDownLatch correctionInvoked = new CountDownLatch(1);
        CountDownLatch correctionReachedPostLockAuthorization =
                new CountDownLatch(1);
        ExecutorService executor = Executors.newFixedThreadPool(2);
        when(currentUserAccountService.getCurrentUserAccount())
                .thenAnswer(invocation -> {
                    Thread current = Thread.currentThread();
                    if (current == paymentThread.get()) {
                        paymentReachedPostLockAuthorization.countDown();
                        await(releasePaymentAuthorization);
                    }
                    if (current == correctionThread.get()) {
                        correctionReachedPostLockAuthorization.countDown();
                    }
                    return fixture.actor();
                });

        try {
            Future<String> payment = executor.submit(() -> {
                paymentThread.set(Thread.currentThread());
                stayService.registerPayment(
                        fixture.stay().getId(),
                        registration(new BigDecimal("60"))
                );
                return "committed";
            });
            assertTrue(paymentReachedPostLockAuthorization.await(
                    5,
                    TimeUnit.SECONDS
            ));

            Future<String> correction = executor.submit(() -> {
                correctionThread.set(Thread.currentThread());
                correctionInvoked.countDown();
                try {
                    stayService.correctAgreedAmount(
                            fixture.stay().getId(),
                            PricingDecisionRequestDTO.builder()
                                    .agreedAmount(new BigDecimal("50"))
                                    .reason("Contending downward correction")
                                    .build()
                    );
                    return "committed";
                } catch (ConflictException exception) {
                    return "conflict";
                }
            });
            assertTrue(correctionInvoked.await(5, TimeUnit.SECONDS));
            assertFalse(
                    correctionReachedPostLockAuthorization.await(
                            1,
                            TimeUnit.SECONDS
                    ),
                    "Correction reached authorization while payment held the stay lock"
            );
            releasePaymentAuthorization.countDown();

            assertEquals("committed", payment.get(10, TimeUnit.SECONDS));
            assertTrue(correctionReachedPostLockAuthorization.await(
                    5,
                    TimeUnit.SECONDS
            ));
            assertEquals("conflict", correction.get(10, TimeUnit.SECONDS));
        } finally {
            releasePaymentAuthorization.countDown();
            executor.shutdownNow();
        }

        assertEquals(
                new BigDecimal("100"),
                stayRepository.findById(fixture.stay().getId())
                        .orElseThrow()
                        .getAgreedAmount()
        );
        assertEquals(
                new BigDecimal("60"),
                stayPaymentRepository.sumActiveAmountByStayId(
                        fixture.stay().getId()
                )
        );
    }

    @Test
    void staffPaymentWaitingForTheStayLockUsesTheTimeAtAuthorization() throws Exception {
        Fixture fixture = createFixture(new BigDecimal("100"));
        UserAccount staff = userAccountRepository.save(UserAccount.builder()
                .username("native-scheduled-staff").role(UserRole.STAFF).passwordHash("unused").build());
        Stay stay = fixture.stay();
        stay.setStartAt(LocalDateTime.of(2026, 7, 30, 6, 0));
        stay.setEndAt(LocalDateTime.of(2026, 7, 30, 9, 0));
        stayRepository.saveAndFlush(stay);
        var now = new AtomicReference<>(MUTATED_AT.minusSeconds(1));
        when(clock.instant()).thenAnswer(invocation -> now.get());
        var adminThread = new AtomicReference<Thread>();
        var adminHasLock = new CountDownLatch(1);
        var releaseAdmin = new CountDownLatch(1);
        var paymentStarted = new CountDownLatch(1);
        var paymentHasLock = new CountDownLatch(1);
        when(currentUserAccountService.getCurrentUserAccount()).thenAnswer(invocation -> {
            if (Thread.currentThread() == adminThread.get()) {
                adminHasLock.countDown();
                await(releaseAdmin);
                return fixture.actor();
            }
            paymentHasLock.countDown();
            return staff;
        });

        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            var adminPayment = executor.submit(() -> {
                adminThread.set(Thread.currentThread());
                return stayService.registerPayment(stay.getId(), registration(BigDecimal.TEN));
            });
            assertTrue(adminHasLock.await(5, TimeUnit.SECONDS));
            var payment = executor.submit(() -> {
                paymentStarted.countDown();
                assertThrows(ForbiddenException.class, () -> stayService.registerPayment(stay.getId(),
                        registration(BigDecimal.TEN)));
            });
            assertTrue(paymentStarted.await(5, TimeUnit.SECONDS));
            assertFalse(paymentHasLock.await(250, TimeUnit.MILLISECONDS));
            now.set(MUTATED_AT);
            releaseAdmin.countDown();
            assertEquals(StayStatus.CHECKED_OUT, adminPayment.get(10, TimeUnit.SECONDS).getStatus());
            payment.get(10, TimeUnit.SECONDS);
        } finally {
            releaseAdmin.countDown();
            executor.shutdownNow();
        }

        assertEquals(1, payments(stay.getId()).size());
    }

    private Future<String> registrationTask(
            ExecutorService executor,
            UUID stayId,
            CountDownLatch ready,
            CountDownLatch start) {
        return executor.submit(() -> {
            ready.countDown();
            await(start);
            try {
                stayService.registerPayment(
                        stayId,
                        registration(new BigDecimal("70"))
                );
                return "committed";
            } catch (ConflictException exception) {
                return "conflict";
            }
        });
    }

    private String futureOutcome(Future<String> future) throws Exception {
        try {
            return future.get(10, TimeUnit.SECONDS);
        } catch (ExecutionException exception) {
            assertInstanceOf(RuntimeException.class, exception.getCause());
            throw exception;
        }
    }

    private void await(CountDownLatch latch) {
        try {
            if (!latch.await(5, TimeUnit.SECONDS)) {
                throw new IllegalStateException("Timed out awaiting race gate");
            }
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Race gate interrupted", exception);
        }
    }

    private Fixture createFixture(BigDecimal agreedAmount) {
        return createFixture(agreedAmount, LocalDateTime.of(2026, 8, 1, 12, 0));
    }

    private Fixture createFixture(BigDecimal agreedAmount, LocalDateTime startAt) {
        UserAccount actor = createActor();
        Owner owner = createOwner(actor);
        Stay stay = stayRepository.saveAndFlush(
                Stay.builder()
                        .startAt(startAt)
                        .endAt(startAt.plusDays(2))
                        .retainedNightlyRate(new BigDecimal("50"))
                        .agreedAmount(agreedAmount)
                        .owner(owner)
                        .createdBy(actor)
                        .build()
        );
        return new Fixture(actor, stay);
    }

    private UserAccount createActor() {
        return userAccountRepository.saveAndFlush(
                UserAccount.builder()
                        .username("native-payment-admin-" + UUID.randomUUID())
                        .passwordHash(passwordEncoder.encode("password"))
                        .role(UserRole.ADMIN)
                        .enabled(true)
                        .build()
        );
    }

    private Owner createOwner(UserAccount actor) {
        return ownerRepository.saveAndFlush(
                Owner.builder()
                        .fullName("Native Payment Owner")
                        .primaryPhone("555-0197")
                        .createdBy(actor)
                        .build()
        );
    }

    private PaymentRegistrationRequestDTO registration(BigDecimal amount) {
        return PaymentRegistrationRequestDTO.builder()
                .amount(amount)
                .paymentDate(LocalDate.of(2026, 7, 30))
                .build();
    }

    private MonthlyCollections outstanding(String month, UUID catId) {
        return monthlyPaymentsService.getCollections(month, "month", false, null, catId, 0);
    }

    private List<StayPayment> payments(UUID stayId) {
        return stayPaymentRepository
                .findAllByStay_IdOrderByCreatedAtAscIdAsc(stayId);
    }

    private UserAccount missingAdmin() {
        return UserAccount.builder()
                .id(UUID.randomUUID())
                .username("missing-native-admin")
                .role(UserRole.ADMIN)
                .enabled(true)
                .build();
    }

    private record Fixture(UserAccount actor, Stay stay) {
    }
}
