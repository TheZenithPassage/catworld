package com.allegaeon.catworld.dto;

import com.allegaeon.catworld.dto.lookup.CurrentCatLookupItem;
import com.allegaeon.catworld.dto.overview.OverviewPage;
import com.allegaeon.catworld.model.StayStatus;
import com.fasterxml.jackson.annotation.JsonProperty;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

public record MonthlyCollections(OverviewPage<StayBalance> stays, String knownTotal, long pendingPriceCount) {

    public record StayBalance(UUID stayId, LocalDateTime arrival, String ownerName, boolean ownerDeceased, List<CurrentCatLookupItem> catDetails,
                             String agreedAmount, String paidAmount, String remainingAmount, String notes,
                             boolean started, StayStatus status) {
        @JsonProperty("cats")
        public List<String> cats() {
            return catDetails.stream().map(CurrentCatLookupItem::name).toList();
        }
    }
}
