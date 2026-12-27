package com.allegaeon.catworld.service;

import com.allegaeon.catworld.exception.BadRequestException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.core.JacksonException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.nio.file.attribute.PosixFileAttributeView;
import java.nio.file.attribute.PosixFilePermissions;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import static java.nio.file.StandardCopyOption.ATOMIC_MOVE;
import static java.nio.file.StandardCopyOption.REPLACE_EXISTING;

final class PublicSiteMemoryStore {
    private static final Logger log = LoggerFactory.getLogger(PublicSiteMemoryStore.class);
    static final long MAX_VIDEO_BYTES = 32L * 1024 * 1024;
    private static final String UUID_FILE = "[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}";
    private final Path staging;
    private final Path state;
    private final Path privateCovers;
    private final Path manifest;
    private final Path publicCovers;
    private final Path transfer;
    private final ObjectMapper json;

    PublicSiteMemoryStore(Path root, ObjectMapper json) {
        this.json = json;
        Path privateDirectory = root.resolve("memories-private");
        staging = privateDirectory.resolve("work");
        state = privateDirectory.resolve("attempts.json");
        privateCovers = privateDirectory.resolve("covers");
        manifest = root.resolve("published/memories.json");
        publicCovers = manifest.getParent().resolve("memories");
        transfer = root.resolve("reel-transfer");
    }

    List<Entry> read() throws IOException {
        try {
            List<Entry> entries = json.readValue(Files.readAllBytes(state), new TypeReference<List<Entry>>() {});
            if (entries == null) throw new IOException("The memories journal is empty");
            return entries;
        } catch (NoSuchFileException exception) {
            requireNoStoredMemories();
            List<Entry> empty = List.of();
            // Record the empty journal before the first upload can leave an interrupted cover write.
            save(empty);
            return empty;
        } catch (JacksonException exception) {
            throw new IOException("Could not read the memories journal");
        }
    }

    void save(List<Entry> entries) throws IOException {
        write(state, json.writeValueAsBytes(entries));
    }

    void saveCover(UUID id, byte[] bytes) throws IOException {
        write(cover(privateCovers, id), bytes);
    }

    void removeCover(UUID id) {
        delete(cover(privateCovers, id));
    }

    Path transferDirectory() {
        return transfer;
    }

    void stageVideo(MultipartFile video, String name, Instant now) throws IOException {
        // The transfer directory may have its own mount. Nginx serves only the final UUID filenames.
        Path staged = Files.createTempFile(transfer, "upload-", ".tmp");
        try {
            try (var source = video.getInputStream(); var destination = Files.newOutputStream(staged)) {
                source.transferTo(destination);
            }
            if (Files.size(staged) > MAX_VIDEO_BYTES) {
                throw new BadRequestException("The video must be no larger than 32 MiB");
            }
            allowStaticServerRead(staged);
            Files.setLastModifiedTime(staged, FileTime.from(now));
            Files.move(staged, transfer.resolve(name), ATOMIC_MOVE);
        } finally {
            delete(staged);
        }
    }

    void removeTransfer(String name) {
        if (name != null) delete(transfer.resolve(name));
    }

    void cleanTransfers(Instant cutoff) throws IOException {
        try (var files = Files.list(transfer)) {
            for (Path file : files.toList()) {
                String name = file.getFileName().toString();
                boolean ours = name.matches(UUID_FILE + "\\.(mp4|mov)")
                        || (name.startsWith("upload-") && name.endsWith(".tmp"));
                if (ours && (cutoff == null || expiredAt(file, cutoff))) {
                    delete(file);
                }
            }
        } catch (NoSuchFileException ignored) {
            // No transfers were staged yet.
        }
    }

    private static boolean expiredAt(Path file, Instant cutoff) throws IOException {
        try {
            return !Files.getLastModifiedTime(file).toInstant().isAfter(cutoff);
        } catch (NoSuchFileException ignored) {
            // This transfer was already removed by the worker.
            return false;
        }
    }

    void cleanStaging() throws IOException {
        try (var files = Files.list(staging)) {
            files.filter(path -> path.getFileName().toString().endsWith(".tmp"))
                    .forEach(PublicSiteMemoryStore::delete);
        } catch (NoSuchFileException ignored) {
            // No files were staged yet.
        }
    }

    void cleanPrivateCovers(List<Entry> entries) throws IOException {
        var retained = new HashSet<String>();
        for (Entry entry : entries) {
            if (entry.status() == PublicSiteMemories.Status.PROCESSING
                    || entry.status() == PublicSiteMemories.Status.PUBLISHED) {
                retained.add(entry.publicId() + ".jpg");
            }
        }
        for (Path file : managedCovers(privateCovers)) {
            if (!retained.contains(file.getFileName().toString())) delete(file);
        }
    }

    Set<UUID> publishedIds() throws IOException {
        var ids = new HashSet<UUID>();
        try {
            Manifest published = readManifest();
            if (published != null && published.items() != null) {
                for (Publication item : published.items()) ids.add(item.id());
            }
        } catch (JacksonException exception) {
            log.warn("Could not read the public memories manifest before reconciling it");
        }
        // A cover still on disk remains public at its known URL even after its listing was removed.
        for (Path file : managedCovers(publicCovers)) {
            ids.add(UUID.fromString(file.getFileName().toString().substring(0, 36)));
        }
        return ids;
    }

    private Manifest readManifest() throws IOException {
        try {
            return json.readValue(Files.readAllBytes(manifest), Manifest.class);
        } catch (NoSuchFileException ignored) {
            return new Manifest(List.of());
        }
    }

