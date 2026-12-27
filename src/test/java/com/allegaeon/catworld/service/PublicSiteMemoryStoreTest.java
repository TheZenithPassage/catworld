package com.allegaeon.catworld.service;

import com.allegaeon.catworld.model.Stay;
import com.allegaeon.catworld.model.StayStatus;
import com.allegaeon.catworld.repository.StayRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.lang.reflect.Proxy;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

class PublicSiteMemoryStoreTest {
    private static final Instant NOW = Instant.parse("2026-01-02T18:00:00Z");
    private static final byte[] COVER = {(byte) 0xff, (byte) 0xd8, (byte) 0xff, 23};
    private final ObjectMapper json = JsonMapper.builder().build();

    @Test
    void incompleteWithdrawalStaysPublicByUrlAndRemainsRetryableAfterRestart(@TempDir Path root)
            throws IOException {
        var store = new PublicSiteMemoryStore(root, json);
        UUID stayId = UUID.randomUUID();
        var first = memory(stayId, true);
        var second = memory(stayId, false);
        store.saveCover(first.publicId(), COVER);
        store.saveCover(second.publicId(), COVER);
        store.save(List.of(first, second));
        store.project(List.of(first, second));

        Path firstCover = publicCover(root, first);
        Files.delete(firstCover);
        // A nonempty directory makes removal fail on any supported file system.
        Files.createDirectory(firstCover);
        Path blocker = Files.writeString(firstCover.resolve("fixture"), "denied");
        var service = service(root, stayId);
        try {
            assertThrows(IOException.class, () -> service.visibility(first.id(), false));
            assertFalse(store.read().getFirst().wantsWebsite());
            assertTrue(json.readTree(Files.readAllBytes(manifest(root))).get("items").isEmpty());
            assertTrue(service.list(stayId).items().getFirst().onWebsite());

            assertThrows(IOException.class, () -> service.visibility(second.id(), true));
            assertTrue(service.list(stayId).items().getLast().onWebsite());
            assertEquals(Set.of(first.publicId(), second.publicId()), store.publishedIds());
        } finally {
            service.stop();
        }

        var restarted = service(root, stayId);
        try {
            assertThrows(IOException.class, () -> restarted.visibility(first.id(), false));
            assertTrue(restarted.list(stayId).items().getFirst().onWebsite());
            Files.delete(blocker);
            assertFalse(restarted.visibility(first.id(), false).onWebsite());
            assertFalse(Files.exists(firstCover));
            assertTrue(restarted.list(stayId).items().getLast().onWebsite());
            assertArrayEquals(COVER, Files.readAllBytes(publicCover(root, second)));
            assertArrayEquals(COVER, Files.readAllBytes(
                    root.resolve("memories-private/covers/" + first.publicId() + ".jpg")));
        } finally {
            restarted.stop();
        }
    }

    @Test
    void preservesOriginalFailureAndRefusesAnUnverifiedVisibilityWhenRereadAlsoFails(@TempDir Path root)
            throws IOException {
        var store = new PublicSiteMemoryStore(root, json);
        UUID stayId = UUID.randomUUID();
        var entry = memory(stayId, true);
        store.saveCover(entry.publicId(), COVER);
        store.save(List.of(entry));
        store.project(List.of(entry));

        var service = service(root, stayId);
        try {
            assertTrue(service.visibility(entry.id(), true).onWebsite());
            Path backup = Files.move(manifest(root), root.resolve("prior-fixture-manifest.json"));
            Files.createDirectory(manifest(root));
            IOException failure = assertThrows(IOException.class, () -> service.visibility(entry.id(), false));
            assertEquals("Could not publish the memories manifest", failure.getMessage());
            assertEquals(1, failure.getSuppressed().length);
            assertInstanceOf(IOException.class, failure.getSuppressed()[0]);
            assertThrows(IOException.class, () -> service.list(stayId));

            Files.delete(manifest(root));
            Files.move(backup, manifest(root));
            assertFalse(service.visibility(entry.id(), false).onWebsite());
            assertFalse(service.list(stayId).items().getFirst().onWebsite());
            assertFalse(Files.exists(publicCover(root, entry)));
        } finally {
            service.stop();
        }
    }

    private PublicSiteMemories service(Path root, UUID stayId) {
        var stay = Stay.builder().id(stayId)
                .startAt(LocalDateTime.of(2026, 1, 1, 10, 0))
                .endAt(LocalDateTime.of(2026, 1, 2, 10, 0))
                .movementStatus(StayStatus.CHECKED_OUT).build();
        var stays = (StayRepository) Proxy.newProxyInstance(StayRepository.class.getClassLoader(),
                new Class<?>[] { StayRepository.class }, (repository, method, args) -> {
                    if ("findById".equals(method.getName()) && stayId.equals(args[0])) {
                        return Optional.of(stay);
                    }
                    throw new UnsupportedOperationException(method.getName());
                });
        return new PublicSiteMemories(stays, Clock.fixed(NOW, ZoneOffset.UTC), null,
                null, json, null, root.toString(), "");
    }

    private static PublicSiteMemoryStore.Entry memory(UUID stayId, boolean visible) {
        return new PublicSiteMemoryStore.Entry(UUID.randomUUID(), stayId, UUID.randomUUID(), NOW,
                "Recuerdo de prueba", visible, PublicSiteMemories.Status.PUBLISHED, null,
                null, "synthetic-media", "https://www.instagram.com/reel/synthetic/", 0);
    }

    private static Path manifest(Path root) {
        return root.resolve("published/memories.json");
    }

    private static Path publicCover(Path root, PublicSiteMemoryStore.Entry entry) {
        return root.resolve("published/memories/" + entry.publicId() + ".jpg");
    }
}
