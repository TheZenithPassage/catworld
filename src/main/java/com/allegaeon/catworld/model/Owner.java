package com.allegaeon.catworld.model;

import jakarta.persistence.*;
import lombok.*;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Getter @Setter
@NoArgsConstructor
@AllArgsConstructor
@Entity
@Builder
@Table(name = "owners")
public class Owner extends AuditableEntity{

    @Id
    @GeneratedValue(strategy= GenerationType.UUID)
    private UUID id;

    @Version
    @Column(nullable = false)
    private long editVersion;

    @Column(nullable = false)
    private String fullName;

    @Column(nullable = false)
    private boolean deceased;
    private String address;

    @Column(nullable = false)
    private String primaryPhone;

    private String secondaryPhone;
    private String secondaryPhoneName;
    private String instagram;
    private String facebook;

    @Column(columnDefinition = "TEXT")
    private String notes;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "created_by_id", nullable = false, updatable = false)
    private UserAccount createdBy;

    @Builder.Default
    @OneToMany(mappedBy = "owner", fetch = FetchType.LAZY)
    private List<Cat> cats = new ArrayList<>();

}
