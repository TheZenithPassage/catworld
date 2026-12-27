package com.allegaeon.catworld.service;

import com.allegaeon.catworld.exception.BadRequestException;
import com.allegaeon.catworld.exception.ConflictException;
import com.allegaeon.catworld.exception.ForbiddenException;
import com.allegaeon.catworld.exception.ResourceNotFoundException;
import com.allegaeon.catworld.model.StaySchedule;
import com.allegaeon.catworld.model.StayStatus;
import com.allegaeon.catworld.practice.PracticeContext;
import com.allegaeon.catworld.repository.StayRepository;
import com.allegaeon.catworld.service.PublicSiteMemoryStore.Entry;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.net.URI;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.nio.file.InvalidPathException;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import static com.allegaeon.catworld.service.PublicSiteMemoryStore.MAX_VIDEO_BYTES;

@Service
@ConditionalOnProperty(name = "catworld.public-site.enabled", havingValue = "true")
@ConditionalOnProperty(name = "catworld.demo.enabled", havingValue = "false", matchIfMissing = true)
@Profile("!demo")
public class PublicSiteMemories {
    private static final Logger log = LoggerFactory.getLogger(PublicSiteMemories.class);
    private static final Duration PROCESSING_LIFETIME = Duration.ofMinutes(5);
    private static final Duration TRANSFER_LIFETIME = Duration.ofMinutes(10);
    private static final int MAX_PERMALINK_READS = 3;
    private static final long MAX_COVER_BYTES = 512L * 1024;
    private static final Pattern PERMALINK = Pattern.compile("https://www\\.instagram\\.com/(reel|p)/[A-Za-z0-9_-]+/");
    private final StayRepository stays;
    private final Clock clock;
    private final InstagramReels instagram;
    private final URI origin;
    private final LibVipsCatPhotoNormalizer normalizer;
    private final PublicSiteMemoryStore store;
    private final ReelTransferStorage transfers;
    private final ExecutorService worker = Executors.newSingleThreadExecutor(
            Thread.ofPlatform().daemon().name("catworld-stay-memories").factory());
    private final AtomicBoolean scanRunning = new AtomicBoolean();

    private final Object journal = new Object();
    // The deployment has one administration instance. Each journal replacement is atomic on disk.
    private LinkedHashMap<UUID, Entry> entries;
    private Set<UUID> projected = Set.of();
    private final Set<UUID> manualPermalinkReads = new HashSet<>();
    private UUID sending;
    private UUID checkingPermalink;
    private boolean projectionPending;
    private boolean projectionKnown = true;

    public PublicSiteMemories(StayRepository stays, Clock clock, InstagramReels instagram,
            LibVipsCatPhotoNormalizer normalizer, ObjectMapper json, ReelTransferStorage transfers,
            @Value("${catworld.public-site.directory:}") String directory,
            @Value("${catworld.instagram.public-origin:}") String publicOrigin) {
        this.stays = stays;
        this.clock = clock;
        this.instagram = instagram;
        this.normalizer = normalizer;
        this.origin = httpsOrigin(publicOrigin);
        this.store = storage(directory, json);
        this.transfers = transfers;
    }

    public Listing list(UUID stayId) throws IOException {
        requireCompleted(stayId);
        boolean configured = canUpload();
        if (store == null) return new Listing(false, List.of());
        synchronized (journal) {
            requireReadableHistory();
            return new Listing(configured, entries.values().stream().filter(entry -> entry.stayId().equals(stayId))
                    .map(this::response).toList());
        }
    }

    public PublishedMemories listPublished() throws IOException {
        requireOutsidePractice();
        if (store == null) return new PublishedMemories(List.of());
        synchronized (journal) {
            requireReadableHistory();
            return new PublishedMemories(entries.values().stream()
                    .filter(entry -> entry.hasPublishedLink() || hasPendingPermalink(entry))
                    .map(entry -> {
                        boolean hasLink = entry.hasPublishedLink();
                        return new PublishedMemory(entry.id(), entry.title(), hasLink ? entry.permalink() : null,
                                hasLink && projected.contains(entry.publicId()));
                    })
                    .toList());
        }
    }

