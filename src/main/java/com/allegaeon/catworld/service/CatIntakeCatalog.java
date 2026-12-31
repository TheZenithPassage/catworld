package com.allegaeon.catworld.service;

import com.allegaeon.catworld.dto.CatProfileOptionDto;
import com.allegaeon.catworld.dto.FoodVarietyOption;
import com.allegaeon.catworld.dto.ManagedCatProfileOption;
import com.allegaeon.catworld.exception.BadRequestException;
import com.allegaeon.catworld.exception.CatCatalogSelectionChangedException;
import com.allegaeon.catworld.exception.CatIntakeCatalogChangedException;
import com.allegaeon.catworld.model.LitterPreference;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import java.util.regex.Pattern;

import static com.allegaeon.catworld.service.CatIntakeFields.LITTER_DETAIL;
import static com.allegaeon.catworld.service.CatIntakeFields.LITTER_VALUE;

final class CatIntakeCatalog {
    static final String FOOD_BRAND = "foodBrand";
    static final String FOOD_DETAIL = "foodDetail";
    private static final String COAT = "coat";
    private static final String COLOR = "color";
    static final String FOOD_DETAIL_BRAND_ID = "foodDetailBrand";

    // Use the same whitespace characters as trim() and /\s+/ in the recipient form.
    private static final Pattern FORM_WHITESPACE = Pattern.compile(
            "[\\x09-\\x0d\\x20\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff]+");

    private final Map<String, List<CatProfileOptionDto>> options;
    private final List<FoodVarietyOption> varieties;
    private final Map<UUID, Option> byId = new HashMap<>();

    CatIntakeCatalog(Map<String, List<CatProfileOptionDto>> options, List<FoodVarietyOption> varieties,
                     List<ManagedCatProfileOption> managed) {
        this.options = new LinkedHashMap<>(options);
        this.options.remove(COAT);
        this.options.remove(COLOR);
        this.varieties = varieties;
        managed.forEach(option -> byId.put(option.id(),
                new Option(option.id(), option.field(), option.brandId(), option.name(), false)));
        options.forEach((field, values) -> values.forEach(option ->
                byId.put(option.id(), new Option(option.id(), field, null, option.name(), true))));
        varieties.forEach(variety ->
                byId.put(variety.id(), new Option(variety.id(), FOOD_DETAIL, variety.brandId(), variety.name(), true)));
    }

    Map<String, List<CatProfileOptionDto>> options() {
        return options;
    }

    List<FoodVarietyOption> varieties() {
        return varieties;
    }

    Map<String, String> displayOriginal(Map<String, String> original, Map<String, UUID> originalIds) {
        var displayed = new LinkedHashMap<>(original);
        originalIds.forEach((field, id) -> {
            var option = byId.get(id);
            if (option != null && field.equals(option.field())) displayed.put(field, option.name());
        });
        if (displayed.containsKey(LITTER_DETAIL)) {
            displayed.put(LITTER_VALUE, LitterPreference.OWN.legacyValueWithDetail(displayed.get(LITTER_DETAIL)));
        }
        return displayed;
    }

