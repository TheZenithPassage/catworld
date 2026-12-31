package com.allegaeon.catworld.dto;

import com.allegaeon.catworld.dto.lookup.CurrentCatLookupItem;
import com.allegaeon.catworld.dto.overview.OverviewPage;
import com.fasterxml.jackson.annotation.JsonProperty;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public record MonthlyReceipts(OverviewPage<Receipt> payments, String totalAmount) {

    public record Receipt(UUID id, LocalDate paymentDate, String amount, UUID stayId,
                          String ownerName, boolean ownerDeceased, List<CurrentCatLookupItem> catDetails, String note) {
        @JsonProperty("cats")
        public List<String> cats() {
            return catDetails.stream().map(CurrentCatLookupItem::name).toList();
        }
    }
}
