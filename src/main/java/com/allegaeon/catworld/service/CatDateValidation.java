package com.allegaeon.catworld.service;

import com.allegaeon.catworld.dto.CatRequestDTO;
import com.allegaeon.catworld.model.Cat;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validator;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;

@Component
@RequiredArgsConstructor
class CatDateValidation {
    private final Validator validator;

    Map<String, String> errors(CatRequestDTO request, Cat current) {
        Map<String, String> errors = new LinkedHashMap<>();
        for (var violation : validator.validate(request, CatRequestDTO.DateLimits.class)) {
            if (!isUnchangedDate(violation, current)) {
                errors.put(violation.getPropertyPath().toString(), violation.getMessage());
            }
        }
        return errors;
    }

    private static boolean isUnchangedDate(ConstraintViolation<CatRequestDTO> violation, Cat current) {
        if (current == null) {
            return false;
        }
        CatRequestDTO request = violation.getRootBean();
        return switch (violation.getPropertyPath().toString()) {
            case "birthDate" -> Objects.equals(request.getBirthDate(), current.getBirthDate());
            case "birthYearPastOrPresent" -> Objects.equals(request.getBirthYear(), current.getBirthYear());
            case "lastInternalDewormingDate" -> Objects.equals(request.getLastInternalDewormingDate(),
                    current.getLastInternalDewormingDate());
            case "lastExternalDewormingDate" -> Objects.equals(request.getLastExternalDewormingDate(),
                    current.getLastExternalDewormingDate());
            case "lastTripleFelineDate" -> Objects.equals(request.getLastTripleFelineDate(),
                    current.getLastTripleFelineDate());
            case "lastRabiesDate" -> Objects.equals(request.getLastRabiesDate(), current.getLastRabiesDate());
            default -> false;
        };
    }
}
