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
@Table(name = "staff_recovery_emails")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class StaffRecoveryEmail {
    @Id
    private UUID accountId;
    @Column(length = 254)
    private String verifiedEmail;
    @Column(length = 254)
    private String pendingEmail;
    @Column(length = 64, unique = true)
    private String pendingTokenHash;
    @Column(length = 64)
    private String pendingAccountVersion;
    private UUID pendingGeneration;
    private Instant pendingExpiresAt;
    private Instant nextSendAt;

    public StaffRecoveryEmail(UUID accountId) {
        this.accountId = accountId;
    }

    public void request(String email, String tokenHash, String accountVersion, UUID generation, Instant expiresAt,
                        Instant nextSendAt) {
        this.pendingEmail = email;
        this.pendingTokenHash = tokenHash;
        this.pendingAccountVersion = accountVersion;
        this.pendingGeneration = generation;
        this.pendingExpiresAt = expiresAt;
        this.nextSendAt = nextSendAt;
    }

    public void verify() {
        this.verifiedEmail = pendingEmail;
        this.pendingEmail = null;
        this.pendingTokenHash = null;
        this.pendingAccountVersion = null;
        this.pendingGeneration = null;
        this.pendingExpiresAt = null;
    }
}
