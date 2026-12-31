package com.allegaeon.catworld.service;

import com.allegaeon.catworld.controller.PublicSiteMemoriesController;
import com.allegaeon.catworld.exception.ConflictException;
import com.allegaeon.catworld.model.Stay;
import com.allegaeon.catworld.model.StayStatus;
import com.allegaeon.catworld.practice.PracticeRequestFilter;
import com.allegaeon.catworld.repository.StayRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockMultipartHttpServletRequestBuilder;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.multipart.MultipartResolver;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

import java.io.IOException;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.nio.file.attribute.PosixFileAttributeView;
import java.nio.file.attribute.PosixFilePermission;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {
        "catworld.public-site.enabled=true",
        "catworld.instagram.public-origin=https://site.example.test",
        "spring.datasource.url=jdbc:h2:mem:catworld_memories_test;DB_CLOSE_DELAY=-1;MODE=MySQL"
})
@AutoConfigureMockMvc
@ActiveProfiles("test")
class PublicSiteMemoriesTest {
    private static final String API = "/api/admin/public-site/memories";
    private static final String TITLE = "Patio al sol";
    private static final String CAPTION = "Un recuerdo autorizado";
    private static final String PERMALINK = "https://www.instagram.com/reel/demo_C-0/";
    private static final byte[] VIDEO_HEADER = {0, 0, 0, 16, 'f', 't', 'y', 'p', 'm', 'p', '4', '2', 0, 0, 0, 0};
    private static final byte[] RAW_COVER = {(byte) 0xff, (byte) 0xd8, (byte) 0xff, 1};
    private static final byte[] NORMALIZED_COVER = {(byte) 0xff, (byte) 0xd8, (byte) 0xff, 2};
    private static final Instant NOW = Instant.parse("2026-01-02T18:00:00Z");
    private static final ZoneId ZONE = ZoneId.of("America/Argentina/Buenos_Aires");

    @TempDir
    static Path directory;

    @DynamicPropertySource
    static void storage(DynamicPropertyRegistry registry) {
        registry.add("catworld.public-site.directory", () -> directory.resolve("site").toString());
    }

    @Autowired MockMvc mvc;
    @Autowired PublicSiteMemories memories;
    @Autowired ObjectMapper json;
    @Autowired TestClock clock;
    @MockitoBean StayRepository stays;
    @MockitoBean InstagramReels instagram;
    @MockitoBean ReelTransferStorage transfers;
    @MockitoBean LibVipsCatPhotoNormalizer normalizer;
    @MockitoBean TaskScheduler scheduler;
    @MockitoSpyBean MultipartResolver multipart;

    UUID stayId;

    @BeforeEach
    void setUp() {
        clock.now = NOW;
        stayId = UUID.randomUUID();
        mockStay(stayId, NOW.minusSeconds(86400), NOW, StayStatus.RESERVED, false);
        when(instagram.configured()).thenReturn(true);
        when(transfers.available(any())).thenAnswer(invocation -> {
            Files.createDirectories(invocation.getArgument(0, Path.class));
            return true;
        });
        when(normalizer.normalize(any(MultipartFile.class)))
                .thenReturn(new NormalizedCatPhoto(NORMALIZED_COVER, 1, 1, "fixture"));
    }

