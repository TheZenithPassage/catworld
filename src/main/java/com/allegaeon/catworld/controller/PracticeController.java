package com.allegaeon.catworld.controller;

import com.allegaeon.catworld.practice.PracticeBrowserSession;
import com.allegaeon.catworld.practice.PracticeRequestFilter;
import com.allegaeon.catworld.practice.PracticeRuns;
import com.allegaeon.catworld.security.DatabaseUserDetailsService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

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
    Handle allocate(Authentication authentication, HttpServletRequest request,
                    @RequestHeader(value = PracticeRequestFilter.HANDLE_HEADER, required = false) String previousHandle,
                    @RequestBody(required = false) Start start) {
        var owner = PracticeBrowserSession.owner(request, runs,
                DatabaseUserDetailsService.authenticatedAccountId(authentication));
        return new Handle(runs.allocate(owner, previousHandle, start == null ? null : start.attemptId()));
    }

    @DeleteMapping("/runs/current")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void release(Authentication authentication, HttpServletRequest request,
                 @RequestHeader(value = PracticeRequestFilter.HANDLE_HEADER, required = false) String handle,
                 @RequestBody(required = false) Start start) {
        var owner = PracticeBrowserSession.owner(request, runs,
                DatabaseUserDetailsService.authenticatedAccountId(authentication));
        runs.release(owner, handle, start == null ? null : start.attemptId());
    }

    record Status(boolean enabled) {}
    record Handle(String handle) {}
    record Start(UUID attemptId) {}
}