    private void requireReadableHistory() throws IOException {
        if (entries == null || !projectionKnown) throw new IOException("Memories storage is unavailable");
    }

    public Memory publish(Draft draft) throws IOException {
        requireCompleted(draft.stayId());
        if (store == null) throw new IOException("Memories storage is unavailable");
        Entry entry;
        String caption;
        synchronized (journal) {
            initialize();
            Entry existing = entries.get(draft.id());
            if (existing != null) {
                if (!existing.stayId().equals(draft.stayId())) {
                    throw new ConflictException("This attempt belongs to a different stay");
                }
                project();
                return response(existing);
            }
            if (!canUpload()) throw new IOException("Instagram publishing is unavailable");
            requireReviewedHistory(draft);
            if (!draft.permissionConfirmed()) {
                throw new BadRequestException("Consent and media rights must be confirmed");
            }
            String title = text(draft.title(), 80, "title");
            if (title.codePoints().anyMatch(Character::isISOControl)) {
                throw new BadRequestException("Invalid memory title");
            }
            caption = text(draft.caption(), 2200, "caption");
            String extension = videoExtension(draft.video());
            byte[] cover = normalizeCover(draft.cover());
            entry = new Entry(draft.id(), draft.stayId(), UUID.randomUUID(), clock.instant(), title,
                    draft.onWebsite(), Status.PROCESSING, UUID.randomUUID() + extension, null, null, null, 0);
            store.saveCover(entry.publicId(), cover);
            try {
                save(entry);
            } catch (IOException | RuntimeException exception) {
                store.removeCover(entry.publicId());
                throw exception;
            }
        }

        // The servlet upload belongs to this request. Only the time-limited provider transfer outlives it.
        try {
            store.stageVideo(draft.video(), entry.transferName(), entry.createdAt());
            if (processingExpired(entry)) return fail(entry);
            String container = instagram.create(origin.resolve("/reel-transfer/" + entry.transferName()), caption);
            synchronized (journal) {
                if (!entry.equals(entries.get(entry.id()))) {
                    store.removeTransfer(entry.transferName());
                    return response(entries.get(entry.id()));
                }
                save(entry.container(container));
                return response(entries.get(entry.id()));
            }
        } catch (IOException exception) {
            return fail(entry);
        } catch (RuntimeException exception) {
            fail(entry);
            throw exception;
        }
    }

    private void requireReviewedHistory(Draft draft) {
        var history = entries.values().stream().filter(entry -> entry.stayId().equals(draft.stayId())).toList();
        if (history.stream().anyMatch(entry -> currentStatus(entry) == Status.PROCESSING)) {
            throw new ConflictException("Another Instagram publication for this stay is still processing");
        }
        String unconfirmed = history.stream().filter(entry -> entry.status() == Status.UNCONFIRMED)
                .map(entry -> entry.id().toString()).sorted().collect(Collectors.joining(","));
        if (!unconfirmed.isEmpty() && !unconfirmed.equals(draft.reviewedUnconfirmed())) {
            throw new ConflictException("Check the unconfirmed Instagram publications before starting another memory");
        }
    }

    public Memory visibility(UUID id, boolean selected) throws IOException {
        requireOutsidePractice();
        synchronized (journal) {
            Entry entry = requireEntry(id);
            if (!entry.hasPublishedLink()) {
                throw new ConflictException("Website visibility requires a verified Instagram link");
            }
            if (entry.wantsWebsite() != selected) {
                save(entry.visibility(selected));
                projectionPending = true;
            }
            project();
            return response(entries.get(id));
        }
    }

    public Memory recoverPermalink(UUID id) throws IOException {
        requireOutsidePractice();
        Entry entry;
        synchronized (journal) {
            entry = requireEntry(id);
            if (entry.status() == Status.PUBLISHED && isPermalink(entry.permalink())) return response(entry);
            if (!hasPendingPermalink(entry)) {
                throw new ConflictException("There is no confirmed Instagram publication to check");
            }
            if (retrievingLink(entry)) return response(entry);
            if (!instagram.configured()) throw new IOException("Instagram is unavailable");
            if (!manualPermalinkReads.add(id)) return response(entry);
        }
        try {
            return resolvePermalink(entry);
        } finally {
            synchronized (journal) {
                manualPermalinkReads.remove(id);
            }
        }
    }

