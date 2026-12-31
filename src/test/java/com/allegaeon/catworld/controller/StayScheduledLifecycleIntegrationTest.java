package com.allegaeon.catworld.controller;

import com.allegaeon.catworld.model.Cat;
import com.allegaeon.catworld.model.Owner;
import com.allegaeon.catworld.model.Sex;
import com.allegaeon.catworld.model.Stay;
import com.allegaeon.catworld.model.StayActualMovement;
import com.allegaeon.catworld.model.StayActualMovementId;
import com.allegaeon.catworld.model.StayCat;
import com.allegaeon.catworld.model.StayMovementType;
import com.allegaeon.catworld.model.StayStatus;
import com.allegaeon.catworld.model.TransferRate;
import com.allegaeon.catworld.model.UserAccount;
import com.allegaeon.catworld.model.UserRole;
import com.jayway.jsonpath.JsonPath;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = "spring.datasource.url=jdbc:h2:mem:scheduled_lifecycle;MODE=MySQL")
@ActiveProfiles("test")
@AutoConfigureMockMvc
@Import(StayScheduledLifecycleIntegrationTest.FixedBusinessClock.class)
@Transactional(isolation = Isolation.READ_COMMITTED)
class StayScheduledLifecycleIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired EntityManager entityManager;
    @Autowired MutableBusinessClock clock;

    private UserAccount admin;
    private UserAccount staff;
    private Cat cat;
    private UUID stayId;

    @BeforeEach
    void saveFixtures() {
        clock.zone = ZoneId.of("America/Argentina/Buenos_Aires");
        clock.current = Instant.parse("2030-06-01T22:59:59Z");
        admin = saveUser("schedule-admin", UserRole.ADMIN);
        staff = saveUser("schedule-staff", UserRole.STAFF);
        var owner = Owner.builder().fullName("Movement Owner").primaryPhone("5550100").createdBy(admin).build();
        entityManager.persist(owner);
        cat = Cat.builder().name("Menta").birthDate(LocalDate.of(2024, 1, 1))
                .sex(Sex.FEMALE).owner(owner).createdBy(admin)
                .lastRabiesDate(LocalDate.of(2030, 1, 1)).lastTripleFelineDate(LocalDate.of(2030, 1, 1)).build();
        entityManager.persist(cat);
        stayId = saveStay("2030-06-01T20:00", "2030-06-01T22:45", cat).getId();
        flushAndClear();
    }

    @Test
    void startsAndClosesAtTheScheduledTimesAndKeepsCalendarAndDetailInSync() throws Exception {
        detail(stayId, "RESERVED", true, true)
                .andExpect(header().string(StayController.STAYS_REFRESH_HEADER, "1000"));
        calendar().andExpect(header().string(StayController.STAYS_REFRESH_HEADER, "1000"))
                .andExpect(jsonPath("$[0].status").value("RESERVED"));
        mvc.perform(get("/api/stays/{id}", stayId).with(user(staff.getUsername()).roles("STAFF")))
                .andExpect(status().isOk())
                .andExpect(header().string(StayController.STAYS_REFRESH_HEADER, "1000"));
        clock.current = Instant.parse("2030-06-01T23:00:00Z");
        detail(stayId, "CHECKED_IN", true, false);
        mvc.perform(patch("/api/stays/{id}/cancel", stayId).with(user(admin.getUsername()).roles("ADMIN")))
                .andExpect(status().isConflict())
                .andExpect(content().string("Only a reserved stay can be cancelled"));
        clock.current = Instant.parse("2030-06-02T01:44:59Z");
        edit(stayId, "2030-06-01T20:00", "2030-06-01T22:45")
                .andExpect(status().isOk()).andExpect(jsonPath("$.notes").value("Carrier by the door"));

        clock.current = Instant.parse("2030-06-02T01:45:00Z");
        detail(stayId, "CHECKED_OUT", false, false)
                .andExpect(header().doesNotExist(StayController.STAYS_REFRESH_HEADER))
                .andExpect(jsonPath("$.actualMovements.arrival").doesNotExist())
                .andExpect(jsonPath("$.actualMovements.departure").doesNotExist());
        calendar().andExpect(header().doesNotExist(StayController.STAYS_REFRESH_HEADER))
                .andExpect(jsonPath("$[0].status").value("CHECKED_OUT"));
        mvc.perform(get("/api/stays/{id}", stayId).with(user(staff.getUsername()).roles("STAFF")))
                .andExpect(status().isOk())
                .andExpect(header().doesNotExist(StayController.STAYS_REFRESH_HEADER));
        edit(stayId, "2030-06-01T20:00", "2030-06-01T23:00")
                .andExpect(status().isConflict())
                .andExpect(content().string("Closed stays cannot be modified"));
        book("2030-06-01T22:44", "2030-06-02T09:00").andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("STAY_DATES_OVERLAP"))
                .andExpect(jsonPath("$.catName").value(cat.getName()));
        book("2030-06-01T22:45", "2030-06-02T09:00").andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("CHECKED_IN"));

        clock.current = Instant.parse("2030-12-01T12:00:00Z");
        payment(stayId, staff).andExpect(status().isForbidden());
        payment(stayId, admin).andExpect(status().isCreated())
                .andExpect(jsonPath("$.remainingAmount").value("400"));
        assertEquals(0L, entityManager.createQuery("select count(m) from StayActualMovement m", Long.class)
                .getSingleResult());
    }

    @Test
    void overviewSchedulesArrivalsAndDeparturesEvenWhenFilteredOut() throws Exception {
        overview("CHECKED_IN")
                .andExpect(jsonPath("$.items").isEmpty())
                .andExpect(header().string(StayController.STAYS_REFRESH_HEADER, "1000"));
        overview("RESERVED")
                .andExpect(jsonPath("$.items[0].id").value(stayId.toString()))
                .andExpect(header().string(StayController.STAYS_REFRESH_HEADER, "1000"));
        overview("CHECKED_OUT")
                .andExpect(jsonPath("$.items").isEmpty())
                .andExpect(header().string(StayController.STAYS_REFRESH_HEADER, "9901000"));
        mvc.perform(get("/api/stays/overview").with(user(staff.getUsername()).roles("STAFF"))
                        .param("status", "CHECKED_IN").param("catId", UUID.randomUUID().toString()))
                .andExpect(status().isOk())
                .andExpect(header().doesNotExist(StayController.STAYS_REFRESH_HEADER));

        clock.current = Instant.parse("2030-06-01T23:00:00Z");
        overview("RESERVED")
                .andExpect(jsonPath("$.items").isEmpty())
                .andExpect(header().doesNotExist(StayController.STAYS_REFRESH_HEADER));
        overview("CHECKED_IN")
                .andExpect(jsonPath("$.items[0].id").value(stayId.toString()))
                .andExpect(header().string(StayController.STAYS_REFRESH_HEADER, "9900000"));

        clock.current = Instant.parse("2030-06-02T01:45:00Z");
        overview("CHECKED_OUT")
                .andExpect(jsonPath("$.items[0].id").value(stayId.toString()))
                .andExpect(header().doesNotExist(StayController.STAYS_REFRESH_HEADER));
    }

    private ResultActions overview(String stayStatus) throws Exception {
        return mvc.perform(get("/api/stays/overview").with(user(staff.getUsername()).roles("STAFF"))
                        .param("status", stayStatus).param("catId", cat.getId().toString()))
                .andExpect(status().isOk());
    }

    @Test
    void rejectsAnOutdatedScheduleIncludingAVaccineOverrideRetry() throws Exception {
        entityManager.find(Cat.class, cat.getId()).setLastRabiesDate(null);
        Stay pending = entityManager.find(Stay.class, stayId);
        pending.setAgreedAmount(null);
        pending.setPricePending(true);
        flushAndClear();
        String oldRevision = editRevision(stayId);
        String originalDraft = """
                {"startAt":"2030-06-01T20:00","endAt":"2030-06-01T23:00",
                 "notes":"Draft note","keepAgreedPrice":true,"expectedEditRevision":"%s",
                 "overrideVaccineConflicts":%s}
                """;
        edit(stayId, originalDraft.formatted(oldRevision, false)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("VACCINE_VALIDITY_CONFLICT"));

        edit(stayId, "2030-06-01T20:00", "2030-06-01T22:30").andExpect(status().isOk());
        flushAndClear();
        edit(stayId, originalDraft.formatted(oldRevision, true)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("STAY_EDIT_STALE"));
        edit(stayId, """
                {"startAt":"2030-06-01T20:00","endAt":"2030-06-01T22:45","notes":"Notes only",
                 "keepAgreedPrice":true,"expectedEditRevision":"%s"}
                """.formatted(oldRevision)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("STAY_EDIT_STALE"));
        edit(stayId, """
                {"startAt":"2030-06-01T20:00","endAt":"2030-06-01T22:45","notes":"Old editor"}
                """).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("STAY_EDIT_STALE"));

        mvc.perform(get("/api/stays/{id}", stayId).with(user(staff.getUsername()).roles("STAFF")))
                .andExpect(jsonPath("$.endAt").value("2030-06-01T22:30:00"))
                .andExpect(jsonPath("$.notes").value("Carrier by the door"));
        edit(stayId, originalDraft.formatted(editRevision(stayId), false)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("VACCINE_VALIDITY_CONFLICT"));
    }

    @Test
    void disablingTheLastTransferClearsTheWaiverAndInvalidatesAnOlderDraft() throws Exception {
        Stay stay = entityManager.find(Stay.class, stayId);
        stay.setDepartureTransferRequired(true);
        stay.setTransferWaived(true);
        flushAndClear();
        String oldRevision = editRevision(stayId);
        String transferDraft = """
                {"startAt":"2030-06-01T20:00","endAt":"2030-06-01T22:45",
                 "keepAgreedPrice":true,"expectedEditRevision":"%s","departureTransferRequired":%s}
                """;
        edit(stayId, transferDraft.formatted(oldRevision, false)).andExpect(status().isOk())
                .andExpect(jsonPath("$.departureTransferRequired").value(false))
                .andExpect(jsonPath("$.transferWaived").value(false));
        flushAndClear();
        edit(stayId, transferDraft.formatted(oldRevision, true)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("STAY_EDIT_STALE"));
        edit(stayId, transferDraft.formatted(editRevision(stayId), true)).andExpect(status().isOk())
                .andExpect(jsonPath("$.departureTransferRequired").value(true))
                .andExpect(jsonPath("$.transferWaived").value(false))
                .andExpect(jsonPath("$.agreedAmount").value("500"));
    }

    @Test
    void reselectingTheSameTransferAppliesTheCurrentRateAndItsAuthorization() throws Exception {
        entityManager.find(Stay.class, stayId).setArrivalTransferRequired(true);
        entityManager.persist(TransferRate.builder().id(1L).transferRate(new BigDecimal("50")).build());
        flushAndClear();
        String currentDraft = """
                {"startAt":"2030-06-01T20:00","endAt":"2030-06-01T22:45",
                 "keepAgreedPrice":true,"arrivalTransferRequired":true,
                 "expectedEditRevision":"%s","restartTransferSelection":%s}
                """;

        edit(stayId, staff, currentDraft.formatted(editRevision(stayId), false)).andExpect(status().isOk())
                .andExpect(jsonPath("$.retainedTransferRate").doesNotExist());
        flushAndClear();
        String restartedDraft = currentDraft.formatted(editRevision(stayId), true);
        edit(stayId, staff, restartedDraft).andExpect(status().isForbidden());
        flushAndClear();
        edit(stayId, restartedDraft).andExpect(status().isOk())
                .andExpect(jsonPath("$.retainedTransferRate").value("50"))
                .andExpect(jsonPath("$.transferSuggestedAmount").value("0"))
                .andExpect(jsonPath("$.agreedAmount").value("500"));
        flushAndClear();
        entityManager.find(TransferRate.class, 1L).setTransferRate(null);
        flushAndClear();

        edit(stayId, staff, """
                {"startAt":"2030-06-01T20:00","endAt":"2030-06-01T22:45",
                 "keepAgreedPrice":true,"arrivalTransferRequired":false,
                 "departureTransferRequired":true,"expectedEditRevision":"%s"}
                """.formatted(editRevision(stayId))).andExpect(status().isOk())
                .andExpect(jsonPath("$.retainedTransferRate").value("50"));
        flushAndClear();
        edit(stayId, """
                {"startAt":"2030-06-01T20:00","endAt":"2030-06-01T22:45",
                 "keepAgreedPrice":true,"departureTransferRequired":true,
                 "expectedEditRevision":"%s","restartTransferSelection":true}
                """.formatted(editRevision(stayId))).andExpect(status().isOk())
                .andExpect(jsonPath("$.retainedTransferRate").doesNotExist())
                .andExpect(jsonPath("$.departureTransferRequired").value(true))
                .andExpect(jsonPath("$.transferSuggestedAmount").value("0"))
                .andExpect(jsonPath("$.agreedAmount").value("500"));
    }

    @Test
    void repeatedBusinessHourDoesNotRestoreEditOrStaffPaymentPermissions() throws Exception {
        Stay stay = entityManager.find(Stay.class, stayId);
        stay.setStartAt(LocalDateTime.parse("2026-10-24T11:00"));
        stay.setEndAt(LocalDateTime.parse("2026-10-25T02:30"));
        flushAndClear();
        clock.zone = ZoneId.of("Europe/Madrid");
        clock.current = Instant.parse("2026-10-25T00:29:59Z");
        detail(stayId, "CHECKED_IN", true, false);
        payment(stayId, staff).andExpect(status().isCreated());
        for (String instant : List.of("2026-10-25T00:45:00Z", "2026-10-25T01:15:00Z", "2026-10-25T01:45:00Z")) {
            clock.current = Instant.parse(instant);
            detail(stayId, "CHECKED_OUT", false, false);
            mvc.perform(get("/api/stays/overview").with(user(staff.getUsername()).roles("STAFF"))
                            .param("status", "CHECKED_OUT"))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.items[0].id").value(stayId.toString()));
            mvc.perform(get("/api/stays/overview").with(user(staff.getUsername()).roles("STAFF"))
                            .param("status", "CHECKED_IN"))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.items").isEmpty());
            edit(stayId, "2026-10-24T11:00", "2026-10-25T03:30").andExpect(status().isConflict());
            payment(stayId, staff).andExpect(status().isForbidden());
        }
    }

    @Test
    void carriesForwardRecordedEarlyDepartureAndClosureWithoutRecordedTimes() throws Exception {
        Stay legacy = entityManager.find(Stay.class, stayId);
        legacy.setEndAt(LocalDateTime.parse("2030-06-05T10:00"));
        legacy.setMovementStatus(StayStatus.CHECKED_OUT);
        legacy.setMovementRevision(3);
        StayActualMovement arrival = movement(legacy, StayMovementType.ARRIVAL, "2030-06-01T23:10:00Z");
        arrival.correct(Instant.parse("2030-06-01T23:05:00Z"), admin);
        movement(legacy, StayMovementType.DEPARTURE, "2030-06-02T01:00:00Z");
        Stay noActuals = saveStay("2030-06-05T10:00", "2030-06-06T09:00", cat);
        noActuals.setMovementStatus(StayStatus.CHECKED_OUT);
        Stay cancelled = saveStay("2030-06-07T10:00", "2030-06-08T09:00", cat);
        cancelled.setCancelledAt(LocalDateTime.parse("2030-06-01T22:50"));
        flushAndClear();

        clock.current = Instant.parse("2030-06-02T01:00:00Z");
        detail(stayId, "CHECKED_OUT", false, false)
                .andExpect(jsonPath("$.endAt").value("2030-06-05T10:00:00"))
                .andExpect(jsonPath("$.actualMovements.revision").value(3))
                .andExpect(jsonPath("$.actualMovements.arrival.occurredAt").value("2030-06-01T23:05:00Z"))
                .andExpect(jsonPath("$.actualMovements.arrival.recordedBy").value(staff.getUsername()))
                .andExpect(jsonPath("$.actualMovements.arrival.correctedBy").value(admin.getUsername()))
                .andExpect(jsonPath("$.actualMovements.departure.occurredAt").value("2030-06-02T01:00:00Z"));
        detail(noActuals.getId(), "CHECKED_OUT", false, false)
                .andExpect(jsonPath("$.actualMovements.arrival").doesNotExist())
                .andExpect(jsonPath("$.actualMovements.departure").doesNotExist());
        detail(cancelled.getId(), "CANCELLED", false, false);
        book("2030-06-01T22:00", "2030-06-02T10:00").andExpect(status().isCreated());

        mvc.perform(put("/api/stays/{id}/actual-movements/ARRIVAL", stayId)
                        .with(user(admin.getUsername()).roles("ADMIN")).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"expectedRevision\":3}"))
                .andExpect(status().isNotFound());
        mvc.perform(post("/api/stays/{id}/actual-movements/ARRIVAL/reset", stayId)
                        .with(user(admin.getUsername()).roles("ADMIN")).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"expectedRevision\":3}"))
                .andExpect(status().isNotFound());
    }

    private StayActualMovement movement(Stay stay, StayMovementType type, String occurredAt) {
        Instant event = Instant.parse(occurredAt);
        var movement = new StayActualMovement(new StayActualMovementId(stay.getId(), type), event, event, staff);
        entityManager.persist(movement);
        return movement;
    }

    private Stay saveStay(String startAt, String endAt, Cat cat) {
        Stay stay = Stay.builder().startAt(LocalDateTime.parse(startAt)).endAt(LocalDateTime.parse(endAt))
                .owner(cat.getOwner()).createdBy(admin).agreedAmount(BigDecimal.valueOf(500)).build();
        entityManager.persist(stay);
        entityManager.persist(StayCat.builder().stay(stay).cat(cat).build());
        return stay;
    }

    private ResultActions detail(UUID id, String expectedStatus, boolean canEdit, boolean canCancel) throws Exception {
        return mvc.perform(get("/api/stays/{id}/detail", id).with(user(staff.getUsername()).roles("STAFF")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value(expectedStatus))
                .andExpect(jsonPath("$.canEdit").value(canEdit)).andExpect(jsonPath("$.canCancel").value(canCancel))
                .andExpect(jsonPath("$.actualMovements.status").value(expectedStatus));
    }

    private ResultActions calendar() throws Exception {
        return mvc.perform(get("/api/stays").with(user(staff.getUsername()).roles("STAFF"))
                        .param("dateFrom", "2030-06-01").param("dateTo", "2030-06-01")
                        .param("dateMatchMode", "OVERLAPS"))
                .andExpect(status().isOk());
    }

    private ResultActions edit(UUID id, String startAt, String endAt) throws Exception {
        return edit(id, """
                {"startAt":"%s","endAt":"%s","notes":"Carrier by the door",
                 "expectedEditRevision":"%s","overrideVaccineConflicts":false,"keepAgreedPrice":false}
                """.formatted(startAt, endAt, editRevision(id)));
    }

    private ResultActions edit(UUID id, String body) throws Exception {
        return edit(id, admin, body);
    }

    private ResultActions edit(UUID id, UserAccount actor, String body) throws Exception {
        return mvc.perform(put("/api/stays/{id}", id)
                .with(user(actor.getUsername()).roles(actor.getRole().name()))
                .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private String editRevision(UUID id) throws Exception {
        var result = mvc.perform(get("/api/stays/{id}", id).with(user(staff.getUsername()).roles("STAFF")))
                .andExpect(status().isOk()).andReturn();
        return JsonPath.read(result.getResponse().getContentAsString(), "$.editRevision");
    }

    private ResultActions book(String startAt, String endAt) throws Exception {
        return mvc.perform(post("/api/stays").with(user(admin.getUsername()).roles("ADMIN"))
                .contentType(MediaType.APPLICATION_JSON).content("""
                        {"startAt":"%s","endAt":"%s","catIds":["%s"],"overrideVaccineConflicts":false,
                         "pricingDecision":{"pricePending":true}}
                        """.formatted(startAt, endAt, cat.getId())));
    }

    private ResultActions payment(UUID id, UserAccount actor) throws Exception {
        return mvc.perform(post("/api/stays/{id}/payments", id)
                .with(user(actor.getUsername()).roles(actor.getRole().name()))
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"amount":100,"paymentDate":"%s"}
                        """.formatted(LocalDate.now(clock))));
    }

    private UserAccount saveUser(String username, UserRole role) {
        var account = UserAccount.builder().username(username).passwordHash("unused").role(role).build();
        entityManager.persist(account);
        return account;
    }

    private void flushAndClear() {
        entityManager.flush();
        entityManager.clear();
    }

    @TestConfiguration
    static class FixedBusinessClock {
        @Bean
        @Primary
        MutableBusinessClock stayLifecycleTestClock() {
            return new MutableBusinessClock();
        }
    }

    static class MutableBusinessClock extends Clock {
        private Instant current = Instant.parse("2030-06-01T22:59:59Z");
        private ZoneId zone = ZoneId.of("America/Argentina/Buenos_Aires");

        @Override public ZoneId getZone() { return zone; }
        @Override public Clock withZone(ZoneId zone) { return Clock.fixed(current, zone); }
        @Override public Instant instant() { return current; }
    }
}
