package com.allegaeon.catworld.repository;

import com.allegaeon.catworld.model.StaffRememberedSession;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

public interface StaffRememberedSessionRepository extends JpaRepository<StaffRememberedSession, String> {
    Optional<StaffRememberedSession> findByTokenHashAndExpiresAtAfter(String tokenHash, Instant now);

    boolean existsByTokenHashAndAccountIdAndExpiresAtAfter(String tokenHash, UUID accountId, Instant now);

    @Modifying
    @Query("delete from StaffRememberedSession session where session.expiresAt <= :now")
    void removeExpired(Instant now);

    @Modifying
    @Query("delete from StaffRememberedSession session where session.tokenHash = :tokenHash")
    void revoke(String tokenHash);

    @Modifying
    @Query("delete from StaffRememberedSession session where session.account.id = :accountId")
    void revokeForAccount(UUID accountId);
}
