package com.allegaeon.catworld.repository;

import com.allegaeon.catworld.model.StayAgreedAmountCorrection;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;

import java.util.List;
import java.util.Set;
import java.util.UUID;

public interface StayAgreedAmountCorrectionRepository
        extends Repository<StayAgreedAmountCorrection, UUID> {

    <S extends StayAgreedAmountCorrection> S saveAndFlush(S correction);

    long count();

    List<StayAgreedAmountCorrection> findAllByStayId(UUID stayId);

    boolean existsByStayIdAndPreviousAgreedAmountIsNotNull(UUID stayId);

    @Query("""
            select distinct correction.stayId
            from StayAgreedAmountCorrection correction
            where correction.stayId in :stayIds and correction.previousAgreedAmount is not null
            """)
    Set<UUID> findPreviouslyAgreedStayIds(List<UUID> stayIds);

    boolean existsByDecidedBy_Id(UUID decidedById);
}
