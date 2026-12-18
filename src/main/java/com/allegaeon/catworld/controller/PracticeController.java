package com.allegaeon.catworld.controller;

import com.allegaeon.catworld.practice.PracticeRequestFilter;
import com.allegaeon.catworld.practice.PracticeRuns;
import com.allegaeon.catworld.security.DatabaseUserDetailsService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/practice")
@RequiredArgsConstructor
class PracticeController {
    private final PracticeRuns runs;

    @GetMapping("/status")
    Status status() {
        return new Status(runs.enabled());
    }

    @PostMapping("/runs")
    @ResponseStatus(HttpStatus.CREATED)
    Handle allocate(Authentication authentication,
                    @RequestHeader(value = PracticeRequestFilter.HANDLE_HEADER, required = false) String previousHandle) {
        return new Handle(runs.allocate(DatabaseUserDetailsService.authenticatedAccountId(authentication), previousHandle));
    }

    @DeleteMapping("/runs/current")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void release(Authentication authentication,
                 @RequestHeader(value = PracticeRequestFilter.HANDLE_HEADER, required = false) String handle) {
        runs.release(DatabaseUserDetailsService.authenticatedAccountId(authentication), handle);
    }

    record Status(boolean enabled) {}
    record Handle(String handle) {}
}
