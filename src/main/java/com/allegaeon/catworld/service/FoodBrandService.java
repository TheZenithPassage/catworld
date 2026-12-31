package com.allegaeon.catworld.service;

import com.allegaeon.catworld.dto.CatProfileOptionDto;
import com.allegaeon.catworld.dto.CatRequestDTO;
import com.allegaeon.catworld.dto.FoodBrandOption;
import com.allegaeon.catworld.dto.FoodVarietyOption;
import com.allegaeon.catworld.dto.ManagedCatProfileOption;
import com.allegaeon.catworld.exception.BadRequestException;
import com.allegaeon.catworld.exception.CatCatalogOptionInUseException;
import com.allegaeon.catworld.exception.CatIntakeCatalogChangedException;
import com.allegaeon.catworld.exception.ResourceNotFoundException;
import com.allegaeon.catworld.model.Cat;
import com.allegaeon.catworld.model.FoodBrand;
import com.allegaeon.catworld.model.FoodVariety;
import com.allegaeon.catworld.repository.CatIntakeReviewRepository;
import com.allegaeon.catworld.repository.CatProfileOptionRepository;
import com.allegaeon.catworld.repository.FoodBrandRepository;
import com.allegaeon.catworld.repository.FoodVarietyRepository;
import com.allegaeon.catworld.repository.CatRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

import static com.allegaeon.catworld.service.CatIntakeCatalog.FOOD_BRAND;
import static com.allegaeon.catworld.service.CatIntakeCatalog.FOOD_DETAIL;
import static com.allegaeon.catworld.service.CatProfileOptionService.hiddenName;
import static com.allegaeon.catworld.service.CatalogOptionName.binaryId;
import static com.allegaeon.catworld.service.CatalogOptionName.cleanName;
import static com.allegaeon.catworld.service.CatalogOptionName.key;
import static com.allegaeon.catworld.service.CatalogOptionName.sameName;

@Service
@RequiredArgsConstructor
public class FoodBrandService {
    private static final String BRAND_UNAVAILABLE = "The selected food brand is unavailable";
    private static final String VARIETY_UNAVAILABLE = "The selected food variety is unavailable";
    private static final String WRONG_VARIETY_BRAND = "The selected variety belongs to a different food brand";

    private final FoodBrandRepository brands;
    private final FoodVarietyRepository varieties;
    private final CatProfileOptionRepository profileOptions;
    private final CatRepository cats;
    private final CatIntakeReviewRepository reviews;

    @Transactional(readOnly = true)
    public List<FoodBrandOption> approvedBrands() {
        return brands.findAllByActiveTrueOrderByNameAscIdAsc().stream()
                .map(brand -> new FoodBrandOption(brand.getId(), brand.getName()))
                .toList();
    }

    @Transactional(readOnly = true)
    public List<FoodVarietyOption> approvedVarieties() {
        return varieties.findAvailableVarieties().stream()
                .map(variety -> new FoodVarietyOption(variety.getId(), variety.getBrandId(), variety.getName()))
                .toList();
    }

    CatProfileOptionDto publishBrand(String name) {
        var brand = findOrPublishBrand(name);
        return new CatProfileOptionDto(brand.getId(), brand.getName());
    }

    CatProfileOptionDto publishVariety(String name, UUID brandId) {
        if (brandId == null || brands.findLockedById(brandId).filter(FoodBrand::isActive).isEmpty()) {
            throw new BadRequestException("An approved food brand is required");
        }
        var variety = findOrPublishVariety(name, brandId);
        if (!variety.isActive()) throw hiddenName();
        return new CatProfileOptionDto(variety.getId(), variety.getName());
    }

    List<ManagedCatProfileOption> managedOptions() {
        var result = new ArrayList<ManagedCatProfileOption>();
        brands.findAllByOrderByNameAscIdAsc().stream().map(FoodBrandService::managedBrand).forEach(result::add);
        varieties.findAllByOrderByNameAscIdAsc().stream().map(FoodBrandService::managedVariety).forEach(result::add);
        return result;
    }

    ManagedCatProfileOption changeOption(String field, UUID id, String name, Boolean active) {
        if (CatIntakeCatalog.FOOD_BRAND.equals(field)) {
            var brand = brands.findLockedById(id).orElseThrow(() -> new ResourceNotFoundException("Food brand", id));
            if (name != null) brand.rename(name, key(name));
            else brand.setActive(active);
            brands.flush();
            return managedBrand(brand);
        }
        var variety = varieties.findLockedById(id).orElseThrow(() -> new ResourceNotFoundException("Food variety", id));
        if (name != null) variety.rename(name, key(name));
        else variety.setActive(active);
        varieties.flush();
        return managedVariety(variety);
    }

