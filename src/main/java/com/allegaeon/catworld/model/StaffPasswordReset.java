package com.allegaeon.catworld.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "staff_password_resets")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class StaffPasswordReset {
    @Id
    private UUID accountId;
    @Column(length = 64, nullable = false, unique = true)
    private String tokenHash;
    @Column(length = 64, nullable = false)
    private String accountVersion;
    @Column(nullable = false)
    private Instant expiresAt;
    @Column(nullable = false)
    private Instant nextSendAt;

    public StaffPasswordReset(UUID accountId) {
        this.accountId = accountId;
    }

    public void issue(String tokenHash, String accountVersion, Instant expiresAt, Instant nextSendAt) {
        this.tokenHash = tokenHash;
        this.accountVersion = accountVersion;
        this.expiresAt = expiresAt;
        this.nextSendAt = nextSendAt;
    }
}
