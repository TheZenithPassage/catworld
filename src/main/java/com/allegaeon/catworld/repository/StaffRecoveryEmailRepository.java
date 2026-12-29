package com.allegaeon.catworld.repository;

import com.allegaeon.catworld.model.StaffRecoveryEmail;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

import java.util.Optional;
import java.util.UUID;

public interface StaffRecoveryEmailRepository extends JpaRepository<StaffRecoveryEmail, UUID> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select email from StaffRecoveryEmail email where email.accountId = :accountId")
    Optional<StaffRecoveryEmail> findForUpdate(UUID accountId);

    @Query("select email.accountId from StaffRecoveryEmail email where email.pendingTokenHash = :tokenHash")
    Optional<UUID> findPendingAccountId(String tokenHash);
}
