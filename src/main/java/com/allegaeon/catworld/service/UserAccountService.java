package com.allegaeon.catworld.service;

import com.allegaeon.catworld.dto.lookup.*;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;

import com.allegaeon.catworld.dto.UserAccountCreateRequestDTO;
import com.allegaeon.catworld.dto.UserAccountResponseDTO;
import com.allegaeon.catworld.exception.BadRequestException;
import com.allegaeon.catworld.exception.ConflictException;
import com.allegaeon.catworld.exception.ForbiddenException;
import com.allegaeon.catworld.exception.ResourceNotFoundException;
import com.allegaeon.catworld.mapper.UserAccountMapper;
import com.allegaeon.catworld.model.UserAccount;
import com.allegaeon.catworld.model.UserRole;
import com.allegaeon.catworld.repository.CatRepository;
import com.allegaeon.catworld.repository.NightlyReferenceRateChangeRepository;
import com.allegaeon.catworld.repository.OwnerRepository;
import com.allegaeon.catworld.repository.StayRepository;
import com.allegaeon.catworld.repository.StayPricingDecisionRepository;
import com.allegaeon.catworld.repository.StayAgreedAmountCorrectionRepository;
import com.allegaeon.catworld.repository.StayPaymentRepository;
import com.allegaeon.catworld.repository.StayPaymentEditRepository;
import com.allegaeon.catworld.repository.StayPaymentAnnulmentRepository;
import com.allegaeon.catworld.repository.StayPaymentRemovalRepository;
import com.allegaeon.catworld.repository.UserAccountRepository;
import com.allegaeon.catworld.repository.VetRepository;
import com.allegaeon.catworld.security.CurrentUserAccountService;
import com.allegaeon.catworld.security.NewPasswordPolicy;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

@RequiredArgsConstructor
@Service
public class UserAccountService implements IUserAccountService {

    private final UserAccountRepository userAccountRepository;
    private final UserAccountMapper userAccountMapper;
    private final PasswordEncoder passwordEncoder;
    private final CurrentUserAccountService currentUserAccountService;
    private final OwnerRepository ownerRepository;
    private final CatRepository catRepository;
    private final VetRepository vetRepository;
    private final StayRepository stayRepository;
    private final NightlyReferenceRateChangeRepository nightlyReferenceRateChangeRepository;
    private final StayPricingDecisionRepository stayPricingDecisionRepository;
    private final StayAgreedAmountCorrectionRepository correctionRepository;
    private final StayPaymentRepository stayPaymentRepository;
    private final StayPaymentEditRepository stayPaymentEditRepository;
    private final StayPaymentAnnulmentRepository stayPaymentAnnulmentRepository;
    private final StayPaymentRemovalRepository stayPaymentRemovalRepository;
    private final Optional<DemoActivityService> demoActivity;

    @Override
    @Transactional(readOnly = true)
    public LookupPage<AccountLookupItem> searchUsers(String query, int page) {
        if (page < 0 || query == null || query.trim().isEmpty()) {
            throw new BadRequestException("A non-empty query and non-negative page are required");
        }
        String escaped = query.trim().replace("!", "!!").replace("%", "!%").replace("_", "!_");
        var result = userAccountRepository.searchLookup(escaped,
                PageRequest.of(page, 5, Sort.by("username", "id")));
        return new LookupPage<>(result.stream().map(user ->
                new AccountLookupItem(user.getId(), user.getUsername())).toList(),
                page, 5, result.getTotalElements());
    }

