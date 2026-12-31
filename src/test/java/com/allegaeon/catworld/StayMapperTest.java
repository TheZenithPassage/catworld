package com.allegaeon.catworld;

import java.math.BigDecimal;

import com.allegaeon.catworld.dto.StayCatSummaryDTO;
import com.allegaeon.catworld.dto.StayResponseDTO;
import com.allegaeon.catworld.mapper.StayMapper;
import com.allegaeon.catworld.model.Cat;
import com.allegaeon.catworld.model.Owner;
import com.allegaeon.catworld.model.Stay;
import com.allegaeon.catworld.model.StayCat;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import static org.junit.jupiter.api.Assertions.*;

import java.time.LocalDateTime;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

public class StayMapperTest {

    private final StayMapper stayMapper = new StayMapper();

    @Test
    void toResponseDTO_shouldIncludeOwnerAndCatSummaryData() {

        UUID ownerId = UUID.randomUUID();
        UUID cat1Id = UUID.randomUUID();
        UUID cat2Id = UUID.randomUUID();

        Cat cat1 = Cat.builder().id(cat1Id).name("Cat 1").build();
        Cat cat2 = Cat.builder().id(cat2Id).name("Cat 2").build();

        Set<StayCat> stayCats = new HashSet<>();
        stayCats.add(StayCat.builder().cat(cat1).build());
        stayCats.add(StayCat.builder().cat(cat2).build());

        Stay stay = Stay.builder()
                .startAt(LocalDateTime.of(2026, 7, 1, 10, 0))
                .endAt(LocalDateTime.of(2026, 7, 2, 10, 0))
                .owner(Owner.builder()
                        .id(ownerId)
                        .fullName("Owner 1")
                        .build()
                ).stayCats(stayCats).build();

        StayResponseDTO response = stayMapper.toResponseDTO(stay);

        Set<UUID> expectedCatIds = Set.of(cat1Id, cat2Id);
        Set<UUID> actualCatIds = response.getCats().stream().map(StayCatSummaryDTO::getCatId).collect(Collectors.toSet());

        Map<UUID, String> actualCatNamesById = response.getCats().stream()
                .collect(Collectors.toMap(
                        StayCatSummaryDTO::getCatId,
                        StayCatSummaryDTO::getName
                ));

        assertEquals(ownerId, response.getOwnerId());
        assertEquals("Owner 1", response.getOwnerName());
        assertEquals(expectedCatIds, actualCatIds);

        assertEquals("Cat 1", actualCatNamesById.get(cat1Id));
        assertEquals("Cat 2", actualCatNamesById.get(cat2Id));

        assertEquals(2, response.getCats().size());

    }

    @Test
    void toResponseDTO_ordersCatsAndIdsByNameThenIdentity() {
        UUID ambarId = UUID.fromString("f0000000-0000-0000-0000-000000000001");
        UUID firstLunaId = UUID.fromString("10000000-0000-0000-0000-000000000002");
        UUID secondLunaId = UUID.fromString("a0000000-0000-0000-0000-000000000003");
        var ambar = StayCat.builder().cat(Cat.builder().id(ambarId).name("ámbar").build()).build();
        var firstLuna = StayCat.builder().cat(Cat.builder().id(firstLunaId).name("Luna").build()).build();
        var secondLuna = StayCat.builder().cat(Cat.builder().id(secondLunaId).name("Luna").build()).build();
        var expectedIds = List.of(ambarId, firstLunaId, secondLunaId);
        var stay = Stay.builder()
                .startAt(LocalDateTime.of(2026, 7, 1, 10, 0))
                .endAt(LocalDateTime.of(2026, 7, 2, 10, 0))
                .owner(Owner.builder().id(UUID.randomUUID()).fullName("Owner").build())
                .build();

        for (var order : List.of(List.of(secondLuna, firstLuna, ambar), List.of(ambar, firstLuna, secondLuna))) {
            stay.setStayCats(new LinkedHashSet<>(order));
            var response = stayMapper.toResponseDTO(stay);

            assertIterableEquals(expectedIds, response.getCatIds());
            assertEquals(expectedIds, response.getCats().stream().map(StayCatSummaryDTO::getCatId).toList());
            assertEquals(List.of("ámbar", "Luna", "Luna"),
                    response.getCats().stream().map(StayCatSummaryDTO::getName).toList());
        }
    }

    @Test
    void toResponseDTO_shouldMapCanDelete() {

        Stay stay = Stay.builder()
                .startAt(LocalDateTime.of(2026, 7, 1, 10, 0))
                .endAt(LocalDateTime.of(2026, 7, 2, 10, 0))
                .owner(Owner.builder()
                        .id(UUID.randomUUID())
                        .fullName("Owner 1")
                        .build())
                .stayCats(Set.of())
                .build();

        StayResponseDTO response = stayMapper.toResponseDTO(stay, true);

        assertTrue(response.isCanDelete());

    }

    @ParameterizedTest
    @CsvSource({
            "2026-07-01T10:00:00, 2026-07-02T10:00:00, 1",
            "2026-07-01T10:00:00, 2026-07-04T10:00:00, 3",
            "2026-07-01T08:00:00, 2026-07-01T18:00:00, 0"
    })
    void toResponseDTO_shouldCalculateNumberOfNightsFromLocalCalendarDates(
            LocalDateTime startAt,
            LocalDateTime endAt,
            long expectedNumberOfNights) {

        Stay stay = Stay.builder()
                .startAt(startAt)
                .endAt(endAt)
                .owner(Owner.builder()
                        .id(UUID.randomUUID())
                        .fullName("Owner 1")
                        .build())
                .stayCats(Set.of())
                .build();

        StayResponseDTO response = stayMapper.toResponseDTO(stay);

        assertEquals(expectedNumberOfNights, response.getNumberOfNights());

    }

    @ParameterizedTest
    @CsvSource({"false,false,false,0", "true,false,false,10", "false,true,false,10", "true,true,false,20", "true,true,true,0"})
    void toResponseDTO_derivesIndependentTransferContribution(boolean arrival, boolean departure, boolean waived, String expected) {
        Stay stay = Stay.builder().startAt(LocalDateTime.of(2026,7,1,10,0)).endAt(LocalDateTime.of(2026,7,2,10,0)).owner(Owner.builder().id(UUID.randomUUID()).fullName("Owner").build()).stayCats(Set.of()).arrivalTransferRequired(arrival).departureTransferRequired(departure).transferWaived(waived).retainedTransferRate(new BigDecimal("10")).build();
        assertEquals(new BigDecimal(expected), stayMapper.toResponseDTO(stay).getTransferSuggestedAmount());
    }

}
