package com.allegaeon.catworld.model;

import jakarta.persistence.*;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import lombok.*;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.HashSet;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

@Getter @Setter
@NoArgsConstructor
@AllArgsConstructor
@Entity
@Builder
@Table(name = "stays")
public class Stay extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(nullable = false)
    private LocalDateTime startAt;

    @Column(nullable = false)
    private LocalDateTime endAt;

    private LocalDateTime cancelledAt;

    // A persisted checkout preserves final closures recorded by earlier versions.
    @Builder.Default
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 11)
    private StayStatus movementStatus = StayStatus.RESERVED;

    @Column(nullable = false)
    private long movementRevision;

    @Column(columnDefinition = "TEXT")
    private String notes;

    @Column(precision = 19, scale = 0)
    @DecimalMin(value = "0", inclusive = false)
    @Digits(integer = 19, fraction = 0)
    private BigDecimal retainedNightlyRate;

    @Column(nullable = false)
    private boolean arrivalTransferRequired;
    @Column(nullable = false)
    private boolean departureTransferRequired;
    @Column(precision = 19, scale = 0)
    private BigDecimal retainedTransferRate;
    @Column(nullable = false)
    private boolean transferWaived;

    @Column(precision = 19, scale = 0)
    @DecimalMin(value = "0", inclusive = false)
    @Digits(integer = 19, fraction = 0)
    private BigDecimal retainedLitterRatePerKg;

    @Column(precision = 19, scale = 0)
    @DecimalMin("0")
    @Digits(integer = 19, fraction = 0)
    private BigDecimal agreedAmount;

    @Column(nullable = false)
    private boolean pricePending;

    @Column(nullable = false)
    private boolean quotePriceCaptured;

    private Long retainedPricingNights;

    @Column(precision = 20, scale = 0)
    private BigDecimal retainedTransferContribution;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "owner_id", nullable = false)
    private Owner owner;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "created_by_id", nullable = false, updatable = false)
    private UserAccount createdBy;

    @Builder.Default
    @OneToMany(fetch = FetchType.LAZY, mappedBy = "stay", cascade = CascadeType.ALL, orphanRemoval = true)
    private Set<StayCat> stayCats = new HashSet<>();

    @Builder.Default
    @OneToMany(mappedBy = "stay", fetch = FetchType.LAZY)
    @org.hibernate.annotations.BatchSize(size = 64)
    private Set<StayActualMovement> actualMovements = new HashSet<>();

    public Optional<LocalDateTime> actualTime(StayMovementType type, ZoneId zone) {
        return actualMovements.stream().filter(movement -> movement.getId().getType() == type)
                .map(movement -> LocalDateTime.ofInstant(movement.occurredAt(), zone)).findFirst();
    }

    public LocalDateTime effectiveTime(StayMovementType type, ZoneId zone) {
        return actualTime(type, zone).orElse(type == StayMovementType.ARRIVAL ? startAt : endAt);
    }

    public StayStatus statusAt(StaySchedule schedule) {
        return schedule.status(startAt, endAt, cancelledAt != null, movementStatus == StayStatus.CHECKED_OUT);
    }

}
