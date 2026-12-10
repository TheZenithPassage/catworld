package com.allegaeon.catworld.service;

import com.allegaeon.catworld.dto.CatIntakeDtos.CatRequest;
import com.allegaeon.catworld.exception.BadRequestException;
import com.allegaeon.catworld.model.Cat;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static com.allegaeon.catworld.service.CatIntakeCatalog.FOOD_BRAND;
import static com.allegaeon.catworld.service.CatIntakeCatalog.FOOD_DETAIL;

final class CatIntakeRequestScope {
    static final String BIRTH_DATE = "birthDate";
    static final String BIRTH_YEAR = "birthYear";
    static final String PORTRAIT = "profilePhoto";
    static final String EVIDENCE = "vaccineEvidence";
    static final String RABIES = "lastRabiesDate";
    static final String TRIPLE_FELINE = "lastTripleFelineDate";
    static final List<String> VACCINE_FIELDS = List.of(TRIPLE_FELINE, RABIES);
    static final List<String> PROFILE_FIELDS = List.of("name", BIRTH_DATE, "sex", "breed", "coat", "color",
            "personality", FOOD_BRAND, FOOD_DETAIL, "lastInternalDewormerName", "lastInternalDewormingDate",
            "lastExternalDewormerName", "lastExternalDewormingDate", "careInstructions");
    static final Set<String> OPTIONAL_REGISTRATION_FIELDS = Set.of("lastInternalDewormerName", "lastInternalDewormingDate",
            "lastExternalDewormerName", "lastExternalDewormingDate", "careInstructions");
    static final List<String> REQUEST_FIELDS;
    static final Set<String> RECIPIENT_FIELDS;

    static {
        var requests = new ArrayList<>(PROFILE_FIELDS);
        requests.add(PORTRAIT);
        requests.addAll(VACCINE_FIELDS);
        requests.add(EVIDENCE);
        REQUEST_FIELDS = List.copyOf(requests);
        var fields = new LinkedHashSet<>(PROFILE_FIELDS);
        fields.add(BIRTH_YEAR);
        fields.addAll(VACCINE_FIELDS);
        RECIPIENT_FIELDS = Set.copyOf(fields);
    }

    private CatIntakeRequestScope() {}

    static Candidate candidate(Cat cat, HouseholdIntakePreparation.Preparation preparation) {
        var profile = CatIntakeFields.displayedSnapshot(cat);
        var missing = new LinkedHashSet<String>();
        for (String field : PROFILE_FIELDS) {
            if (!StringUtils.hasText(profile.get(field))
                    && !(BIRTH_DATE.equals(field) && StringUtils.hasText(profile.get(BIRTH_YEAR)))) {
                missing.add(field);
            }
        }
        if (missing.contains(FOOD_BRAND)) missing.add(FOOD_DETAIL);
        var preparationFields = preparation.requestedFields();
        if (preparationFields.contains(PORTRAIT)) missing.add(PORTRAIT);
        VACCINE_FIELDS.stream().filter(preparationFields::contains).forEach(missing::add);
        if (requestsVaccine(missing)) missing.add(EVIDENCE);
        return new Candidate(cat, REQUEST_FIELDS.stream().filter(missing::contains).toList(),
                REQUEST_FIELDS.stream().filter(field -> !EVIDENCE.equals(field) && !missing.contains(field)).toList());
    }

    static Map<UUID, List<String>> select(List<CatRequest> requests, Map<UUID, Candidate> candidates, boolean allowNewCats) {
        Map<UUID, List<String>> selected = new LinkedHashMap<>();
        if (requests != null) {
            for (var request : requests) {
                var candidate = request == null ? null : candidates.get(request.catId());
                if (candidate == null || request.fields() == null || request.fields().isEmpty()
                        || selected.containsKey(request.catId())) {
                    throw new BadRequestException("Each request must select an eligible cat and at least one field");
                }
                var keys = new LinkedHashSet<>(request.fields());
                if (keys.size() != request.fields().size() || keys.contains(null) || !REQUEST_FIELDS.containsAll(keys)) {
                    throw new BadRequestException("The selected fields cannot be requested");
                }
                if (keys.contains(FOOD_BRAND) && candidate.missing().contains(FOOD_BRAND)) keys.add(FOOD_DETAIL);
                if (requestsVaccine(keys)) keys.add(EVIDENCE);
                else if (keys.contains(EVIDENCE)) throw new BadRequestException("Request a vaccination date with its evidence");
                selected.put(request.catId(), List.copyOf(keys));
            }
        }
        if (selected.isEmpty() && !allowNewCats) {
            throw new BadRequestException("Request at least one cat field or allow a new registration");
        }
        return selected;
    }

    static List<String> recipientRequests(List<String> stored) {
        return stored.stream().map(field -> BIRTH_YEAR.equals(field) ? BIRTH_DATE : field)
                .filter(REQUEST_FIELDS::contains).distinct().toList();
    }

    static List<String> publicRequests(List<String> stored) {
        var requested = new ArrayList<>(recipientRequests(stored));
        if (requestsVaccine(requested) && !requested.contains(EVIDENCE)) requested.add(EVIDENCE);
        return requested;
    }

    static boolean requestsVaccine(Collection<String> fields) {
        return VACCINE_FIELDS.stream().anyMatch(fields::contains);
    }

    static Set<String> writableFields(List<String> requested) {
        var allowed = new LinkedHashSet<>(requested);
        allowed.retainAll(RECIPIENT_FIELDS);
        if (allowed.contains(BIRTH_DATE)) allowed.add(BIRTH_YEAR);
        return allowed;
    }

    static Set<String> visibleFields(List<String> requested) {
        var shown = writableFields(requested);
        shown.add("name");
        if (shown.contains(FOOD_DETAIL)) shown.add(FOOD_BRAND);
        return shown;
    }

    static <T> Map<String, T> retain(Map<String, T> map, Set<String> keys) {
        var retained = new LinkedHashMap<>(map);
        retained.keySet().retainAll(keys);
        return retained;
    }

    record Candidate(Cat cat, List<String> missing, List<String> populated) {}
}
