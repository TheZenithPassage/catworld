package com.allegaeon.catworld.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@AllArgsConstructor
@Entity
@Builder
@Table(name = "nightly_reference_rate_changes")
public class NightlyReferenceRateChange {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Enumerated(EnumType.STRING)
    @Column(name = "category", nullable = false, updatable = false, length = 20)
    private NightlyReferenceRateKey key;

    @Builder.Default
    @Column(nullable = false, updatable = false)
    private LocalDate effectiveFrom = NightlyReferenceRate.BASELINE_EFFECTIVE_FROM;

    @Column(precision = 19, scale = 0, updatable = false)
    private BigDecimal previousNightlyRate;

    @Column(precision = 19, scale = 0, updatable = false)
    private BigDecimal newNightlyRate;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "changed_by_id", nullable = false, updatable = false)
    private UserAccount changedBy;

    @Column(nullable = false, updatable = false)
    private Instant changedAt;
}