    private void requireNoStoredMemories() throws IOException {
        // A public projection cannot replace the private record of publication decisions.
        try {
            Manifest published = readManifest();
            if (published != null && published.items() != null && published.items().isEmpty()
                    && managedCovers(publicCovers).isEmpty() && managedCovers(privateCovers).isEmpty()) {
                return;
            }
        } catch (JacksonException exception) {
            throw new IOException("Could not verify empty memories storage without the private journal", exception);
        }
        throw new IOException("The memories journal is missing for existing memories storage");
    }

    Set<UUID> project(List<Entry> entries) throws IOException {
        var items = new ArrayList<Publication>();
        var retained = new HashSet<String>();
        var ids = new HashSet<UUID>();
        var added = new ArrayList<Path>();
        try {
            for (Entry entry : entries) {
                if (!entry.visible()) continue;
                Path target = cover(publicCovers, entry.publicId());
                if (!Files.exists(target)) {
                    write(target, Files.readAllBytes(cover(privateCovers, entry.publicId())));
                    added.add(target);
                }
                retained.add(target.getFileName().toString());
                ids.add(entry.publicId());
                items.add(new Publication(entry.publicId(), entry.title(), entry.permalink()));
            }
            if (!items.isEmpty() || Files.exists(manifest)) {
                write(manifest, json.writeValueAsBytes(new Manifest(items)));
            }
        } catch (IOException | JacksonException exception) {
            added.forEach(PublicSiteMemoryStore::delete);
            throw new IOException("Could not publish the memories manifest");
        }
        // The cover must exist before a manifest links to it and disappear after the link is removed.
        boolean removalFailed = false;
        for (Path file : managedCovers(publicCovers)) {
            if (retained.contains(file.getFileName().toString())) continue;
            try {
                Files.deleteIfExists(file);
            } catch (IOException exception) {
                removalFailed = true;
            }
        }
        if (removalFailed) throw new IOException("Could not remove a public memory cover");
        return ids;
    }

    private static List<Path> managedCovers(Path directory) throws IOException {
        try (var files = Files.list(directory)) {
            return files.filter(file -> file.getFileName().toString().matches(UUID_FILE + "\\.jpg")).toList();
        } catch (NoSuchFileException ignored) {
            return List.of();
        }
    }

    private void write(Path destination, byte[] bytes) throws IOException {
        Files.createDirectories(staging);
        Files.createDirectories(destination.getParent());
        Path staged = Files.createTempFile(staging, "memory-", ".tmp");
        try {
            Files.write(staged, bytes);
            if (destination.startsWith(manifest.getParent())) allowStaticServerRead(staged);
            Files.move(staged, destination, ATOMIC_MOVE, REPLACE_EXISTING);
        } finally {
            delete(staged);
        }
    }

    private static void allowStaticServerRead(Path path) throws IOException {
        // A temporary file starts owner-only on Linux, and nginx serves it as a different user.
        var attributes = Files.getFileAttributeView(path, PosixFileAttributeView.class);
        if (attributes != null) attributes.setPermissions(PosixFilePermissions.fromString("rw-r--r--"));
    }

    private static Path cover(Path directory, UUID id) {
        return directory.resolve(id + ".jpg");
    }

    private static void delete(Path path) {
        try {
            Files.deleteIfExists(path);
        } catch (IOException exception) {
            log.warn("Could not remove a memories storage file");
        }
    }

    record Entry(UUID id, UUID stayId, UUID publicId, Instant createdAt, String title,
                 boolean wantsWebsite, PublicSiteMemories.Status status, String transferName,
                 String containerId, String mediaId, String permalink, Integer permalinkReads) {

        Entry {
            if (permalinkReads == null) permalinkReads = 0;
        }

        boolean visible() {
            return wantsWebsite && hasPublishedLink();
        }

        boolean hasPublishedLink() {
            return status == PublicSiteMemories.Status.PUBLISHED && PublicSiteMemories.isPermalink(permalink);
        }

        Entry container(String value) {
            return new Entry(id, stayId, publicId, createdAt, title, wantsWebsite, status,
                    transferName, value, null, null, 0);
        }

        Entry finish(PublicSiteMemories.Status result, String media, String link) {
            return new Entry(id, stayId, publicId, createdAt, title, wantsWebsite, result, null,
                    null, media, link, 0);
        }

        Entry afterRestart() {
            if (status == PublicSiteMemories.Status.PROCESSING) {
                return finish(PublicSiteMemories.Status.FAILED, null, null);
            }
            // Older journals used UNCONFIRMED both before and after Meta supplied the media ID.
            if (status == PublicSiteMemories.Status.UNCONFIRMED && mediaId != null) {
                return new Entry(id, stayId, publicId, createdAt, title, wantsWebsite, PublicSiteMemories.Status.PUBLISHED,
                        null, null, mediaId, permalink, permalinkReads);
            }
            return this;
        }

        Entry permalinkReadStarted() {
            return new Entry(id, stayId, publicId, createdAt, title, wantsWebsite, status, null,
                    null, mediaId, permalink, permalinkReads + 1);
        }

        Entry visibility(boolean selected) {
            return new Entry(id, stayId, publicId, createdAt, title, selected, status, null,
                    null, mediaId, permalink, permalinkReads);
        }
    }

    private record Manifest(List<Publication> items) {}

    private record Publication(UUID id, String title, String permalink) {}
}
