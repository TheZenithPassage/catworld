package com.allegaeon.catworld.controller;

import com.allegaeon.catworld.dto.NightlyReferenceRateResponseDTO;
import com.allegaeon.catworld.model.NightlyReferenceRateKey;
import com.allegaeon.catworld.service.INightlyReferenceRateService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = {
        "catworld.security.username=test-admin",
        "catworld.security.password=bootstrap-test-fixture",
        "catworld.security.cors-allowed-origins=http://localhost:4200"
})
@AutoConfigureMockMvc
@ActiveProfiles("test")
class NightlyReferenceRateControllerSecurityTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private INightlyReferenceRateService nightlyReferenceRateService;

    @Test
    void adminAndStaffCanReadCurrentRates() throws Exception {
        when(nightlyReferenceRateService.getCurrentRates()).thenReturn(List.of(
                response(NightlyReferenceRateKey.ONE_CAT),
                response(NightlyReferenceRateKey.ONE_CAT_7_TO_14),
                response(NightlyReferenceRateKey.ONE_CAT_15_TO_29),
                response(NightlyReferenceRateKey.ONE_CAT_30_PLUS),
                response(NightlyReferenceRateKey.TWO_CATS),
                response(NightlyReferenceRateKey.THREE_PLUS_CATS)
        ));

        mockMvc.perform(get("/api/nightly-reference-rates")
                        .with(user("admin").roles("ADMIN")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(6));

        mockMvc.perform(get("/api/nightly-reference-rates")
                        .with(user("staff").roles("STAFF")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(6));
    }

    @Test
    void adminCanMutateAndStaffIsDenied() throws Exception {
        when(nightlyReferenceRateService.configureRate(
                NightlyReferenceRateKey.ONE_CAT,
                new BigDecimal("12")))
                .thenReturn(response(NightlyReferenceRateKey.ONE_CAT));

        mockMvc.perform(put("/api/nightly-reference-rates/ONE_CAT")
                        .with(user("admin").roles("ADMIN"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nightlyRate\":12}"))
                .andExpect(status().isOk());

        mockMvc.perform(put("/api/nightly-reference-rates/ONE_CAT")
                        .with(user("staff").roles("STAFF"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nightlyRate\":12}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error").value("Forbidden"));

        verify(nightlyReferenceRateService).configureRate(
                NightlyReferenceRateKey.ONE_CAT,
                new BigDecimal("12"));
    }

    @Test
    void staffCanReadPeriodsButOnlyAdminCanCreateThem() throws Exception {
        mockMvc.perform(get("/api/nightly-reference-rates/periods")
                        .with(user("staff").roles("STAFF")))
                .andExpect(status().isOk());

        String request = "{\"effectiveFrom\":\"2027-01-01\",\"rates\":{\"ONE_CAT\":\"1000\"}}";
        mockMvc.perform(post("/api/nightly-reference-rates/periods")
                        .with(user("staff").roles("STAFF"))
                        .contentType(MediaType.APPLICATION_JSON).content(request))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/nightly-reference-rates/periods")
                        .with(user("admin").roles("ADMIN"))
                        .contentType(MediaType.APPLICATION_JSON).content(request))
                .andExpect(status().isCreated());

        mockMvc.perform(put("/api/nightly-reference-rates/periods/2027-01-01/ONE_CAT")
                        .with(user("admin").roles("ADMIN"))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"nightlyRate\":\"1100\"}"))
                .andExpect(status().isOk());
        verify(nightlyReferenceRateService).configureRate(
                LocalDate.of(2027, 1, 1), NightlyReferenceRateKey.ONE_CAT, new BigDecimal("1100"));
    }

    @Test
    void anonymousReadAndMutationReceiveAuthenticationChallenge() throws Exception {
        mockMvc.perform(get("/api/nightly-reference-rates"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("Unauthorized"));

        mockMvc.perform(put("/api/nightly-reference-rates/ONE_CAT")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"nightlyRate\":12}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("Unauthorized"));

        verify(nightlyReferenceRateService, never())
                .configureRate(org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any());
    }

    private NightlyReferenceRateResponseDTO response(NightlyReferenceRateKey key) {
        return NightlyReferenceRateResponseDTO.builder()
                .key(key)
                .nightlyRate(new BigDecimal("10"))
                .build();
    }
}