    Proposal propose(Map<String, String> supplied, Map<String, UUID> selection, Map<String, String> original,
                     Map<String, UUID> originalIds, Proposal previous) {
        removeBlankOptions(supplied);
        Map<String, String> result = new LinkedHashMap<>(supplied);
        Map<String, UUID> selected = new LinkedHashMap<>();
        String originalBrand = original.get(FOOD_BRAND);
        UUID originalBrandId = originalIds.get(FOOD_BRAND);
        String brand = supplied.getOrDefault(FOOD_BRAND, originalBrand);
        String previousBrand = previous.fields().getOrDefault(FOOD_BRAND, originalBrand);
        UUID previousBrandId = previous.fields().containsKey(FOOD_BRAND)
                ? previous.optionIds().get(FOOD_BRAND) : originalBrandId;
        UUID brandId = selection.get(FOOD_BRAND);
        if (brandId == null && supplied.containsKey(FOOD_BRAND) && sameName(brand, previousBrand)) {
            brandId = previousBrandId;
        }
        if (brandId == null && sameName(brand, originalBrand)) brandId = originalBrandId;
        UUID selectedBrand = brandId;
        selection.forEach((field, id) -> {
            if (id == null || !supplied.containsKey(field)
                    || (!isOption(field) && !COAT.equals(field) && !COLOR.equals(field))) {
                throw new BadRequestException("Supply the name for each selected catalog option");
            }
            if (!retainsSelection(field, supplied.get(field), id, selectedBrand, previous)
                    && !(id.equals(originalIds.get(field)) && sameName(supplied.get(field), original.get(field))
                    && (!FOOD_DETAIL.equals(field) || Objects.equals(selectedBrand, originalIds.get(FOOD_BRAND))))) {
                requireSelection(field, supplied.get(field), id, selectedBrand);
            }
        });

        UUID persistedBrand = expectedVarietyBrand(previous);
        String previousVarietyBrand = previous.foodDetailBrand() == null ? previousBrand : previous.foodDetailBrand();
        UUID previousVarietyBrandId = persistedBrand == null ? previousBrandId : persistedBrand;
        boolean sameOriginalBrand = sameBrand(brand, brandId, originalBrand, originalBrandId);
        boolean samePreviousBrand = sameBrand(brand, brandId, previousVarietyBrand, previousVarietyBrandId)
                || (brandId == null && isRetired(persistedBrand) && sameName(brand, previousVarietyBrand));
        for (var entry : supplied.entrySet()) {
            String field = entry.getKey();
            String name = entry.getValue();
            if (!isOption(field)) {
                boolean clearsOwnLitterDetail = LITTER_VALUE.equals(field)
                        && LitterPreference.OWN.legacyValue().equals(name)
                        && original.containsKey(LITTER_DETAIL) && !supplied.containsKey(LITTER_DETAIL);
                if (sameText(name, original.get(field)) && !clearsOwnLitterDetail) {
                    result.remove(field);
                } else if (COAT.equals(field) || COLOR.equals(field)) {
                    String prior = previous.fields().get(field);
                    if (COAT.equals(field)) requireCoatLength(name, prior, original.get(field));
                    if (sameText(name, prior)) {
                        result.put(field, prior);
                        UUID previousId = previous.optionIds().get(field);
                        if (previousId != null) selected.put(field, previousId);
                    }
                }
                continue;
            }

            boolean variety = FOOD_DETAIL.equals(field);
            UUID id = selection.get(field);
            UUID previousId = previous.optionIds().get(field);
            boolean originalSelection = id == null
                    ? previousId == null || !sameName(name, previous.fields().get(field))
                    : id.equals(originalIds.get(field));
            if ((!variety || sameOriginalBrand) && sameName(name, original.get(field)) && originalSelection) {
                result.remove(field);
                continue;
            }

            boolean unchanged = (!variety || samePreviousBrand)
                    && sameName(name, previous.fields().get(field));
            if (unchanged && (id == null || id.equals(previousId))) {
                result.put(field, previous.fields().get(field));
                if (previousId != null && retainsSelection(field, name, previousId, brandId, previous)) {
                    selected.put(field, previousId);
                }
            } else if (id != null) {
                result.put(field, requireSelection(field, name, id, brandId).name());
                selected.put(field, id);
            } else {
                requireUnlisted(field, name, brandId);
                if (!variety) result.put(field, CatalogOptionName.cleanName(name));
            }
        }
        String foodDetailBrand = result.containsKey(FOOD_DETAIL) ? brand : null;
        if (result.containsKey(FOOD_DETAIL)) {
            if (sameName(result.get(FOOD_DETAIL), previous.fields().get(FOOD_DETAIL)) && samePreviousBrand) {
                foodDetailBrand = previous.foodDetailBrand();
                if (brandId == null && isRetired(persistedBrand)) brandId = persistedBrand;
            }
            if (foodDetailBrand != null && brandId != null) selected.put(FOOD_DETAIL_BRAND_ID, brandId);
        }
        if (result.containsKey(LITTER_DETAIL)) {
            result.put(LITTER_VALUE, LitterPreference.OWN.legacyValueWithDetail(result.get(LITTER_DETAIL)));
        } else if (supplied.containsKey(LITTER_DETAIL)) {
            result.remove(LITTER_VALUE);
        }
        return new Proposal(result, selected, foodDetailBrand);
    }

    Map<String, Set<UUID>> submittedReferences(List<Proposal> proposals) {
        Map<String, Set<UUID>> references = new HashMap<>();
        for (var proposal : proposals) {
            for (UUID id : proposal.optionIds().values()) {
                var option = byId.get(id);
                // Earlier proposals can carry IDs retired before deletion was restricted.
                if (option == null) continue;
                references.computeIfAbsent(option.field(), field -> new TreeSet<>()).add(id);
                if (option.brandId() != null) {
                    references.computeIfAbsent(FOOD_BRAND, field -> new TreeSet<>()).add(option.brandId());
                }
            }
        }
        return references;
    }

    Map<String, UUID> displaySelections(Map<String, UUID> originalIds, Proposal proposed) {
        var result = new LinkedHashMap<>(originalIds);
        proposed.fields().keySet().forEach(result::remove);
        if (proposed.fields().containsKey(FOOD_BRAND)) result.remove(FOOD_DETAIL);
        if (proposed.fields().containsKey(LITTER_VALUE)) result.remove(LITTER_DETAIL);
        proposed.optionIds().forEach((field, id) -> {
            if (proposed.fields().containsKey(field) && (!isOption(field) || !isRetired(id))) result.put(field, id);
        });
        return result;
    }