    void deleteOption(String field, UUID id) {
        if (CatIntakeCatalog.FOOD_DETAIL.equals(field)) {
            var missing = new ResourceNotFoundException("Food variety", id);
            var brandId = varieties.findById(id).map(FoodVariety::getBrandId).orElseThrow(() -> missing);
            brands.findLockedById(brandId).orElseThrow(() -> missing);
            var variety = varieties.findLockedById(id).orElseThrow(() -> missing);
            requireUnusedVariety(id);
            varieties.delete(variety);
            return;
        }
        var brand = brands.findLockedById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Food brand", id));
        if (cats.existsByFoodBrandId(id) || reviews.referencesPendingOption(id)) {
            throw new CatCatalogOptionInUseException();
        }
        for (var variety : varieties.findLockedByBrandIdOrderById(id)) {
            requireUnusedVariety(variety.getId());
        }
        varieties.deleteVarietiesByBrandId(id);
        brands.delete(brand);
    }

    private void requireUnusedVariety(UUID id) {
        if (cats.existsByFoodVarietyId(id) || reviews.referencesPendingOption(id)) {
            throw new CatCatalogOptionInUseException();
        }
    }

    void lockSubmittedReferences(Map<String, Set<UUID>> references) {
        for (UUID id : references.getOrDefault(CatIntakeCatalog.FOOD_BRAND, Set.of())) {
            if (brands.findLockedById(id).isEmpty()) throw new CatIntakeCatalogChangedException(CatIntakeCatalog.FOOD_BRAND);
        }
        for (UUID id : references.getOrDefault(CatIntakeCatalog.FOOD_DETAIL, Set.of())) {
            if (varieties.findLockedById(id).isEmpty()) throw new CatIntakeCatalogChangedException(CatIntakeCatalog.FOOD_DETAIL);
        }
    }

    private static ManagedCatProfileOption managedBrand(FoodBrand brand) {
        return new ManagedCatProfileOption(brand.getId(), CatIntakeCatalog.FOOD_BRAND, brand.getName(), null,
                brand.isActive());
    }

    private static ManagedCatProfileOption managedVariety(FoodVariety variety) {
        return new ManagedCatProfileOption(variety.getId(), CatIntakeCatalog.FOOD_DETAIL, variety.getName(),
                variety.getBrandId(), variety.isActive());
    }

    boolean applyProfile(Cat cat, CatRequestDTO request, Map<String, UUID> reviewedOptions,
                         CatCatalogTextResolution textResolution) {
        UUID previousBrand = cat.getFoodBrandId();
        String previousBrandName = cat.getDisplayedFoodBrand();
        UUID varietyBrand = applyBrand(cat, request, reviewedOptions.get(FOOD_BRAND), textResolution);
        boolean linkedBrandChanged = !Objects.equals(previousBrand, cat.getFoodBrandId());
        boolean brandChanged = linkedBrandChanged || (previousBrand == null
                && !sameName(previousBrandName, cat.getDisplayedFoodBrand()));
        if (linkedBrandChanged) {
            cat.setFoodDetail(cat.getDisplayedFoodDetail());
            cat.setFoodVarietyId(null);
        }
        applyVariety(cat, request, reviewedOptions.get(FOOD_DETAIL), brandChanged, varietyBrand, textResolution);
        return brandChanged;
    }

    boolean containsFoodOption(UUID id) {
        return brands.existsById(id) || varieties.existsById(id);
    }

    private UUID applyBrand(Cat cat, CatRequestDTO request, UUID reviewedId, CatCatalogTextResolution textResolution) {
        String supplied = request.getFoodBrand();
        UUID brandId = reviewedId == null ? request.getFoodBrandId() : reviewedId;
        if (brandId != null) {
            if (brandId.equals(cat.getFoodBrandId())) return brandId;
            var brand = brands.findLockedById(brandId).orElse(null);
            if (brand == null || (!brand.isActive() && reviewedId == null)) {
                if (brand == null && (varieties.existsById(brandId) || profileOptions.existsById(brandId))) {
                    throw new BadRequestException(BRAND_UNAVAILABLE);
                }
                textResolution.addUnavailableSelection(FOOD_BRAND, supplied, BRAND_UNAVAILABLE);
                cat.setFoodBrand(supplied);
                cat.setFoodBrandId(null);
            } else {
                textResolution.checkLinkAllowed(FOOD_BRAND, textResolution.isResolvingSelectionAsText(FOOD_BRAND));
                cat.setFoodBrand(brand.getName());
                cat.setFoodBrandId(brand.getId());
            }
            // A variety selected with an unavailable brand still belongs to the submitted brand ID.
            return brandId;
        }
        if (!request.hasFoodBrandUpdate()) return cat.getFoodBrandId();
        boolean confirmingText = textResolution.isConfirmingText(FOOD_BRAND);
        boolean unlinked = request.isUnlinkedIntakeOption(FOOD_BRAND);
        if (!unlinked && sameName(cat.getDisplayedFoodBrand(), supplied)) {
            return cat.getFoodBrandId();
        }

        String name = cleanName(supplied);
        var brand = name == null || unlinked ? null
                : brands.findLockedByNormalizedKey(key(name)).filter(FoodBrand::isActive).orElse(null);
        if (brand != null) textResolution.checkLinkAllowed(FOOD_BRAND, confirmingText);
        cat.setFoodBrand(brand == null ? (name == null ? null : supplied) : brand.getName());
        cat.setFoodBrandId(brand == null ? null : brand.getId());
        return cat.getFoodBrandId();
    }