    @Test
    void routesRequireAdminAndRejectPracticeBeforeUsingTheBusinessStay() throws Exception {
        for (var request : List.of(get(API), get(API + "/published"), post(API),
                put(API + "/{id}/visibility", UUID.randomUUID()),
                post(API + "/{id}/permalink", UUID.randomUUID()))) {
            mvc.perform(request).andExpect(status().isUnauthorized());
            mvc.perform(request.with(user("staff").roles("STAFF"))).andExpect(status().isForbidden());
            mvc.perform(request.with(user("admin").roles("ADMIN")).queryParam("practice", "true")
                            .header(PracticeRequestFilter.HANDLE_HEADER, "synthetic-handle"))
                    .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("PRACTICE_FORBIDDEN"));
        }
        verifyNoInteractions(stays, instagram);
    }

    @Test
    void rejectsVideoBeforeParsingMultipartWhenTemporaryStorageIsUnavailable() throws Exception {
        doReturn(false).when(transfers).available(any());
        mvc.perform(post(API).with(user("admin").roles("ADMIN"))
                        .contentType("multipart/form-data; boundary=fixture")
                        .content("--fixture--\r\n"))
                .andExpect(status().isServiceUnavailable());
        verify(multipart, never()).resolveMultipart(any());
        verifyNoInteractions(stays, instagram, normalizer);
    }

    @Test
    void routesDoNotRegisterInDemoOrWithoutTheEditorialFeature() {
        var context = new ApplicationContextRunner().withUserConfiguration(
                PublicSiteMemoriesController.class, PublicSiteMemories.class);
        context.run(application -> assertFalse(application.containsBean("publicSiteMemoriesController")));
        context.withPropertyValues("catworld.public-site.enabled=true", "catworld.demo.enabled=true")
                .run(application -> assertFalse(application.containsBean("publicSiteMemoriesController")));
        context.withPropertyValues("catworld.public-site.enabled=true")
                .withInitializer(application -> application.getEnvironment().setActiveProfiles("demo"))
                .run(application -> assertFalse(application.containsBean("publicSiteMemoriesController")));
    }

    @Test
    void usesTheActualBusinessScheduleAndExplicitConsentBeforeCreatingAnything() throws Exception {
        UUID upcoming = UUID.randomUUID();
        UUID staying = UUID.randomUUID();
        UUID cancelled = UUID.randomUUID();
        UUID historic = UUID.randomUUID();
        mockStay(upcoming, NOW.plusSeconds(1), NOW.plusSeconds(3600), StayStatus.RESERVED, false);
        mockStay(staying, NOW.minusSeconds(3600), NOW.plusSeconds(1), StayStatus.RESERVED, false);
        mockStay(cancelled, NOW.minusSeconds(3600), NOW, StayStatus.RESERVED, true);
        mockStay(historic, NOW.minusSeconds(3600), NOW.plusSeconds(1), StayStatus.CHECKED_OUT, false);
        list(historic).andExpect(status().isOk());
        for (UUID ineligible : List.of(upcoming, staying, cancelled)) {
            list(ineligible).andExpect(status().isConflict());
            mvc.perform(upload(UUID.randomUUID(), ineligible, "true", "true", video(), cover()))
                    .andExpect(status().isConflict());
        }
        UUID missing = UUID.randomUUID();
        list(missing).andExpect(status().isNotFound());
        mvc.perform(upload(UUID.randomUUID(), missing, "true", "true", video(), cover()))
                .andExpect(status().isNotFound());
        mvc.perform(upload(UUID.randomUUID(), stayId, "true", "false", video(), cover()))
                .andExpect(status().isBadRequest());
        mvc.perform(upload(UUID.randomUUID(), stayId, "true", "true",
                        new MockMultipartFile("video", "fake.mp4", "video/mp4", new byte[16]), cover()))
                .andExpect(status().isBadRequest());
        mvc.perform(upload(UUID.randomUUID(), stayId, "true", "true", video(),
                        new MockMultipartFile("cover", "private.jpg", "image/jpeg", new byte[512 * 1024 + 1])))
                .andExpect(status().isBadRequest());
        when(instagram.configured()).thenReturn(false);
        list(stayId).andExpect(status().isOk()).andExpect(jsonPath("$.configured").value(false));
        postMemory(UUID.randomUUID(), true).andExpect(status().isServiceUnavailable());
        verify(instagram, never()).create(any(), anyString());
        verifyNoInteractions(normalizer);
    }

    @Test
    void publishesOnlyAnOpaqueCoverAndLinkAndLetsAdminHideWithoutTheStay() throws Exception {
        UUID id = UUID.randomUUID();
        when(instagram.create(any(), eq(CAPTION))).thenAnswer(invocation -> {
            URI transfer = invocation.getArgument(0);
            assertTrue(transfer.toString().matches("https://site\\.example\\.test/reel-transfer/[0-9a-f-]{36}\\.mp4"));
            Path staged = site().resolve(transfer.getPath().substring(1));
            assertArrayEquals(VIDEO_HEADER, Files.readAllBytes(staged));
            assertReadableByStaticServer(staged);
            return "container";
        });
        when(instagram.status("container")).thenReturn(InstagramReels.State.PROCESSING, InstagramReels.State.FINISHED);
        when(instagram.publish("container")).thenAnswer(invocation -> {
            assertTransferEmpty(site());
            assertEquals("UNCONFIRMED", json.readTree(Files.readString(journal(site()))).get(0).get("status").asString());
            return "media";
        });
        when(instagram.permalink("media")).thenReturn(PERMALINK);

        postMemory(id, true).andExpect(status().isOk()).andExpect(jsonPath("$.id").value(id.toString()))
                .andExpect(jsonPath("$.status").value("PROCESSING")).andExpect(jsonPath("$.onWebsite").value(false));
        postMemory(id, false).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("PROCESSING"));
        list(stayId).andExpect(jsonPath("$.items[0].status").value("PROCESSING"));
        listPublished().andExpect(jsonPath("$.items[?(@.id == '%s')]".formatted(id)).isEmpty());
        verify(instagram, never()).status(anyString());
        verify(instagram, never()).publish(anyString());
        visibility(id, true).andExpect(status().isConflict());

        memories.advance();
        list(stayId).andExpect(jsonPath("$.items[0].status").value("PROCESSING"));
        assertNoPublicMemories();
        memories.advance();
        list(stayId).andExpect(jsonPath("$.items[0].status").value("PUBLISHED"))
                .andExpect(jsonPath("$.items[0].permalink").value(PERMALINK))
                .andExpect(jsonPath("$.items[0].onWebsite").value(true));

        var manifest = json.readTree(Files.readString(manifest()));
        assertEquals(1, manifest.size());
        assertEquals(1, manifest.get("items").size());
        var entry = manifest.get("items").get(0);
        assertEquals(3, entry.size());
        UUID publicId = UUID.fromString(entry.get("id").asString());
        assertNotEquals(id, publicId);
        assertNotEquals(stayId, publicId);
        assertEquals(TITLE, entry.get("title").asString());
        assertEquals(PERMALINK, entry.get("permalink").asString());
        Path publicCover = site().resolve("published/memories/" + publicId + ".jpg");
        assertArrayEquals(NORMALIZED_COVER, Files.readAllBytes(publicCover));
        assertReadableByStaticServer(publicCover);
        assertReadableByStaticServer(manifest());
        String metadata = Files.readString(journal(site()));
        assertFalse(metadata.contains(CAPTION));
        assertFalse(metadata.contains("private-family"));
        assertFalse(metadata.contains("containerId\":\"container"));

        doReturn(false).when(transfers).available(any());
        list(stayId).andExpect(status().isOk()).andExpect(jsonPath("$.configured").value(false));
        postMemory(UUID.randomUUID(), true).andExpect(status().isServiceUnavailable());
        when(stays.findById(stayId)).thenReturn(Optional.empty());
        when(instagram.configured()).thenReturn(false);
        list(stayId).andExpect(status().isNotFound());
        JsonNode expected = json.valueToTree(Map.of(
                "id", id.toString(), "title", TITLE, "permalink", PERMALINK, "onWebsite", true));
        assertEquals(expected, publishedCard(id));
        assertArrayEquals(NORMALIZED_COVER, Files.readAllBytes(publicCover));

        visibility(id, false).andExpect(status().isOk()).andExpect(jsonPath("$.onWebsite").value(false));
        assertNoPublicMemories();
        assertFalse(Files.exists(publicCover));
        assertFalse(publishedCard(id).get("onWebsite").asBoolean());
        visibility(id, true).andExpect(status().isOk()).andExpect(jsonPath("$.onWebsite").value(true));
        assertArrayEquals(NORMALIZED_COVER, Files.readAllBytes(publicCover));
        visibility(id, false).andExpect(status().isOk());
        verify(instagram, times(1)).create(any(), eq(CAPTION));
        verify(instagram, times(1)).publish("container");
        verify(instagram, times(1)).permalink("media");
    }

    @Test
    void aLostPublishResponseStaysUnconfirmedAndKeepsItsIdempotencyAfterRestart(@TempDir Path isolated)
            throws Exception {
        var instance = isolatedMemories(isolated);
        UUID id = UUID.randomUUID();
        when(instagram.create(any(), anyString())).thenReturn("container");
        when(instagram.status("container")).thenReturn(InstagramReels.State.FINISHED);
        when(instagram.publish("container")).thenThrow(new IOException("synthetic lost response"));

        assertEquals(PublicSiteMemories.Status.PROCESSING, instance.publish(draft(id)).status());
        instance.advance();
        var uncertain = instance.list(stayId).items().getFirst();
        assertEquals(PublicSiteMemories.Status.UNCONFIRMED, uncertain.status());
        assertFalse(uncertain.retrievingLink());
        var restarted = isolatedMemories(isolated);
        restarted.advance();
        assertEquals(PublicSiteMemories.Status.UNCONFIRMED, restarted.publish(draft(id)).status());
        assertThrows(ConflictException.class, () -> restarted.recoverPermalink(id));
        assertTransferEmpty(isolated);
        assertFalse(Files.exists(isolated.resolve("published/memories.json")));
        verify(instagram, times(1)).create(any(), anyString());
        verify(instagram, times(1)).publish("container");
        verify(instagram, never()).permalink(anyString());
    }

    @Test
    void aStaleDraftCannotStartAnotherUploadAfterAnUnconfirmedPublication() throws Exception {
        UUID first = UUID.randomUUID();
        UUID staleDraft = UUID.randomUUID();
        when(instagram.create(any(), anyString())).thenReturn("first-container", "different-container");
        when(instagram.status("first-container")).thenReturn(InstagramReels.State.FINISHED);
        when(instagram.status("different-container")).thenReturn(InstagramReels.State.ERROR);
        when(instagram.publish("first-container")).thenThrow(new IOException("synthetic lost response"));

        list(stayId).andExpect(status().isOk()).andExpect(jsonPath("$.items").isEmpty());
        list(stayId).andExpect(status().isOk()).andExpect(jsonPath("$.items").isEmpty());
        postMemory(first, false).andExpect(status().isOk());
        postMemory(staleDraft, false).andExpect(status().isConflict());
        memories.advance();

        list(stayId).andExpect(status().isOk()).andExpect(jsonPath("$.items[0].status").value("UNCONFIRMED"));
        postMemory(first, false).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("UNCONFIRMED"));
        postMemory(staleDraft, false).andExpect(status().isConflict());
        mvc.perform(upload(staleDraft, stayId, "false", "true", video(), cover())
                        .param("reviewedUnconfirmed", UUID.randomUUID().toString()))
                .andExpect(status().isConflict());
        verify(instagram, times(1)).create(any(), anyString());
        verify(instagram, times(1)).publish("first-container");
        list(stayId).andExpect(jsonPath("$.items.length()").value(1));

        mvc.perform(upload(staleDraft, stayId, "false", "true", video(), cover())
                        .param("reviewedUnconfirmed", first.toString()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("PROCESSING"));
        verify(instagram, times(2)).create(any(), anyString());
        memories.advance();
        verify(instagram, never()).publish("different-container");
    }

    @Test
    void recoversOnlyTheReadOfAKnownMediaIdAndRequiresExplicitWebsiteVisibility(@TempDir Path isolated)
            throws Exception {
        var instance = isolatedMemories(isolated);
        UUID id = UUID.randomUUID();
        when(instagram.create(any(), anyString())).thenReturn("container");
        when(instagram.status("container")).thenReturn(InstagramReels.State.FINISHED);
        when(instagram.publish("container")).thenReturn("media");
        when(instagram.permalink("media")).thenThrow(new IOException("synthetic lost read"))
                .thenReturn("https://www.instagram.com/reel/code/?tracking=true", PERMALINK);
        instance.publish(draft(id));
        instance.advance();
        var oldJournal = json.readTree(Files.readString(journal(isolated)));
        ((ObjectNode) oldJournal.get(0)).put("status", "UNCONFIRMED").remove("permalinkReads");
        Files.writeString(journal(isolated), json.writeValueAsString(oldJournal));
        doReturn(false).when(transfers).available(any());
        var restarted = new PublicSiteMemories(stays, clock, instagram, normalizer, json, transfers,
                isolated.toString(), "");
        restarted.start();
        var awaiting = restarted.list(stayId).items().getFirst();
        assertEquals(PublicSiteMemories.Status.PUBLISHED, awaiting.status());
        assertTrue(awaiting.retrievingLink());
        assertNull(awaiting.permalink());
        assertFalse(awaiting.onWebsite());
        verify(instagram, times(1)).permalink("media");
        restarted.advance();
        assertTrue(restarted.list(stayId).items().getFirst().retrievingLink());
        assertFalse(Files.exists(isolated.resolve("published/memories.json")));
        restarted.advance();
        var recovered = restarted.list(stayId).items().getFirst();
        assertEquals(PublicSiteMemories.Status.PUBLISHED, recovered.status());
        assertEquals(PERMALINK, recovered.permalink());
        assertFalse(recovered.retrievingLink());
        assertFalse(recovered.onWebsite());
        assertFalse(Files.exists(isolated.resolve("published/memories.json")));
        assertTrue(restarted.visibility(id, true).onWebsite());
        verify(instagram, times(1)).publish("container");
        verify(instagram, times(3)).permalink("media");
    }

    @Test
    void stopsReadingAfterThreeAttemptsAcrossRestartAndKeepsTheRecoverableCover(@TempDir Path isolated)
            throws Exception {
        var instance = isolatedMemories(isolated);
        UUID id = UUID.randomUUID();
        when(instagram.create(any(), anyString())).thenReturn("container", "different-container");
        when(instagram.status("container")).thenReturn(InstagramReels.State.FINISHED);
        when(instagram.publish("container")).thenReturn("media");
        when(instagram.permalink("media")).thenThrow(new IOException("synthetic provider outage"));
        instance.publish(draft(id));
        instance.advance();

        var restarted = isolatedMemories(isolated);
        restarted.advance();
        restarted.advance();
        var oldJournal = json.readTree(Files.readString(journal(isolated)));
        ((ObjectNode) oldJournal.get(0)).put("status", "UNCONFIRMED");
        Files.writeString(journal(isolated), json.writeValueAsString(oldJournal));
        var restartedAgain = isolatedMemories(isolated);
        restartedAgain.advance();
        restartedAgain.advance();
        var item = restartedAgain.list(stayId).items().getFirst();
        assertEquals(PublicSiteMemories.Status.PUBLISHED, item.status());
        assertNull(item.permalink());
        assertFalse(item.onWebsite());
        assertFalse(item.retrievingLink());
        var saved = json.readTree(Files.readString(journal(isolated))).get(0);
        assertEquals("media", saved.get("mediaId").asString());
        assertArrayEquals(NORMALIZED_COVER, Files.readAllBytes(isolated.resolve(
                "memories-private/covers/" + saved.get("publicId").asString() + ".jpg")));
        assertEquals(PublicSiteMemories.Status.PUBLISHED, restartedAgain.publish(draft(id)).status());
        assertEquals(PublicSiteMemories.Status.PROCESSING, restartedAgain.publish(draft(UUID.randomUUID())).status());
        verify(instagram, times(2)).create(any(), anyString());
        verify(instagram, times(3)).permalink("media");
        verify(instagram, times(1)).publish("container");
    }

    @Test
    void blockedPermalinkDoesNotDelayListingHidingOrExpiringTransfers() throws Exception {
        UUID previous = UUID.randomUUID();
        UUID pending = UUID.randomUUID();
        CountDownLatch reading = new CountDownLatch(1);
        CountDownLatch resume = new CountDownLatch(1);
        when(instagram.create(any(), anyString())).thenReturn("older-container", "newer-container");
        when(instagram.status(anyString())).thenReturn(InstagramReels.State.FINISHED);
        when(instagram.publish("older-container")).thenReturn("older-media");
        when(instagram.publish("newer-container")).thenReturn("newer-media");
        when(instagram.permalink("older-media")).thenReturn(PERMALINK);
        when(instagram.permalink("newer-media")).thenThrow(new IOException("synthetic lost read"))
                .thenAnswer(invocation -> {
                    reading.countDown();
                    assertTrue(resume.await(15, TimeUnit.SECONDS));
                    return PERMALINK;
                });

        postMemory(previous, true).andExpect(status().isOk());
        memories.advance();
        var older = json.readTree(Files.readString(manifest())).get("items").get(0);
        Path publicCover = site().resolve("published/memories/" + older.get("id").asString() + ".jpg");
        postMemory(pending, false).andExpect(status().isOk());
        memories.advance();

        try {
            memories.scheduleAdvance();
            assertTrue(reading.await(5, TimeUnit.SECONDS));
            assertTimeoutPreemptively(Duration.ofSeconds(5), () -> {
                list(stayId).andExpect(status().isOk())
                        .andExpect(jsonPath("$.items[0].status").value("PUBLISHED"))
                        .andExpect(jsonPath("$.items[0].retrievingLink").value(true))
                        .andExpect(jsonPath("$.items[1].onWebsite").value(true));
                recover(pending).andExpect(status().isOk()).andExpect(jsonPath("$.retrievingLink").value(true));
                visibility(previous, false).andExpect(status().isOk())
                        .andExpect(jsonPath("$.onWebsite").value(false));
                assertNoPublicMemories();
                assertFalse(Files.exists(publicCover));
                Path expired = Files.writeString(site().resolve("reel-transfer/" + UUID.randomUUID() + ".mp4"),
                        "synthetic expired video");
                Files.setLastModifiedTime(expired, FileTime.from(NOW.minus(Duration.ofMinutes(11))));
                memories.scheduleAdvance();
                assertFalse(Files.exists(expired));
            });
        } finally {
            resume.countDown();
        }
        assertTimeoutPreemptively(Duration.ofSeconds(5), () -> {
            while (memories.list(stayId).items().getFirst().retrievingLink()) {
                Thread.sleep(25);
            }
            assertEquals(PERMALINK, memories.list(stayId).items().getFirst().permalink());
        });
        verify(instagram, times(2)).permalink("newer-media");
        verify(instagram, times(1)).publish("newer-container");
    }

    @Test
    void manualLinkReadWaitsOutsideTheJournalAndRespectsTheOriginalWebsiteChoice() throws Exception {
        UUID previous = UUID.randomUUID();
        UUID publishedWithoutLink = UUID.randomUUID();
        CountDownLatch reading = new CountDownLatch(1);
        CountDownLatch resume = new CountDownLatch(1);
        when(instagram.create(any(), anyString())).thenReturn("older-container", "newer-container");
        when(instagram.status(anyString())).thenReturn(InstagramReels.State.FINISHED);
        when(instagram.publish("older-container")).thenReturn("older-media");
        when(instagram.publish("newer-container")).thenReturn("newer-media");
        when(instagram.permalink("older-media")).thenReturn(PERMALINK);
        when(instagram.permalink("newer-media")).thenThrow(new IOException("synthetic outage"),
                        new IOException("synthetic outage"), new IOException("synthetic outage"))
                .thenReturn("https://www.instagram.com/reel/code/?tracking=true")
                .thenAnswer(invocation -> {
                    reading.countDown();
                    assertTrue(resume.await(15, TimeUnit.SECONDS));
                    return PERMALINK;
                });

        postMemory(previous, true).andExpect(status().isOk());
        memories.advance();
        postMemory(publishedWithoutLink, true).andExpect(status().isOk());
        memories.advance();
        memories.advance();
        memories.advance();
        doReturn(false).when(transfers).available(any());
        list(stayId).andExpect(jsonPath("$.configured").value(false))
                .andExpect(jsonPath("$.items[0].status").value("PUBLISHED"))
                .andExpect(jsonPath("$.items[0].retrievingLink").value(false))
                .andExpect(jsonPath("$.items[0].onWebsite").value(false));
        when(stays.findById(stayId)).thenReturn(Optional.empty());
        list(stayId).andExpect(status().isNotFound());
        clearInvocations(stays);
        var awaitingLink = publishedCard(publishedWithoutLink);
        assertEquals(4, awaitingLink.size());
        assertEquals(TITLE, awaitingLink.get("title").asString());
        assertTrue(awaitingLink.get("permalink").isNull());
        assertFalse(awaitingLink.get("onWebsite").asBoolean());
        verify(instagram, times(3)).permalink("newer-media");
        visibility(publishedWithoutLink, true).andExpect(status().isConflict());

        recover(publishedWithoutLink).andExpect(status().isOk())
                .andExpect(jsonPath("$.permalink").doesNotExist()).andExpect(jsonPath("$.onWebsite").value(false));
        memories.advance();
        verify(instagram, times(4)).permalink("newer-media");

        try (var pool = Executors.newSingleThreadExecutor()) {
            var lookup = pool.submit(() -> recover(publishedWithoutLink));
            try {
                assertTrue(reading.await(5, TimeUnit.SECONDS));
                assertTimeoutPreemptively(Duration.ofSeconds(5), () -> {
                    assertTrue(publishedCard(previous).get("onWebsite").asBoolean());
                    assertFalse(publishedCard(publishedWithoutLink).get("onWebsite").asBoolean());
                    visibility(previous, false).andExpect(status().isOk()).andExpect(jsonPath("$.onWebsite").value(false));
                    assertNoPublicMemories();
                    recover(publishedWithoutLink).andExpect(status().isOk())
                            .andExpect(jsonPath("$.permalink").doesNotExist());
                });
            } finally {
                resume.countDown();
            }
            lookup.get(5, TimeUnit.SECONDS).andExpect(status().isOk())
                    .andExpect(jsonPath("$.status").value("PUBLISHED"))
                    .andExpect(jsonPath("$.permalink").value(PERMALINK))
                    .andExpect(jsonPath("$.onWebsite").value(true))
                    .andExpect(jsonPath("$.retrievingLink").value(false));
        }
        recover(publishedWithoutLink).andExpect(status().isOk()).andExpect(jsonPath("$.permalink").value(PERMALINK));
        assertEquals(PERMALINK, publishedCard(publishedWithoutLink).get("permalink").asString());
        verify(instagram, times(5)).permalink("newer-media");
        verify(instagram, times(1)).publish("newer-container");
        visibility(publishedWithoutLink, false).andExpect(status().isOk());
        verifyNoInteractions(stays);
    }

    @Test
    void removesTransferOnCreationFailureExpiryAndStartup(@TempDir Path isolated) throws Exception {
        var instance = isolatedMemories(isolated);
        when(instagram.create(any(), anyString())).thenThrow(new IOException("synthetic create failure"))
                .thenReturn("expired-container", "interrupted-container");

        assertEquals(PublicSiteMemories.Status.FAILED, instance.publish(draft(UUID.randomUUID())).status());
        assertTransferEmpty(isolated);
        instance.publish(draft(UUID.randomUUID()));
        clock.now = NOW.plus(Duration.ofMinutes(10));
        instance.advance();
        assertEquals(PublicSiteMemories.Status.FAILED, instance.list(stayId).items().getFirst().status());
        assertTransferEmpty(isolated);

        instance.publish(draft(UUID.randomUUID()));
        Files.writeString(isolated.resolve("reel-transfer/upload-incomplete.tmp"), "synthetic partial upload");
        var restarted = isolatedMemories(isolated);
        assertEquals(PublicSiteMemories.Status.FAILED, restarted.list(stayId).items().getFirst().status());
        assertTransferEmpty(isolated);
        verify(instagram, never()).publish(anyString());
    }

    @Test
    void aFailedTransferMoveLeavesNoPartialFileOrSecondCopy(@TempDir Path isolated) throws Exception {
        Path transfer = Files.createDirectory(isolated.resolve("reel-transfer"));
        String name = UUID.randomUUID() + ".mp4";
        Path other = Files.createDirectory(transfer.resolve(name));
        Path marker = Files.writeString(other.resolve("occupied"), "synthetic fixture");

        var storage = new PublicSiteMemoryStore(isolated, json);
        assertThrows(IOException.class, () -> storage.stageVideo(video(), name, NOW));
        assertEquals("synthetic fixture", Files.readString(marker));
        try (var files = Files.list(transfer)) {
            assertEquals(List.of(other), files.toList());
        }
    }

    @Test
    void aLateContainerResponseCannotReviveAnExpiredAttempt(@TempDir Path isolated) throws Exception {
        var instance = isolatedMemories(isolated);
        when(instagram.create(any(), anyString())).thenAnswer(invocation -> {
            clock.now = NOW.plus(Duration.ofMinutes(6));
            instance.advance();
            return "late-container";
        });

        UUID id = UUID.randomUUID();
        assertEquals(PublicSiteMemories.Status.FAILED, instance.publish(draft(id)).status());
        assertEquals(PublicSiteMemories.Status.FAILED, instance.publish(draft(id)).status());
        instance.advance();
        assertTransferEmpty(isolated);
        verify(instagram, times(1)).create(any(), anyString());
        verify(instagram, never()).status(anyString());
        verify(instagram, never()).publish(anyString());
    }

    private PublicSiteMemories isolatedMemories(Path path) {
        var result = new PublicSiteMemories(stays, clock, instagram, normalizer, json, transfers,
                path.toString(), "https://site.example.test");
        result.start();
        return result;
    }

    @Test
    void preservesThePublishedGalleryWhenThePrivateJournalIsMissing(@TempDir Path isolated)
            throws Exception {
        UUID publicId = UUID.randomUUID();
        Path covers = Files.createDirectories(isolated.resolve("published/memories"));
        Path cover = Files.write(covers.resolve(publicId + ".jpg"), NORMALIZED_COVER);
        Path manifest = isolated.resolve("published/memories.json");
        byte[] published = json.writeValueAsBytes(Map.of("items", List.of(Map.of(
                "id", publicId, "title", TITLE, "permalink", PERMALINK))));
        Files.write(manifest, published);

        var restarted = isolatedMemories(isolated);
        assertArrayEquals(published, Files.readAllBytes(manifest));
        assertArrayEquals(NORMALIZED_COVER, Files.readAllBytes(cover));
        assertThrows(IOException.class, restarted::listPublished);
        restarted.advance();
        assertArrayEquals(published, Files.readAllBytes(manifest));
        assertArrayEquals(NORMALIZED_COVER, Files.readAllBytes(cover));
        assertFalse(Files.exists(journal(isolated)));

        // A restored journal, unlike the manifest, records that the cover was withdrawn.
        var storage = new PublicSiteMemoryStore(isolated, json);
        storage.saveCover(publicId, NORMALIZED_COVER);
        storage.save(List.of(new PublicSiteMemoryStore.Entry(UUID.randomUUID(), stayId, publicId, NOW,
                TITLE, false, PublicSiteMemories.Status.PUBLISHED, null, null, "media", PERMALINK, 0)));
        restarted.advance();
        assertTrue(json.readTree(Files.readAllBytes(manifest)).path("items").isEmpty());
        assertFalse(Files.exists(cover));
        assertFalse(restarted.listPublished().items().getFirst().onWebsite());
    }

    @ParameterizedTest
    @CsvSource({"false, published/memories", "true, published/memories",
            "false, memories-private/covers", "true, memories-private/covers"})
    void preservesExistingCoversWithoutAJournalOrManifestEntries(boolean emptyManifest, String coverDirectory,
            @TempDir Path isolated) throws Exception {
        Path manifest = isolated.resolve("published/memories.json");
        if (emptyManifest) {
            Files.createDirectories(manifest.getParent());
            Files.writeString(manifest, "{\"items\":[]}");
        }
        Path covers = Files.createDirectories(isolated.resolve(coverDirectory));
        Path cover = Files.write(covers.resolve(UUID.randomUUID() + ".jpg"), NORMALIZED_COVER);

        var restarted = isolatedMemories(isolated);
        restarted.advance();
        assertThrows(IOException.class, restarted::listPublished);
        assertArrayEquals(NORMALIZED_COVER, Files.readAllBytes(cover));
        assertFalse(Files.exists(journal(isolated)));
        assertEquals(emptyManifest, Files.exists(manifest));
        if (emptyManifest) assertEquals("{\"items\":[]}", Files.readString(manifest));
    }

    @ParameterizedTest
    @CsvSource({"false", "true"})
    void initializesEmptyStorageBeforeTheFirstCoverWrite(boolean emptyManifest, @TempDir Path isolated)
            throws Exception {
        if (emptyManifest) {
            Path published = Files.createDirectories(isolated.resolve("published"));
            Files.writeString(published.resolve("memories.json"), "{\"items\":[]}");
        }

        assertTrue(isolatedMemories(isolated).listPublished().items().isEmpty());
        assertEquals("[]", Files.readString(journal(isolated)));

        UUID publicId = UUID.randomUUID();
        new PublicSiteMemoryStore(isolated, json).saveCover(publicId, NORMALIZED_COVER);
        assertTrue(isolatedMemories(isolated).listPublished().items().isEmpty());
        assertFalse(Files.exists(isolated.resolve("memories-private/covers/" + publicId + ".jpg")));
    }

    private void mockStay(UUID id, Instant start, Instant end, StayStatus stored, boolean cancelled) {
        when(stays.findById(id)).thenReturn(Optional.of(Stay.builder().id(id)
                .startAt(LocalDateTime.ofInstant(start, ZONE)).endAt(LocalDateTime.ofInstant(end, ZONE))
                .movementStatus(stored).cancelledAt(cancelled ? LocalDateTime.ofInstant(start, ZONE) : null).build()));
    }

    private ResultActions list(UUID stay) throws Exception {
        return mvc.perform(get(API).param("stayId", stay.toString()).with(user("admin").roles("ADMIN")));
    }

    private ResultActions listPublished() throws Exception {
        return mvc.perform(get(API + "/published").with(user("admin").roles("ADMIN")));
    }

    private JsonNode publishedCard(UUID id) throws Exception {
        String body = listPublished().andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return json.readTree(body).get("items").valueStream()
                .filter(item -> item.get("id").asString().equals(id.toString())).findFirst().orElseThrow();
    }

    private ResultActions recover(UUID id) throws Exception {
        return mvc.perform(post(API + "/{id}/permalink", id).with(user("admin").roles("ADMIN")));
    }

    private ResultActions postMemory(UUID id, boolean selected) throws Exception {
        return mvc.perform(upload(id, stayId, Boolean.toString(selected), "true", video(), cover()));
    }

    private ResultActions visibility(UUID id, boolean selected) throws Exception {
        return mvc.perform(put(API + "/{id}/visibility", id).with(user("admin").roles("ADMIN"))
                .contentType(MediaType.APPLICATION_JSON).content("{\"onWebsite\":" + selected + "}"));
    }

    private static MockMultipartHttpServletRequestBuilder upload(UUID attempt, UUID stay, String selected,
            String consent, MockMultipartFile video, MockMultipartFile cover) {
        var request = multipart(API).file(video).file(cover);
        request.param("id", attempt.toString()).param("stayId", stay.toString()).param("title", TITLE)
                .param("caption", CAPTION).param("onWebsite", selected).param("permissionConfirmed", consent)
                .with(user("admin").roles("ADMIN"));
        return request;
    }

    private PublicSiteMemories.Draft draft(UUID id) {
        return new PublicSiteMemories.Draft(id, stayId, TITLE, CAPTION, false, true, "", video(), cover());
    }

    private static MockMultipartFile video() {
        return new MockMultipartFile("video", "private-family.mp4", "video/mp4", VIDEO_HEADER);
    }

    private static MockMultipartFile cover() {
        return new MockMultipartFile("cover", "private-family.jpg", "image/jpeg", RAW_COVER);
    }

    private static Path site() { return directory.resolve("site"); }
    private static Path journal(Path root) { return root.resolve("memories-private/attempts.json"); }
    private static Path manifest() { return site().resolve("published/memories.json"); }

    private void assertNoPublicMemories() throws IOException {
        if (Files.exists(manifest())) {
            assertTrue(json.readTree(Files.readString(manifest())).get("items").isEmpty());
        }
    }

    private static void assertTransferEmpty(Path root) throws IOException {
        try (var files = Files.list(root.resolve("reel-transfer"))) {
            assertEquals(0, files.count());
        }
    }

    private static void assertReadableByStaticServer(Path file) throws IOException {
        if (Files.getFileAttributeView(file, PosixFileAttributeView.class) != null) {
            assertTrue(Files.getPosixFilePermissions(file).contains(PosixFilePermission.OTHERS_READ));
        }
    }

    @TestConfiguration
    static class TestClockConfig {
        @Bean @Primary TestClock testClock() { return new TestClock(); }
    }

    static class TestClock extends Clock {
        Instant now = NOW;
        @Override public ZoneId getZone() { return ZONE; }
        @Override public Clock withZone(ZoneId zone) { return Clock.fixed(now, zone); }
        @Override public Instant instant() { return now; }
    }
}