    String reviewVarietyBrand(Proposal proposal, UUID currentBrandId) {
        if (proposal.fields().containsKey(FOOD_BRAND) || proposal.foodDetailBrand() == null) {
            return proposal.foodDetailBrand();
        }
        var brand = byId.get(currentBrandId);
        return brand != null && currentBrandId.equals(expectedVarietyBrand(proposal))
                ? brand.name() : proposal.foodDetailBrand();
    }

    List<String> retiredFields(Proposal proposal) {
        var result = new ArrayList<String>();
        for (String field : proposal.fields().keySet()) {
            if (isOption(field) && (isRetired(proposal.optionIds().get(field))
                    || (FOOD_DETAIL.equals(field) && isRetired(expectedVarietyBrand(proposal))))) {
                result.add(field);
            }
        }
        return result;
    }

    private boolean isRetired(UUID id) {
        return id != null && !byId.containsKey(id);
    }

    Map<String, UUID> revalidateApproval(Map<String, String> accepted, String currentBrand, UUID currentBrandId,
                                         String currentCoat, Proposal previous, Map<String, UUID> replacements,
                                         Set<String> retiredFields, Set<String> unavailable, UUID varietyBrandId) {
        removeBlankOptions(accepted);
        if (!replacements.keySet().containsAll(unavailable)) {
            throw new BadRequestException("Select the unavailable option before keeping its wording");
        }
        replacements.forEach((field, id) -> {
            if (!isOption(field) || id == null || !accepted.containsKey(field)) {
                throw new BadRequestException("Select the field before approving a catalog choice");
            }
        });
        String brand = accepted.getOrDefault(FOOD_BRAND, currentBrand);
        var reviewed = new LinkedHashMap<String, UUID>();
        UUID brandId = currentBrandId;
        if (accepted.containsKey(FOOD_BRAND)) {
            UUID replacement = replacements.get(FOOD_BRAND);
            if (replacement != null) {
                var option = reviewReplacement(FOOD_BRAND, brand, replacement, null, unavailable);
                brandId = option == null ? null : option.id();
            } else if (retiredFields.contains(FOOD_BRAND)) {
                brandId = null;
            } else {
                UUID reviewedBrand = reviewedSelection(FOOD_BRAND, brand, previous);
                if (reviewedBrand != null) brandId = reviewedBrand;
                else if (!CatalogOptionName.sameName(brand, currentBrand)) brandId = exactId(FOOD_BRAND, brand, null);
            }
        }
        UUID acceptedBrandId = brandId;
        UUID expectedBrand = expectedVarietyBrand(previous);
        boolean keepsProposedVariety = accepted.containsKey(FOOD_DETAIL)
                && sameName(accepted.get(FOOD_DETAIL), previous.fields().get(FOOD_DETAIL));
        if (keepsProposedVariety && !replacements.containsKey(FOOD_DETAIL) && !retiredFields.contains(FOOD_DETAIL)
                && previous.foodDetailBrand() != null
                && (expectedBrand == null ? !sameName(previous.foodDetailBrand(), brand) : !expectedBrand.equals(acceptedBrandId))) {
            throw new BadRequestException("Approve this variety together with its food brand");
        }
        accepted.replaceAll((field, name) -> {
            if (COAT.equals(field)) {
                requireCoatLength(name, previous.fields().get(field), currentCoat);
                if (sameText(name, previous.fields().get(field))) return previous.fields().get(field);
                if (sameText(name, currentCoat)) return currentCoat;
            }
            if (!isOption(field)) return name;
            UUID replacement = replacements.get(field);
            if (replacement != null) {
                if (FOOD_DETAIL.equals(field)) {
                    validateReplacementVarietyBrand(replacement, acceptedBrandId, varietyBrandId, unavailable);
                }
                var option = reviewReplacement(field, name, replacement, acceptedBrandId, unavailable);
                return option == null ? name : option.name();
            }
            if (retiredFields.contains(field)) {
                return name;
            }
            UUID persisted = reviewedSelection(field, name, previous);
            if (persisted != null) {
                reviewed.put(field, persisted);
                return name; // The mutation resolves the label using the accepted ID.
            }
            return name;
        });
        return reviewed;
    }

    private UUID expectedVarietyBrand(Proposal proposal) {
        UUID brandId = proposal.optionIds().get(FOOD_DETAIL_BRAND_ID);
        if (brandId != null) return brandId;
        brandId = proposal.optionIds().get(FOOD_BRAND);
        if (brandId != null) return brandId;
        var variety = byId.get(proposal.optionIds().get(FOOD_DETAIL));
        return variety == null ? null : variety.brandId();
    }