    @PostConstruct
    void start() {
        if (store == null) return;
        if (configured() && !canUpload()) {
            log.warn("Instagram uploads disabled. Check the multipart and Reel transfer tmpfs mounts.");
        }
        synchronized (journal) {
            try {
                initialize();
                project();
            } catch (IOException exception) {
                log.warn("Memories storage is unavailable at startup");
            }
        }
    }

    @Scheduled(fixedDelay = 60_000)
    void scheduleAdvance() {
        if (store == null) return;
        // Keep transfer expiry and practice cleanup independent of the network worker.
        try {
            store.cleanTransfers(clock.instant().minus(TRANSFER_LIFETIME));
        } catch (IOException exception) {
            log.warn("Could not clean expired memories transfers");
        }
        if (!scanRunning.compareAndSet(false, true)) return;
        try {
            worker.execute(() -> {
                try {
                    advance();
                } finally {
                    scanRunning.set(false);
                }
            });
        } catch (RejectedExecutionException ignored) {
            scanRunning.set(false);
        }
    }

    @PreDestroy
    void stop() {
        worker.shutdownNow();
    }

    void advance() {
        if (store == null) return;
        List<Entry> pending;
        List<Entry> recoverable;
        synchronized (journal) {
            try {
                initialize();
            } catch (IOException exception) {
                log.warn("Memories storage is unavailable");
                return;
            }
            try {
                project();
            } catch (IOException exception) {
                log.warn("Could not reconcile the memories on the public site");
            }
            pending = entries.values().stream()
                    .filter(entry -> entry.status() == Status.PROCESSING).toList();
            recoverable = entries.values().stream().filter(this::canReadPermalink).toList();
        }
        for (Entry entry : pending) {
            try {
                process(entry);
            } catch (IOException exception) {
                log.warn("Could not save an Instagram publication outcome");
            }
        }
        for (Entry entry : recoverable) {
            try {
                readPermalink(entry);
            } catch (IOException exception) {
                log.warn("Could not save an Instagram permalink outcome");
            }
        }
    }

    private void process(Entry entry) throws IOException {
        if (!configured() || processingExpired(entry)) {
            fail(entry);
            return;
        }
        if (entry.containerId() == null) return;
        InstagramReels.State state;
        try {
            state = instagram.status(entry.containerId());
        } catch (IOException exception) {
            // Read-only failures may be temporary. The transfer still expires.
            return;
        }
        switch (state) {
            case PROCESSING -> { }
            case ERROR, EXPIRED -> fail(entry);
            case PUBLISHED -> {
                store.removeTransfer(entry.transferName());
                synchronized (journal) {
                    save(entry.finish(Status.UNCONFIRMED, null, null));
                }
                store.removeCover(entry.publicId());
            }
            case FINISHED -> send(entry);
        }
    }

    private void send(Entry entry) throws IOException {
        Entry uncertain = entry.finish(Status.UNCONFIRMED, null, null);
        store.removeTransfer(entry.transferName());
        synchronized (journal) {
            // A restart or lost response after this write must never cause a second publish.
            save(uncertain);
            sending = entry.id();
        }
        try {
            String media;
            try {
                media = instagram.publish(entry.containerId());
            } catch (IOException exception) {
                store.removeCover(entry.publicId());
                return;
            }
            Entry accepted = entry.finish(Status.PUBLISHED, media, null);
            synchronized (journal) {
                save(accepted);
            }
            readPermalink(accepted);
        } finally {
            synchronized (journal) {
                sending = null;
            }
        }
    }

    private void readPermalink(Entry entry) throws IOException {
        synchronized (journal) {
            if (!entry.equals(entries.get(entry.id())) || !canReadPermalink(entry)) return;
            // Count before calling Meta so a crash cannot reset the retry budget.
            entry = entry.permalinkReadStarted();
            save(entry);
            checkingPermalink = entry.id();
        }
        try {
            resolvePermalink(entry);
        } finally {
            synchronized (journal) {
                checkingPermalink = null;
            }
        }
    }

