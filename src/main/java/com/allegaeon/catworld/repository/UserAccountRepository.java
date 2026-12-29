package com.allegaeon.catworld.repository;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;

import com.allegaeon.catworld.model.UserAccount;
import com.allegaeon.catworld.model.UserRole;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface UserAccountRepository extends JpaRepository<UserAccount, UUID> {
    @Query("select u from UserAccount u where lower(u.username) like lower(concat('%', :query, '%')) escape '!'")
    Page<UserAccount> searchLookup(@Param("query") String query, Pageable pageable);


    Optional<UserAccount> findByUsername(String username);

    boolean existsByUsername(String username);
    boolean existsByUsernameNot(String username);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select account from UserAccount account where account.role = :role and account.enabled = true")
    List<UserAccount> findEnabledByRoleForUpdate(@Param("role") UserRole role);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
            update UserAccount account
            set account.role = :role, account.updatedAt = :updatedAt
            where account.id = :id
            """)
    void updateRole(
            @Param("id") UUID id,
            @Param("role") UserRole role,
            @Param("updatedAt") Instant updatedAt);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
            update UserAccount account
            set account.enabled = :enabled, account.updatedAt = :updatedAt
            where account.id = :id
            """)
    void updateEnabled(
            @Param("id") UUID id,
            @Param("enabled") boolean enabled,
            @Param("updatedAt") Instant updatedAt);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
            update UserAccount account
            set account.passwordHash = :newHash, account.updatedAt = :updatedAt
            where account.id = :id and account.enabled = true
                and account.passwordHash = :verifiedHash and account.updatedAt = :verifiedAt
            """)
    int replaceVerifiedPassword(
            @Param("id") UUID id,
            @Param("verifiedHash") String verifiedHash,
            @Param("verifiedAt") Instant verifiedAt,
            @Param("newHash") String newHash,
            @Param("updatedAt") Instant updatedAt);
}