    private FoodBrand findOrPublishBrand(String name) {
        byte[] key = key(name);
        brands.insertIfAbsent(binaryId(UUID.randomUUID()), name, key);
        // In MySQL's repeatable-read transactions a locking read sees a concurrent insert.
        var brand = brands.findLockedByNormalizedKey(key).orElseThrow();
        if (!brand.isActive()) throw hiddenName();
        return brand;
    }

    private void applyVariety(Cat cat, CatRequestDTO request, UUID reviewedId, boolean brandChanged,
                              UUID varietyBrand, CatCatalogTextResolution textResolution) {
        String supplied = request.getFoodDetail();
        UUID selectedId = reviewedId == null ? request.getFoodVarietyId() : reviewedId;
        if (selectedId != null) {
            UUID submittedParent = request.getFoodVarietyBrandId();
            if (submittedParent != null && !submittedParent.equals(varietyBrand)) {
                throw new BadRequestException(WRONG_VARIETY_BRAND);
            }
            if (selectedId.equals(cat.getFoodVarietyId())) return;
            if (varietyBrand == null) throw new BadRequestException(BRAND_UNAVAILABLE);
            FoodBrand brand = cat.getFoodBrandId() == null ? null
                    : requireVarietyBrand(varietyBrand, reviewedId == null
                    && !textResolution.canResolveUnavailableSelection(FOOD_DETAIL));
            var variety = varieties.findLockedById(selectedId).orElse(null);
            if (variety == null && (brands.existsById(selectedId) || profileOptions.existsById(selectedId))) {
                throw new BadRequestException(VARIETY_UNAVAILABLE);
            }
            if (variety == null && submittedParent == null) {
                textResolution.checkUnavailableIntakeReplacement(FOOD_DETAIL);
                throw new BadRequestException(VARIETY_UNAVAILABLE);
            }
            if (variety != null && !variety.getBrandId().equals(varietyBrand)) {
                throw new BadRequestException(WRONG_VARIETY_BRAND);
            }
            if (variety == null || (reviewedId == null && (!variety.isActive() || brand == null || !brand.isActive()))) {
                textResolution.addUnavailableSelection(FOOD_DETAIL, supplied, VARIETY_UNAVAILABLE);
                cat.setFoodDetail(supplied);
                cat.setFoodVarietyId(null);
            } else {
                textResolution.checkLinkAllowed(FOOD_DETAIL, textResolution.isResolvingSelectionAsText(FOOD_DETAIL));
                setVariety(cat, variety);
            }
            return;
        }
        if (!request.hasFoodDetailUpdate()) return;
        boolean confirmingText = textResolution.isConfirmingText(FOOD_DETAIL);
        boolean unlinked = request.isUnlinkedIntakeOption(FOOD_DETAIL);
        if (!brandChanged && !unlinked && sameName(cat.getDisplayedFoodDetail(), supplied)) {
            return;
        }

        String name = cleanName(supplied);
        UUID brandId = cat.getFoodBrandId();
        FoodVariety variety = null;
        if (name != null && brandId != null && !unlinked
                && brands.findLockedById(brandId).filter(FoodBrand::isActive).isPresent()) {
            variety = varieties.findLockedByBrandIdAndNormalizedKey(brandId, key(name))
                    .filter(FoodVariety::isActive).orElse(null);
        }
        if (variety != null) {
            textResolution.checkLinkAllowed(FOOD_DETAIL, confirmingText);
            setVariety(cat, variety);
        } else {
            cat.setFoodDetail(name == null ? null : supplied.strip());
            cat.setFoodVarietyId(null);
        }
    }

    private FoodBrand requireVarietyBrand(UUID brandId, boolean requireActive) {
        var unavailable = new BadRequestException(BRAND_UNAVAILABLE);
        if (brandId == null) throw unavailable;
        return brands.findLockedById(brandId).filter(brand -> !requireActive || brand.isActive())
                .orElseThrow(() -> unavailable);
    }

    private FoodVariety findOrPublishVariety(String name, UUID brandId) {
        byte[] normalizedKey = key(name);
        varieties.insertIfAbsent(binaryId(UUID.randomUUID()), binaryId(brandId), name, normalizedKey);
        return varieties.findLockedByBrandIdAndNormalizedKey(brandId, normalizedKey).orElseThrow();
    }

    private void setVariety(Cat cat, FoodVariety variety) {
        cat.setFoodDetail(variety.getName());
        cat.setFoodVarietyId(variety.getId());
    }

}