    @Override
    @Transactional(readOnly = true)
    public AccountLookupItem getUserLookup(UUID id) {
        var user = userAccountRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("User account", id));
        return new AccountLookupItem(user.getId(), user.getUsername());
    }

    @Override
    @Transactional(readOnly = true)
    public List<UserAccountResponseDTO> getAllUsers() {
        return userAccountRepository.findAll().stream()
                .map(userAccountMapper::toResponseDTO)
                .toList();
    }

    @Override
    @Transactional
    public UserAccountResponseDTO createUser(UserAccountCreateRequestDTO request) {
        String username = normalizeUsername(request.getUsername());
        if (userAccountRepository.existsByUsername(username)) {
            throw new ConflictException("User account with username " + username + " already exists");
        }

        NewPasswordPolicy.validate(request.getPassword());
        UserAccount userAccount = userAccountMapper.toEntity(
                request,
                username,
                passwordEncoder.encode(request.getPassword())
        );

        try {
            return userAccountMapper.toResponseDTO(userAccountRepository.saveAndFlush(userAccount));
        } catch (DataIntegrityViolationException exception) {
            throw new ConflictException("User account with username " + username + " already exists");
        }
    }

    @Override
    @Transactional
    public UserAccountResponseDTO changeRole(UUID id, UserRole role) {
        getMutableEntity(id);
        if (role == UserRole.STAFF) {
            validateCurrentAdminRetainsAccess(id);
            validateAnotherEnabledAdminExists(id);
        }

        userAccountRepository.updateRole(id, role, Instant.now());
        return userAccountMapper.toResponseDTO(getEntity(id));
    }

    @Override
    @Transactional
    public UserAccountResponseDTO changeEnabled(UUID id, boolean enabled) {
        getMutableEntity(id);
        if (!enabled) {
            validateCurrentAdminRetainsAccess(id);
            validateAnotherEnabledAdminExists(id);
        }

        userAccountRepository.updateEnabled(id, enabled, Instant.now());
        return userAccountMapper.toResponseDTO(getEntity(id));
    }

    @Override
    @Transactional
    public void deleteUser(UUID id) {
        UserAccount target = getMutableEntity(id);
        UserAccount currentUser = currentUserAccountService.getCurrentUserAccount();

        if (Objects.equals(target.getId(), currentUser.getId())) {
            throw new ForbiddenException("Administrators cannot delete their own account");
        }

        if (hasCreatorReferences(id)) {
            throw new ConflictException("User account cannot be deleted while operational records reference it");
        }

        validateAnotherEnabledAdminExists(target.getId());

        try {
            userAccountRepository.delete(target);
            userAccountRepository.flush();
        } catch (DataIntegrityViolationException | OptimisticLockingFailureException exception) {
            throw new ConflictException("User account cannot be deleted because of a data conflict");
        }
    }

    private UserAccount getEntity(UUID id) {
        return userAccountRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("User account", id));
    }

    private UserAccount getMutableEntity(UUID id) {
        UserAccount target = getEntity(id);
        if (demoActivity.map(activity -> activity.sharedUsername().equals(target.getUsername())).orElse(false)) {
            throw new ForbiddenException("The shared demo account cannot be modified");
        }
        return target;
    }

    private void validateAnotherEnabledAdminExists(UUID targetId) {
        boolean anotherEnabledAdminExists =
                userAccountRepository.findEnabledByRoleForUpdate(UserRole.ADMIN).stream()
                        .anyMatch(administrator -> !Objects.equals(administrator.getId(), targetId));

        if (!anotherEnabledAdminExists) {
            throw new ConflictException("At least one enabled ADMIN account is required");
        }
    }

    private void validateCurrentAdminRetainsAccess(UUID targetId) {
        UserAccount currentUser = currentUserAccountService.getCurrentUserAccount();
        if (Objects.equals(currentUser.getId(), targetId)) {
            throw new ConflictException("Administrators cannot remove their own administrative access");
        }
    }

    private boolean hasCreatorReferences(UUID id) {
        return ownerRepository.existsByCreatedBy_Id(id)
                || catRepository.existsByCreatedBy_Id(id)
                || vetRepository.existsByCreatedBy_Id(id)
                || stayRepository.existsByCreatedBy_Id(id)
                || nightlyReferenceRateChangeRepository.existsByChangedBy_Id(id)
                || stayPricingDecisionRepository.existsByDecidedBy_Id(id)
                || correctionRepository.existsByDecidedBy_Id(id)
                || stayPaymentRepository.existsByRegisteredBy_Id(id)
                || stayPaymentEditRepository.existsByEditedBy_Id(id)
                || stayPaymentEditRepository.existsByRegisteredBy_Id(id)
                || stayPaymentAnnulmentRepository.existsByAnnulledBy_Id(id)
                || stayPaymentAnnulmentRepository.existsByRegisteredBy_Id(id)
                || stayPaymentRemovalRepository.existsByRegisteredBy_Id(id)
                || stayPaymentRemovalRepository.existsByRemovedBy_Id(id);
    }

    private String normalizeUsername(String username) {
        if (username == null || username.isBlank()) {
            throw new BadRequestException("Username is required");
        }
        return username.trim().toLowerCase(Locale.ROOT);
    }
}