    private Memory resolvePermalink(Entry entry) throws IOException {
        String permalink;
        try {
            permalink = instagram.permalink(entry.mediaId());
        } catch (IOException exception) {
            permalink = null;
        }
        synchronized (journal) {
            Entry current = entries.get(entry.id());
            if (entry.equals(current) && isPermalink(permalink)) {
                current = entry.finish(Status.PUBLISHED, null, permalink);
                save(current);
                projectionPending |= entry.wantsWebsite();
                project();
            }
            return response(current);
        }
    }

    private boolean canReadPermalink(Entry entry) {
        return hasPendingPermalink(entry) && entry.permalinkReads() < MAX_PERMALINK_READS && instagram.configured();
    }

    private boolean retrievingLink(Entry entry) {
        return hasPendingPermalink(entry) && (entry.id().equals(checkingPermalink) || canReadPermalink(entry));
    }

    private static boolean hasPendingPermalink(Entry entry) {
        return entry.status() == Status.PUBLISHED && entry.mediaId() != null && !isPermalink(entry.permalink());
    }

    private Memory fail(Entry entry) throws IOException {
        store.removeTransfer(entry.transferName());
        synchronized (journal) {
            Entry current = entries.get(entry.id());
            if (!entry.equals(current)) return response(current);
            Entry failed = entry.finish(Status.FAILED, null, null);
            save(failed);
            store.removeCover(entry.publicId());
            return response(failed);
        }
    }

    private boolean processingExpired(Entry entry) {
        return !clock.instant().isBefore(entry.createdAt().plus(PROCESSING_LIFETIME));
    }

    private void initialize() throws IOException {
        if (entries != null) return;
        try {
            store.cleanTransfers(null);
        } catch (IOException exception) {
            log.warn("Could not clean memories transfers at startup");
        }
        store.cleanStaging();
        List<Entry> stored = store.read();
        List<Entry> restored = stored.stream().map(Entry::afterRestart).toList();
        if (!stored.equals(restored)) store.save(restored);
        store.cleanPrivateCovers(restored);
        projected = store.publishedIds();
        entries = new LinkedHashMap<>();
        restored.forEach(entry -> entries.put(entry.id(), entry));
        projectionPending = true;
    }

    private Entry requireEntry(UUID id) throws IOException {
        if (store == null) throw new IOException("Memories storage is unavailable");
        initialize();
        Entry entry = entries.get(id);
        if (entry == null) throw new ResourceNotFoundException("Memory", id);
        return entry;
    }

    private void save(Entry update) throws IOException {
        var next = new LinkedHashMap<>(entries);
        if (next.containsKey(update.id())) {
            next.put(update.id(), update);
        } else {
            next.putFirst(update.id(), update);
        }
        store.save(List.copyOf(next.values()));
        entries = next;
    }

    private void project() throws IOException {
        if (!projectionPending) return;
        try {
            projected = store.project(List.copyOf(entries.values()));
            projectionKnown = true;
            projectionPending = false;
        } catch (IOException failure) {
            try {
                projected = store.publishedIds();
                projectionKnown = true;
            } catch (IOException readFailure) {
                projectionKnown = false;
                failure.addSuppressed(readFailure);
            }
            throw failure;
        }
    }

    private boolean canUpload() {
        return configured() && canReceiveVideo();
    }

    public boolean canReceiveVideo() {
        return store != null && transfers.available(store.transferDirectory());
    }

    private boolean configured() {
        return store != null && origin != null && instagram.configured();
    }

    private void requireCompleted(UUID stayId) {
        requireOutsidePractice();
        var stay = stays.findById(stayId).orElseThrow(() -> new ResourceNotFoundException("Stay", stayId));
        if (stay.statusAt(StaySchedule.at(clock)) != StayStatus.CHECKED_OUT) {
            throw new ConflictException("Memories require a completed stay");
        }
    }

