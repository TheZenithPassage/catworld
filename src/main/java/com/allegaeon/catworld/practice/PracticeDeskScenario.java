package com.allegaeon.catworld.practice;

import com.allegaeon.catworld.dto.CatProfileOptionDto;
import com.allegaeon.catworld.dto.CatRequestDTO;
import com.allegaeon.catworld.dto.NightlyReferenceRatePeriodRequestDTO;
import com.allegaeon.catworld.dto.OwnerRequestDTO;
import com.allegaeon.catworld.dto.PricingDecisionRequestDTO;
import com.allegaeon.catworld.dto.StayRequestDTO;
import com.allegaeon.catworld.dto.VetRequestDTO;
import com.allegaeon.catworld.dto.operations.OperationsTaskCreateRequest;
import com.allegaeon.catworld.dto.operations.OperationsTaskResolutionRequest;
import com.allegaeon.catworld.model.LitterPreference;
import com.allegaeon.catworld.model.NightlyReferenceRateKey;
import com.allegaeon.catworld.model.Sex;
import com.allegaeon.catworld.service.CatProfileOptionService;
import com.allegaeon.catworld.service.ICatService;
import com.allegaeon.catworld.service.INightlyReferenceRateService;
import com.allegaeon.catworld.service.IOwnerService;
import com.allegaeon.catworld.service.IStayService;
import com.allegaeon.catworld.service.IVetService;
import com.allegaeon.catworld.service.LitterRateService;
import com.allegaeon.catworld.service.OperationsTaskService;
import com.allegaeon.catworld.service.TransferRateService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static com.allegaeon.catworld.model.NightlyReferenceRateKey.ONE_CAT;
import static com.allegaeon.catworld.model.NightlyReferenceRateKey.ONE_CAT_15_TO_29;
import static com.allegaeon.catworld.model.NightlyReferenceRateKey.ONE_CAT_30_PLUS;
import static com.allegaeon.catworld.model.NightlyReferenceRateKey.ONE_CAT_7_TO_14;
import static com.allegaeon.catworld.model.NightlyReferenceRateKey.THREE_PLUS_CATS;
import static com.allegaeon.catworld.model.NightlyReferenceRateKey.TWO_CATS;

@Component
@RequiredArgsConstructor
class PracticeDeskScenario {
    private static final String OWNER_NAME = "Lucía Benítez";
    private static final String CAT_NAME = "Mora";
    private static final String VET_NAME = "Clara Méndez";
    private static final String TASK_TITLE = "Revisar el bolso de Mora";
    private static final String RESOLVED_TASK_TITLE = "Confirmar el horario de Mora";
    private static final String CARE_INSTRUCTIONS = "Servir el alimento en dos porciones.";
    private static final LocalTime ARRIVAL_TIME = LocalTime.of(11, 0);
    private static final LocalTime DEPARTURE_TIME = LocalTime.of(18, 0);
    private static final Map<NightlyReferenceRateKey, Integer> NIGHTLY_RATES =
            Map.of(ONE_CAT, 20000, ONE_CAT_7_TO_14, 18000, ONE_CAT_15_TO_29, 16500,
                    ONE_CAT_30_PLUS, 15000, TWO_CATS, 34000, THREE_PLUS_CATS, 45000);
    private static final int RATE_INCREASE = 4000;
    private static final BigDecimal TRANSFER_RATE = BigDecimal.valueOf(4500);
    private static final BigDecimal LITTER_RATE = BigDecimal.valueOf(3000);

    private final IOwnerService owners;
    private final ICatService cats;
    private final IStayService stays;
    private final IVetService vets;
    private final INightlyReferenceRateService nightlyRates;
    private final TransferRateService transferRates;
    private final LitterRateService litterRates;
    private final CatProfileOptionService catalog;
    private final OperationsTaskService tasks;

    private record Catalog(CatProfileOptionDto brand, CatProfileOptionDto variety) {}

