package com.allegaeon.catworld.dto;

import com.allegaeon.catworld.model.UserRole;

import java.util.UUID;

public record AuthUserResponseDTO(String username, UserRole role, UUID accountId) {
}
