package com.allegaeon.catworld.security;

import com.allegaeon.catworld.model.UserAccount;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityNotFoundException;
import jakarta.persistence.LockModeType;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.UUID;

@Component
@RequiredArgsConstructor
class StaffAccountLock {
    private final EntityManager entities;

    UserAccount forUpdate(UUID id) {
        var account = entities.find(UserAccount.class, id);
        if (account == null) return null;
        try {
            // Refresh accounts already read by the session filter or by the username lookup.
            entities.refresh(account, LockModeType.PESSIMISTIC_WRITE);
            return account;
        } catch (EntityNotFoundException removed) {
            return null;
        }
    }
}
