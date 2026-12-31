package com.allegaeon.catworld.repository;

import com.allegaeon.catworld.model.NightlyReferenceRate;
import com.allegaeon.catworld.model.NightlyReferenceRateKey;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

public interface NightlyReferenceRateRepository
        extends Repository<NightlyReferenceRate, NightlyReferenceRate.PeriodKey> {

    List<NightlyReferenceRate> findAll();

    Optional<NightlyReferenceRate> findByEffectiveFromAndKey(LocalDate effectiveFrom, NightlyReferenceRateKey key);

    default Optional<NightlyReferenceRate> findById(NightlyReferenceRateKey key) {
        return findByEffectiveFromAndKey(NightlyReferenceRate.BASELINE_EFFECTIVE_FROM, key);
    }

    <S extends NightlyReferenceRate> S saveAndFlush(S rate);

    <S extends NightlyReferenceRate> List<S> saveAllAndFlush(Iterable<S> rates);

    default Optional<NightlyReferenceRate> findByKeyForUpdate(NightlyReferenceRateKey key) {
        return findByPeriodAndKeyForUpdate(NightlyReferenceRate.BASELINE_EFFECTIVE_FROM, key);
    }

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            select rate from NightlyReferenceRate rate
            where rate.effectiveFrom = :effectiveFrom and rate.key = :key
            """)
    Optional<NightlyReferenceRate> findByPeriodAndKeyForUpdate(
            @Param("effectiveFrom") LocalDate effectiveFrom, @Param("key") NightlyReferenceRateKey key);

    @Lock(LockModeType.PESSIMISTIC_READ)
    @Query("select rate from NightlyReferenceRate rate order by rate.effectiveFrom, rate.key")
    List<NightlyReferenceRate> findAllForUpdate();

}
