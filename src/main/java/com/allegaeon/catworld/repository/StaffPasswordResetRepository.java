package com.allegaeon.catworld.repository;

import com.allegaeon.catworld.model.StaffPasswordReset;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

import java.util.Optional;
import java.util.UUID;

public interface StaffPasswordResetRepository extends JpaRepository<StaffPasswordReset, UUID> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select reset from StaffPasswordReset reset where reset.accountId = :accountId")
    Optional<StaffPasswordReset> findForUpdate(UUID accountId);

    @Query("select reset.accountId from StaffPasswordReset reset where reset.tokenHash = :tokenHash")
    Optional<UUID> findPendingAccountId(String tokenHash);

    @Modifying
    @Query("delete from StaffPasswordReset reset where reset.accountId = :accountId")
    void revokeForAccount(UUID accountId);
}
