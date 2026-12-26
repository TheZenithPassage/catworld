package com.allegaeon.catworld.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;
import java.time.LocalDate;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Entity
@Builder
@Table(name = "nightly_reference_rates")
@IdClass(NightlyReferenceRate.PeriodKey.class)
public class NightlyReferenceRate extends AuditableEntity {

    public static final LocalDate BASELINE_EFFECTIVE_FROM = LocalDate.of(1000, 1, 1);

    @Id
    @Builder.Default
    @Column(nullable = false, updatable = false)
    private LocalDate effectiveFrom = BASELINE_EFFECTIVE_FROM;

    @Id
    @Enumerated(EnumType.STRING)
    @Column(name = "category", nullable = false, length = 20)
    private NightlyReferenceRateKey key;

    @Column(precision = 19, scale = 0)
    private BigDecimal nightlyRate;

    public record PeriodKey(LocalDate effectiveFrom, NightlyReferenceRateKey key) {
    }
}
