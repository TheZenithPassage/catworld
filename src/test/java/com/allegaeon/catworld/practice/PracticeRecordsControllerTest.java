package com.allegaeon.catworld.practice;

import com.allegaeon.catworld.dto.CatRequestDTO;
import com.allegaeon.catworld.dto.CatResponseDTO;
import com.allegaeon.catworld.dto.OwnerRequestDTO;
import com.allegaeon.catworld.dto.OwnerResponseDTO;
import com.allegaeon.catworld.model.Sex;
import com.allegaeon.catworld.model.UserRole;
import com.allegaeon.catworld.service.ICatService;
import com.allegaeon.catworld.service.IOwnerService;
import com.allegaeon.catworld.service.IStayService;
import jakarta.validation.Validation;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class PracticeRecordsControllerTest {
    @Test
    void validatesBirthYearOfPracticeRecordsAgainstTheBusinessYear() {
        var clock = Clock.fixed(Instant.parse("2027-01-01T02:59:59Z"),
                ZoneId.of("America/Argentina/Buenos_Aires"));
        try (var factory = Validation.byDefaultProvider().configure().clockProvider(() -> clock).buildValidatorFactory()) {
            var owners = mock(IOwnerService.class);
            var cats = mock(ICatService.class);
            var controller = new PracticeRecordsController(owners, cats, mock(IStayService.class), factory.getValidator());
            var owner = OwnerRequestDTO.builder().fullName("Practice family").primaryPhone("5550100").build();
            UUID ownerId = UUID.randomUUID();
            when(owners.createOwner(owner)).thenReturn(OwnerResponseDTO.builder().id(ownerId).build());
            var cat = CatRequestDTO.builder().name("Milo").sex(Sex.MALE).birthYear(2027).build();
            var records = new PracticeRecordsController.Records(
                    Map.of("family", new PracticeRecordsController.Family(owner, List.of(cat))), Map.of());

            PracticeContext.enter(null, UserRole.ADMIN, null);
            try {
                var response = assertThrows(ResponseStatusException.class, () -> controller.prepare(records));
                assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
                verifyNoInteractions(cats);

                cat.setBirthYear(2026);
                UUID catId = UUID.randomUUID();
                when(cats.createCat(cat)).thenReturn(CatResponseDTO.builder().id(catId).build());
                assertThat(controller.prepare(records).families().get("family").cats()).containsExactly(catId);
                verify(cats).createCat(cat);
            } finally {
                PracticeContext.clear();
            }
        }
    }
}