    private static void requireOutsidePractice() {
        if (PracticeContext.active()) throw new ForbiddenException("Memories are unavailable in practice");
    }

    private Memory response(Entry entry) {
        boolean hasLink = isPermalink(entry.permalink());
        return new Memory(entry.id(), entry.title(), currentStatus(entry), hasLink ? entry.permalink() : null,
                hasLink && projected.contains(entry.publicId()), retrievingLink(entry));
    }

    private Status currentStatus(Entry entry) {
        return entry.status() == Status.UNCONFIRMED && entry.id().equals(sending)
                ? Status.PROCESSING : entry.status();
    }

    private byte[] normalizeCover(MultipartFile cover) throws IOException {
        if (cover.isEmpty() || cover.getSize() > MAX_COVER_BYTES) {
            throw new BadRequestException("The JPEG cover must be no larger than 512 KiB");
        }
        byte[] signature;
        try (var input = cover.getInputStream()) {
            signature = input.readNBytes(3);
        }
        if (signature.length != 3 || signature[0] != (byte) 0xff || signature[1] != (byte) 0xd8
                || signature[2] != (byte) 0xff) {
            throw new BadRequestException("The cover must be a JPEG");
        }
        return normalizer.normalize(cover).bytes();
    }

    private static String videoExtension(MultipartFile video) throws IOException {
        if (video.isEmpty() || video.getSize() > MAX_VIDEO_BYTES) {
            throw new BadRequestException("The video must be no larger than 32 MiB");
        }
        byte[] header;
        try (var input = video.getInputStream()) {
            header = input.readNBytes(16);
        }
        if (header.length == 16 && "ftyp".equals(ascii(header, 4))) {
            long boxSize = Integer.toUnsignedLong(ByteBuffer.wrap(header).getInt());
            if (boxSize >= 16 && boxSize <= video.getSize()) {
                String brand = ascii(header, 8);
                if ("qt  ".equals(brand)) return ".mov";
                if (brand.matches("isom|iso[2-9]|mp4[12]|avc1|dash|M4V |MSNV|hvc1")) return ".mp4";
            }
        }
        throw new BadRequestException("The video must be an MP4 or MOV");
    }

    private static String ascii(byte[] bytes, int offset) {
        return new String(bytes, offset, 4, StandardCharsets.US_ASCII);
    }

    private static String text(String value, int maximum, String field) {
        String clean = value.strip();
        if (clean.isEmpty() || clean.codePointCount(0, clean.length()) > maximum) {
            throw new BadRequestException("Invalid memory " + field);
        }
        return clean;
    }

    static boolean isPermalink(String value) {
        return value != null && PERMALINK.matcher(value).matches();
    }

    private static URI httpsOrigin(String value) {
        try {
            URI origin = URI.create(value.strip());
            String path = origin.getRawPath();
            if ("https".equalsIgnoreCase(origin.getScheme()) && origin.getHost() != null
                    && origin.getRawUserInfo() == null && (path.isEmpty() || "/".equals(path))
                    && origin.getRawQuery() == null && origin.getRawFragment() == null) {
                return origin;
            }
        } catch (IllegalArgumentException ignored) {
            // A malformed origin leaves Instagram publishing unavailable.
        }
        return null;
    }

    private static PublicSiteMemoryStore storage(String directory, ObjectMapper json) {
        try {
            return directory.isBlank() ? null : new PublicSiteMemoryStore(Path.of(directory), json);
        } catch (InvalidPathException ignored) {
            return null;
        }
    }

    public enum Status { PROCESSING, PUBLISHED, FAILED, UNCONFIRMED }

    public record Memory(UUID id, String title, Status status, String permalink, boolean onWebsite,
                         boolean retrievingLink) {}

    public record Listing(boolean configured, List<Memory> items) {}

    public record PublishedMemories(List<PublishedMemory> items) {}

    public record PublishedMemory(UUID id, String title, String permalink, boolean onWebsite) {}

    public record Draft(UUID id, UUID stayId, String title, String caption, boolean onWebsite,
                        boolean permissionConfirmed, String reviewedUnconfirmed,
                        MultipartFile video, MultipartFile cover) {}
}
