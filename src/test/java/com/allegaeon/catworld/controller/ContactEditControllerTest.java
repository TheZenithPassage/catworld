package com.allegaeon.catworld.controller;

import com.allegaeon.catworld.repository.OwnerRepository;
import com.allegaeon.catworld.repository.VetRepository;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = "spring.datasource.url=jdbc:h2:mem:contact_edits;DB_CLOSE_DELAY=-1;MODE=MySQL")
@AutoConfigureMockMvc
@ActiveProfiles("test")
class ContactEditControllerTest {
    @Autowired private MockMvc mvc;
    @Autowired private JsonMapper json;
    @Autowired private OwnerRepository owners;
    @Autowired private VetRepository vets;
    @Autowired private TransactionTemplate transactions;

    @ParameterizedTest
    @EnumSource(Contact.class)
    void preservesTheNewerPhoneAndReturnsTheCommittedVersion(Contact contact) throws Exception {
        JsonNode created = create(contact);
        String path = contact.path + "/" + created.path("id").asString();
        long baseline = created.path("editVersion").asLong();
        mvc.perform(get(path + "/detail").with(admin()))
                .andExpect(jsonPath("$." + contact.detail + ".editVersion").value(baseline));

        JsonNode firstSave = body(edit(path, payload(contact, "555-2222", null)
                .put("expectedEditVersion", baseline)).andExpect(status().isOk()));
        long latest = firstSave.path("editVersion").asLong();
        assertTrue(latest > baseline);

        ObjectNode draft = payload(contact, "555-1111", "Call before noon");
        edit(path, draft).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CONTACT_EDIT_STALE"));
        edit(path, draft.put("expectedEditVersion", baseline)).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CONTACT_EDIT_STALE"));
        mvc.perform(get(path).with(admin()))
                .andExpect(jsonPath("$." + contact.phone).value("555-2222"))
                .andExpect(jsonPath("$.notes").isEmpty())
                .andExpect(jsonPath("$.editVersion").value(latest));

        edit(path, draft.put(contact.phone, "555-2222").put("expectedEditVersion", latest))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$." + contact.phone).value("555-2222"))
                .andExpect(jsonPath("$.notes").value("Call before noon"))
                .andExpect(jsonPath("$.editVersion").value(latest + 1));
    }

    @ParameterizedTest
    @EnumSource(Contact.class)
    void refusesToOverwriteAnEditMadeThroughTheRepository(Contact contact) throws Exception {
        JsonNode created = create(contact);
        UUID id = UUID.fromString(created.path("id").asString());
        long version = created.path("editVersion").asLong();
        transactions.executeWithoutResult(transaction -> {
            switch (contact) {
                case OWNER -> owners.findById(id).orElseThrow().setPrimaryPhone("555-2222");
                case VET -> vets.findById(id).orElseThrow().setPhoneNumber("555-2222");
            }
        });
        String path = contact.path + "/" + id;

        edit(path, payload(contact, "555-1111", "New note").put("expectedEditVersion", version))
                .andExpect(status().isConflict());
        mvc.perform(get(path).with(admin()))
                .andExpect(jsonPath("$." + contact.phone).value("555-2222"))
                .andExpect(jsonPath("$.editVersion").value(version + 1));
    }

    @ParameterizedTest
    @EnumSource(Contact.class)
    void onlyOneOfTwoConcurrentSavesWithTheSameVersionSucceeds(Contact contact) throws Exception {
        JsonNode created = create(contact);
        String path = contact.path + "/" + created.path("id").asString();
        long baseline = created.path("editVersion").asLong();
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        try (var workers = Executors.newFixedThreadPool(2)) {
            var phone = workers.submit(() -> race(path, payload(contact, "555-2222", null)
                    .put("expectedEditVersion", baseline), ready, start));
            var notes = workers.submit(() -> race(path, payload(contact, "555-1111", "Draft note")
                    .put("expectedEditVersion", baseline), ready, start));
            assertTrue(ready.await(5, TimeUnit.SECONDS));
            start.countDown();

            int phoneStatus = phone.get(15, TimeUnit.SECONDS);
            int notesStatus = notes.get(15, TimeUnit.SECONDS);
            assertTrue(phoneStatus == 200 || phoneStatus == 409);
            assertEquals(phoneStatus == 200 ? 409 : 200, notesStatus);
            mvc.perform(get(path).with(admin()))
                    .andExpect(jsonPath("$.editVersion").value(baseline + 1))
                    .andExpect(jsonPath("$." + contact.phone).value(phoneStatus == 200 ? "555-2222" : "555-1111"));
        }
    }

    private int race(String path, ObjectNode request, CountDownLatch ready, CountDownLatch start) throws Exception {
        ready.countDown();
        assertTrue(start.await(5, TimeUnit.SECONDS));
        return edit(path, request).andReturn().getResponse().getStatus();
    }

    private JsonNode create(Contact contact) throws Exception {
        return body(mvc.perform(post(contact.path).with(admin())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload(contact, "555-1111", null).toString()))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.editVersion").isNumber()));
    }

    private ObjectNode payload(Contact contact, String phone, String notes) {
        return json.createObjectNode().put(contact.name, "Sample contact").put(contact.phone, phone).put("notes", notes);
    }

    private ResultActions edit(String path, ObjectNode request) throws Exception {
        return mvc.perform(put(path).with(admin()).contentType(MediaType.APPLICATION_JSON).content(request.toString()));
    }

    private JsonNode body(ResultActions result) {
        return json.readTree(result.andReturn().getResponse().getContentAsByteArray());
    }

    private RequestPostProcessor admin() {
        return user("test-admin").roles("ADMIN");
    }

    private enum Contact {
        OWNER("/api/owners", "owner", "fullName", "primaryPhone"),
        VET("/api/vets", "vet", "name", "phoneNumber");

        private final String path;
        private final String detail;
        private final String name;
        private final String phone;

        Contact(String path, String detail, String name, String phone) {
            this.path = path;
            this.detail = detail;
            this.name = name;
            this.phone = phone;
        }
    }
}
