package com.allegaeon.catworld.service;

import com.allegaeon.catworld.dto.StayActualMovementsDTO;
import com.allegaeon.catworld.dto.StayActualMovementsDTO.ActualMovement;
import com.allegaeon.catworld.exception.ResourceNotFoundException;
import com.allegaeon.catworld.model.Stay;
import com.allegaeon.catworld.model.StayActualMovement;
import com.allegaeon.catworld.model.StayMovementType;
import com.allegaeon.catworld.model.StaySchedule;
import com.allegaeon.catworld.model.StayStatus;
import com.allegaeon.catworld.repository.StayActualMovementRepository;
import com.allegaeon.catworld.repository.StayRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.util.EnumMap;
import java.util.UUID;

import static com.allegaeon.catworld.model.StayMovementType.ARRIVAL;
import static com.allegaeon.catworld.model.StayMovementType.DEPARTURE;

@Service
@RequiredArgsConstructor
public class StayActualMovementService {

    private final StayRepository stayRepository;
    private final StayActualMovementRepository movementRepository;
    private final Clock clock;

    @Transactional(readOnly = true)
    public StayActualMovementsDTO getMovements(UUID stayId) {
        Stay stay = stayRepository.findById(stayId)
                .orElseThrow(() -> new ResourceNotFoundException("Stay", stayId));
        return detailsFor(stay, StaySchedule.at(clock));
    }

    StayActualMovementsDTO detailsFor(Stay stay, StaySchedule schedule) {
        var movements = new EnumMap<StayMovementType, StayActualMovement>(StayMovementType.class);
        movementRepository.findAllByIdStayId(stay.getId())
                .forEach(movement -> movements.put(movement.getId().getType(), movement));
        StayStatus status = stay.statusAt(schedule);
        return new StayActualMovementsDTO(stay.getStartAt(), stay.getEndAt(), schedule.now(),
                status == StayStatus.CANCELLED, status, stay.getMovementRevision(),
                toMovement(movements.get(ARRIVAL)), toMovement(movements.get(DEPARTURE)),
                false, false, false, false, null, false);
    }

    private static ActualMovement toMovement(StayActualMovement movement) {
        if (movement == null) return null;
        return new ActualMovement(movement.occurredAt(), movement.revision(), movement.getRecordedBy(),
                movement.getCorrectedBy(), false);
    }
}