    Map<String, String> prepare(LocalDate date) {
        LocalDate rateChangeDate = date.plusDays(10);
        var catalogData = PracticeContext.seedAsAdministrator(() -> configureCatalog(rateChangeDate));
        UUID ownerId = owners.createOwner(OwnerRequestDTO.builder()
                .fullName(OWNER_NAME).primaryPhone("0000-0006").build()).getId();
        UUID vetId = vets.createVet(VetRequestDTO.builder().name(VET_NAME)
                .phoneNumber("0000-0007").address("Av. del Parque 120").build()).getId();
        UUID catId = cats.createCat(CatRequestDTO.builder()
                .name(CAT_NAME).ownerId(ownerId).birthYear(date.getYear() - 3).sex(Sex.FEMALE)
                .foodBrandId(catalogData.brand().id()).foodVarietyId(catalogData.variety().id())
                .careInstructions(CARE_INSTRUCTIONS).litterPreference(LitterPreference.SHARED)
                .lastTripleFelineDate(date.minusDays(45)).lastRabiesDate(date.minusDays(45)).build()).getId();
        LocalDate arrival = date.plusDays(2);
        LocalDate departure = date.plusDays(5);
        UUID stayId = reserve(ownerId, catId, arrival, departure);
        UUID previousStayId = reserve(ownerId, catId, date.minusDays(28), date.minusDays(25));
        UUID cancelledStayId = reserve(ownerId, catId, date.plusDays(15), date.plusDays(17));
        stays.cancelStay(cancelledStayId);

        var task = tasks.create(new OperationsTaskCreateRequest(TASK_TITLE, date, stayId, null, null));
        var resolved = tasks.create(new OperationsTaskCreateRequest(RESOLVED_TASK_TITLE, date,
                stayId, null, null));
        tasks.changeResolution(resolved.id(), new OperationsTaskResolutionRequest(true, resolved.revision()));

        var result = new HashMap<String, String>();
        result.put("ownerId", ownerId.toString());
        result.put("ownerName", OWNER_NAME);
        result.put("catId", catId.toString());
        result.put("catName", CAT_NAME);
        result.put("careInstructions", CARE_INSTRUCTIONS);
        result.put("stayId", stayId.toString());
        result.put("previousStayId", previousStayId.toString());
        result.put("cancelledStayId", cancelledStayId.toString());
        result.put("arrivalDate", arrival.toString());
        result.put("departureDate", departure.toString());
        result.put("arrivalTime", ARRIVAL_TIME.toString());
        result.put("departureTime", DEPARTURE_TIME.toString());
        result.put("vetId", vetId.toString());
        result.put("vetName", VET_NAME);
        result.put("taskId", task.id().toString());
        result.put("taskTitle", task.description());
        result.put("resolvedTaskId", resolved.id().toString());
        result.put("resolvedTaskTitle", resolved.description());
        result.put("nightlyRate", NIGHTLY_RATES.get(ONE_CAT).toString());
        result.put("futureNightlyRate", Integer.toString(NIGHTLY_RATES.get(ONE_CAT) + RATE_INCREASE));
        result.put("rateChangeDate", rateChangeDate.toString());
        result.put("transferRate", TRANSFER_RATE.toPlainString());
        result.put("litterRate", LITTER_RATE.toPlainString());
        result.put("foodBrandId", catalogData.brand().id().toString());
        result.put("foodBrandName", catalogData.brand().name());
        result.put("foodVarietyId", catalogData.variety().id().toString());
        result.put("foodVarietyName", catalogData.variety().name());
        return Map.copyOf(result);
    }

    private Catalog configureCatalog(LocalDate rateChangeDate) {
        var future = new EnumMap<NightlyReferenceRateKey, BigDecimal>(NightlyReferenceRateKey.class);
        NIGHTLY_RATES.forEach((key, rate) -> {
            nightlyRates.configureRate(key, BigDecimal.valueOf(rate));
            future.put(key, BigDecimal.valueOf(rate + RATE_INCREASE));
        });
        nightlyRates.createPeriod(new NightlyReferenceRatePeriodRequestDTO(rateChangeDate, future));
        transferRates.configure(TRANSFER_RATE);
        litterRates.configure(LITTER_RATE);
        var brand = catalog.publish("foodBrand", "Vitalcan", null);
        var variety = catalog.publish("foodDetail", "Adulto", brand.id());
        catalog.publish("lastInternalDewormerName", "Comprimido felino", null);

        return new Catalog(brand, variety);
    }

    private UUID reserve(UUID ownerId, UUID catId, LocalDate arrival, LocalDate departure) {
        return stays.createStay(StayRequestDTO.builder()
                .ownerId(ownerId).catIds(Set.of(catId))
                .startAt(arrival.atTime(ARRIVAL_TIME)).endAt(departure.atTime(DEPARTURE_TIME))
                .pricingDecision(PricingDecisionRequestDTO.builder().pricePending(true).build())
                .build()).getStayId();
    }
}
