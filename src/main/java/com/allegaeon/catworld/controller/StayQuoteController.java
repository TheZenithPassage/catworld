package com.allegaeon.catworld.controller;

import com.allegaeon.catworld.dto.StayQuoteRequestDTO;
import com.allegaeon.catworld.dto.StayQuoteResponseDTO;
import com.allegaeon.catworld.service.StayQuoteService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class StayQuoteController {
    private final StayQuoteService quotes;

    @PostMapping("/api/stays/quote-preview")
    public StayQuoteResponseDTO preview(@Valid @RequestBody StayQuoteRequestDTO request) {
        return quotes.preview(request);
    }
}
