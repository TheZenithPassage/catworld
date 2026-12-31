package com.allegaeon.catworld.practice;

import com.allegaeon.catworld.dto.CatRequestDTO;
import com.allegaeon.catworld.dto.OwnerRequestDTO;
import com.allegaeon.catworld.dto.PricingDecisionRequestDTO;
import com.allegaeon.catworld.dto.StayRequestDTO;
import com.allegaeon.catworld.service.ICatService;
import com.allegaeon.catworld.service.IOwnerService;
import com.allegaeon.catworld.service.IStayService;
import jakarta.validation.Valid;
import jakarta.validation.Validator;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import jakarta.validation.groups.Default;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Materializes a lesson's prerequisites in one transaction. Interactive saves use the usual endpoints. */
@RestController
@RequiredArgsConstructor
class PracticeRecordsController {
    private final IOwnerService owners;
    private final ICatService cats;
    private final IStayService stays;
    private final Validator validator;

    record Family(@NotNull @Valid OwnerRequestDTO owner,
                  @NotNull @Size(max = 4) List<@NotNull CatRequestDTO> cats) {}
    record Visit(@NotNull String family, @NotNull LocalDateTime startAt, @NotNull LocalDateTime endAt,
                 boolean departureTransferRequired, boolean cancelled) {}
    record Records(@NotNull @Size(max = 8) Map<String, @NotNull @Valid Family> families,
                   @NotNull @Size(max = 12) Map<String, @NotNull @Valid Visit> visits) {}
    record FamilyIds(UUID owner, List<UUID> cats) {}
    record Created(Map<String, FamilyIds> families, Map<String, UUID> visits) {}

    @PostMapping("/api/practice/runs/current/records")
    @Transactional
    public Created prepare(@Valid @RequestBody Records records) {
        if (!PracticeContext.active()) {
            throw new ResponseStatusException(HttpStatus.GONE);
        }
        Map<String, FamilyIds> ids = new LinkedHashMap<>();
        records.families().forEach((key, family) -> {
            UUID ownerId = owners.createOwner(family.owner()).getId();
            var catIds = family.cats().stream().map(cat -> {
                cat.setOwnerId(ownerId);
                validate(cat, Default.class, CatRequestDTO.Create.class, CatRequestDTO.DateLimits.class);
                return cats.createCat(cat).getId();
            }).toList();
            ids.put(key, new FamilyIds(ownerId, catIds));
        });
        Map<String, UUID> bookings = new LinkedHashMap<>();
        records.visits().forEach((key, visit) -> {
            FamilyIds family = ids.get(visit.family());
            if (family == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
            var booking = StayRequestDTO.builder()
                    .ownerId(family.owner()).catIds(new LinkedHashSet<>(family.cats()))
                    .startAt(visit.startAt()).endAt(visit.endAt())
                    .departureTransferRequired(visit.departureTransferRequired())
                    .pricingDecision(PricingDecisionRequestDTO.builder().pricePending(true).build())
                    .build();
            validate(booking);
            UUID id = stays.createStay(booking).getStayId();
            if (visit.cancelled()) stays.cancelStay(id);
            bookings.put(key, id);
        });
        return new Created(ids, bookings);
    }

    private void validate(Object request, Class<?>... groups) {
        if (!validator.validate(request, groups).isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
    }
}