    private UUID reviewedSelection(String field, String name, Proposal previous) {
        UUID id = previous.optionIds().get(field);
        if (id == null || !sameName(name, previous.fields().get(field))) return null;
        Option option = byId.get(id);
        if (option == null || !field.equals(option.field())) {
            // Pre-existing coat and color options are never hidden by catalog management.
            throw new CatIntakeCatalogChangedException(field);
        }
        return id;
    }

    private boolean retainsSelection(String field, String name, UUID id, UUID brandId, Proposal previous) {
        // A missing ID can survive a correction only when the server validated it on this proposal earlier.
        if (!id.equals(previous.optionIds().get(field)) || !sameName(name, previous.fields().get(field))) return false;
        Option option = byId.get(id);
        if (option != null) return inScope(option, field, brandId);
        if (!isOption(field)) return false;
        if (!FOOD_DETAIL.equals(field)) return true;
        UUID expectedBrand = expectedVarietyBrand(previous);
        return Objects.equals(brandId, expectedBrand) || (brandId == null && isRetired(expectedBrand));
    }

    private void requireCoatLength(String name, String proposed, String existing) {
        if (!CatProfileOptionService.isFixedCoatLength(name) && !sameText(name, proposed) && !sameText(name, existing)) {
            throw new BadRequestException("Select a valid coat length");
        }
    }

    private boolean sameText(String name, String saved) {
        return saved != null && name.equals(saved.strip());
    }

    private Option requireSelection(String field, String name, UUID id, UUID brandId) {
        Option option = byId.get(id);
        if (option == null || !option.active()) throw new CatIntakeCatalogChangedException(field);
        requireSelectionScope(option, field, brandId);
        if (!sameName(option.name(), name)) {
            throw new BadRequestException("The selected catalog option does not match its name");
        }
        return option;
    }

    private Option reviewReplacement(String field, String name, UUID id, UUID brandId, Set<String> unavailable) {
        if (!unavailable.contains(field)) return requireSelection(field, name, id, brandId);
        Option option = byId.get(id);
        if (option != null) {
            requireSelectionScope(option, field, brandId);
            if (option.active()) throw CatCatalogSelectionChangedException.selectAgain(field);
        }
        return null;
    }

    private void validateReplacementVarietyBrand(UUID id, UUID acceptedBrand, UUID selectedBrand,
                                                 Set<String> unavailable) {
        boolean missing = unavailable.contains(FOOD_DETAIL) && !byId.containsKey(id);
        if ((missing || selectedBrand != null) && (selectedBrand == null || !selectedBrand.equals(acceptedBrand))) {
            throw new BadRequestException("The selected variety belongs to a different food brand");
        }
    }

    private void requireSelectionScope(Option option, String field, UUID brandId) {
        if (!option.field().equals(field)) {
            throw new BadRequestException("The selected catalog option has a different category");
        }
        if (FOOD_DETAIL.equals(field) && !Objects.equals(option.brandId(), brandId)) {
            throw new BadRequestException("The selected variety belongs to a different food brand");
        }
    }

    private void requireUnlisted(String field, String name, UUID brandId) {
        String search = searchKey(name);
        if (byId.values().stream().anyMatch(option -> option.active() && inScope(option, field, brandId)
                && searchKey(option.name()).contains(search))) {
            throw new CatIntakeCatalogChangedException(field);
        }
    }

    private UUID exactId(String field, String name, UUID brandId) {
        if (name == null) return null;
        return byId.values().stream()
                .filter(option -> option.active() && inScope(option, field, brandId) && CatalogOptionName.sameName(option.name(), name))
                .map(Option::id).findFirst().orElse(null);
    }

    private boolean isOption(String field) {
        return FOOD_DETAIL.equals(field) || options.containsKey(field);
    }

    private void removeBlankOptions(Map<String, String> fields) {
        fields.entrySet().removeIf(entry -> isOption(entry.getKey())
                && (searchKey(entry.getValue()).isEmpty() || CatalogOptionName.cleanName(entry.getValue()) == null));
    }

    private static boolean inScope(Option option, String field, UUID brandId) {
        return option.field().equals(field) && (!FOOD_DETAIL.equals(field) || Objects.equals(option.brandId(), brandId));
    }

    private static boolean sameName(String left, String right) {
        return searchKey(left).equals(searchKey(right));
    }

    private static boolean sameBrand(String name, UUID id, String previousName, UUID previousId) {
        return id == null && previousId == null ? sameName(name, previousName) : Objects.equals(id, previousId);
    }

    private static String searchKey(String value) {
        return value == null ? "" : FORM_WHITESPACE.matcher(value).replaceAll(" ").trim().toLowerCase(Locale.ROOT);
    }

    record Proposal(Map<String, String> fields, Map<String, UUID> optionIds, String foodDetailBrand) {}

    private record Option(UUID id, String field, UUID brandId, String name, boolean active) {}
}
