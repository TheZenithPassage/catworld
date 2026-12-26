package com.allegaeon.catworld.service;

import com.allegaeon.catworld.dto.CatRequestDTO;
import com.allegaeon.catworld.exception.BadRequestException;
import com.allegaeon.catworld.exception.CatCatalogSelectionChangedException;
import com.allegaeon.catworld.exception.CatCatalogTextConfirmationException;
import com.allegaeon.catworld.exception.CatIntakeCatalogChangedException;
import lombok.RequiredArgsConstructor;

import java.util.LinkedHashMap;
import java.util.Map;

import static com.allegaeon.catworld.service.CatalogOptionName.cleanName;
import static com.allegaeon.catworld.service.CatalogOptionName.sameName;

@RequiredArgsConstructor
final class CatCatalogTextResolution {
    private final CatRequestDTO request;
    private final Map<String, String> localText = new LinkedHashMap<>();

    boolean isResolvingSelectionAsText(String field) {
        if (!canResolveUnavailableSelection(field)) return false;
        return isMarkedUnavailable(field) || hasTextConfirmation(field);
    }

    boolean isConfirmingText(String field) {
        return !request.isReviewedIntake() && hasTextConfirmation(field);
    }

    private boolean hasTextConfirmation(String field) {
        var confirmed = request.getConfirmedCatalogText();
        return confirmed != null && confirmed.containsKey(field);
    }

    boolean canResolveUnavailableSelection(String field) {
        return !request.isReviewedIntake() || request.isIntakeReplacement(field);
    }

    private boolean isMarkedUnavailable(String field) {
        var unavailable = request.getUnavailableCatalogFields();
        return unavailable != null && unavailable.contains(field);
    }

    void checkUnavailableIntakeReplacement(String field) {
        if (request.isReviewedIntake() && request.isIntakeReplacement(field) && !isMarkedUnavailable(field)) {
            throw new CatIntakeCatalogChangedException(field);
        }
    }

    void addUnavailableSelection(String field, String supplied, String unavailableMessage) {
        checkUnavailableIntakeReplacement(field);
        if (!canResolveUnavailableSelection(field) || cleanName(supplied) == null) {
            throw new BadRequestException(unavailableMessage);
        }
        // The label in the draft can predate a rename. Keep it as text without looking for a new ID.
        localText.put(field, supplied);
    }

    void checkLinkAllowed(String field, boolean resolvingText) {
        if (resolvingText) throw CatCatalogSelectionChangedException.selectAgain(field);
    }

    void addLocalText(String field, String supplied) {
        if (cleanName(supplied) != null) localText.putIfAbsent(field, supplied);
    }

    void addChangedText(String field, String saved, String previous) {
        if (!sameName(saved, previous)) addLocalText(field, saved);
    }

    void checkConfirmation() {
        var confirmed = request.getConfirmedCatalogText();
        if (!localText.isEmpty() && (confirmed == null || !confirmed.entrySet().containsAll(localText.entrySet()))) {
            throw new CatCatalogTextConfirmationException(localText);
        }
    }
}
