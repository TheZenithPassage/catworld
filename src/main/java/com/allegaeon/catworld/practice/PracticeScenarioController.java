package com.allegaeon.catworld.practice;

import com.allegaeon.catworld.model.UserRole;
import com.allegaeon.catworld.security.CurrentUserAccountService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.Map;

@RestController
@RequiredArgsConstructor
class PracticeScenarioController {
    private final PracticeDeskScenario desk;
    private final PracticeFinanceScenarios finance;
    private final PracticeFamilyScenarios family;
    private final CurrentUserAccountService currentUser;
    private final TransactionTemplate transactions;

    record Scenario(@NotNull LocalDate referenceDate, @NotNull @Size(max = 32) String scenario) {}

    @PostMapping("/api/practice/runs/current/scenario")
    public Map<String, String> prepare(@Valid @RequestBody Scenario request) {
        if (!PracticeContext.active()) {
            throw new PracticeRuns.Failure(PracticeError.PRACTICE_EXPIRED);
        }
        LocalDate date = request.referenceDate();
        if (date.getYear() < 1004 || date.getYear() > 9998) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        var prepared = PracticeContext.preparedScenarios();
        synchronized (prepared) {
            if (prepared.referenceDate != null
                    && (!prepared.referenceDate.equals(date) || prepared.role != PracticeContext.role())) {
                throw new PracticeRuns.Failure(PracticeError.PRACTICE_EXPIRED);
            }
            // Publish prerequisite IDs only after the transaction that creates them commits.
            var fixtures = new HashMap<>(prepared.fixtures);
            var result = transactions.execute(status -> {
                // Resolve the practice actor even for cached fixtures so a lost database expires the run.
                currentUser.getCurrentUserAccount();
                return prepare(request.scenario(), date, fixtures);
            });
            prepared.fixtures.putAll(fixtures);
            prepared.referenceDate = date;
            prepared.role = PracticeContext.role();
            return result;
        }
    }

    private Map<String, String> prepare(String scenario, LocalDate date, Map<String, Map<String, String>> fixtures) {
        return switch (scenario) {
            case "desk" -> fixtures.computeIfAbsent("desk", key -> desk.prepare(date));
            case "finance", "deposit", "agreed", "settled" -> {
                fixtures.computeIfAbsent("desk", key -> desk.prepare(date));
                yield finance.prepare(scenario, date);
            }
            case "family", "family-second", "reply", "review-second", "family-complete" ->
                    prepareFamily(scenario, date, fixtures);
            default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unknown practice scenario");
        };
    }

    private Map<String, String> prepareFamily(String scenario, LocalDate date,
                                               Map<String, Map<String, String>> fixtures) {
        var household = fixtures.computeIfAbsent("family", key -> family.prepare(key, date, Map.of()));
        if (scenario.equals("family")) return household;

        boolean needsReply = scenario.equals("review-second")
                || (scenario.equals("family-complete") && PracticeContext.role() == UserRole.ADMIN);
        var prerequisites = needsReply
                ? fixtures.computeIfAbsent("reply", key -> family.prepare(key, date, household))
                : household;
        return fixtures.computeIfAbsent(scenario, key -> family.prepare(key, date, prerequisites));
    }
}
