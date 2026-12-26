package com.allegaeon.catworld.controller;

import com.allegaeon.catworld.dto.StayQuoteRequestDTO;
import com.allegaeon.catworld.dto.StayQuoteRequestDTO.LitterMode;
import com.allegaeon.catworld.dto.StayQuoteResponseDTO;
import com.allegaeon.catworld.dto.StayQuoteResponseDTO.LitterEstimate;
import com.allegaeon.catworld.dto.StayQuoteResponseDTO.RateOption;
import com.allegaeon.catworld.service.StayQuoteService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(StayQuoteController.class)
class StayQuoteControllerTest {
    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private StayQuoteService quotes;

    @Test
    void previewsAQuoteFromDatesAndCatCountWithAmountsSerializedAsStrings() throws Exception {
        var date = LocalDate.parse("2026-12-01");
        var start = LocalDateTime.parse("2026-12-05T10:00");
        var end = LocalDateTime.parse("2026-12-06T10:00");
        var request = new StayQuoteRequestDTO(start, end, 2, null, null, false, false, false,
                LitterMode.ESTIMATE_PENDING, null, null, new BigDecimal("-1000"), "Descuento");
        var rate = new BigDecimal("53000");
        when(quotes.preview(request)).thenReturn(new StayQuoteResponseDTO(1,
                List.of(new RateOption(date, 1, rate)), false, date, rate, rate, null,
                BigDecimal.ZERO, false, LitterMode.ESTIMATE_PENDING, BigDecimal.ZERO,
                new LitterEstimate(BigDecimal.ONE, new BigDecimal("7000"), new BigDecimal("7000")),
                new BigDecimal("-1000"), "Descuento", rate, new BigDecimal("52000"), null, "preview-version"));

        mockMvc.perform(post("/api/stays/quote-preview").contentType(MediaType.APPLICATION_JSON).content("""
                {
                  "startAt": "2026-12-05T10:00",
                  "endAt": "2026-12-06T10:00",
                  "catCount": 2,
                  "litterMode": "ESTIMATE_PENDING",
                  "adjustmentAmount": "-1000",
                  "adjustmentReason": "Descuento"
                }
                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rateOptions[0].effectiveFrom").value("2026-12-01"))
                .andExpect(jsonPath("$.rateOptions[0].nightlyRate").isString())
                .andExpect(jsonPath("$.litterEstimate.quantityKg").value("1"))
                .andExpect(jsonPath("$.litterAmount").value("0"))
                .andExpect(jsonPath("$.total").value("52000"))
                .andExpect(jsonPath("$.version").value("preview-version"));
    }

    @Test
    void rejectsAMissingCatCountBeforeCalculating() throws Exception {
        mockMvc.perform(post("/api/stays/quote-preview").contentType(MediaType.APPLICATION_JSON).content("""
                {"startAt":"2026-12-05T10:00","endAt":"2026-12-06T10:00"}
                """))
                .andExpect(status().isBadRequest());

        verifyNoInteractions(quotes);
    }
}
