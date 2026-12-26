package com.allegaeon.catworld.practice;

import com.allegaeon.catworld.model.UserRole;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.sql.SQLException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.locks.ReentrantReadWriteLock;

@Service
public class PracticeRuns {
    private static final Logger LOG = LoggerFactory.getLogger(PracticeRuns.class);
    private static final Duration IDLE_TIMEOUT = Duration.ofMinutes(30);
    private static final Duration CANCELLED_ATTEMPT_TTL = Duration.ofMinutes(5);
    private static final int MAX_CANCELLED_ATTEMPTS = 256;

    private final PracticeDatabases databases;
    private final List<Slot> slots;
    private final Map<AttemptKey, Attempt> attempts = new ConcurrentHashMap<>();
    private final Map<AttemptKey, Instant> cancelledAttempts = new LinkedHashMap<>();
    private final int maxRuns;
    private final Clock clock;

    PracticeRuns(PracticeDatabases databases, @Value("${catworld.practice.max-runs}") int maxRuns, Clock clock) {
        this.databases = databases;
        this.clock = clock;
        this.slots = PracticeDatabases.NAMES.stream().map(Slot::new).toList();
        if (maxRuns < 1 || maxRuns > slots.size()) {
            throw new IllegalStateException("PRACTICE_MAX_RUNS must be between 1 and " + slots.size());
        }
        this.maxRuns = maxRuns;
    }

    public boolean enabled() {
        return databases.enabled();
    }

    @PostConstruct
    void clearOrphans() {
        if (!enabled()) return;
        for (var slot : slots) {
            slot.dirty = true;
            clear(slot);
        }
    }

    public String allocate(Owner owner, String previousHandle, UUID attemptId) {
        if (owner.accountId() == null) throw new Failure(PracticeError.PRACTICE_FORBIDDEN);
        if (!enabled()) throw new Failure(PracticeError.PRACTICE_UNAVAILABLE);
        requireCurrent(owner);
        if (attemptId == null) return allocateSlot(owner, previousHandle, null);

        var key = new AttemptKey(owner, attemptId);
        var attempt = new Attempt(key, new CompletableFuture<>());
        Attempt existing;
        synchronized (cancelledAttempts) {
            if (clock.instant().isBefore(cancelledAttempts.getOrDefault(key, Instant.MIN)))
                throw new Failure(PracticeError.PRACTICE_EXPIRED);
            existing = attempts.putIfAbsent(key, attempt);
        }
        if (existing != null) {
            String handle = existing.awaitHandle();
            try (var lease = acquire(owner, handle)) {
                return handle;
            }
        }
        try {
            String handle = allocateSlot(owner, previousHandle, attempt);
            attempt.handle().complete(handle);
            return handle;
        } catch (RuntimeException failure) {
            attempts.remove(key, attempt);
            attempt.handle().completeExceptionally(failure);
            throw failure;
        }
    }

    private String allocateSlot(Owner owner, String previousHandle, Attempt attempt) {
        var previous = ownedSlot(owner, previousHandle);
        if (previous != null) {
            previous.lock.writeLock().lock();
            try {
                if (owns(previous.run, owner, previousHandle)) {
                    return provision(previous, owner, attempt);
                }
            } finally {
                previous.lock.writeLock().unlock();
            }
        }

        for (var slot : slots.subList(0, maxRuns)) {
            if (!slot.lock.writeLock().tryLock()) continue;
            try {
                if (slot.run == null || expired(slot.run)) return provision(slot, owner, attempt);
            } finally {
                slot.lock.writeLock().unlock();
            }
        }
        throw new Failure(PracticeError.PRACTICE_CAPACITY);
    }

    public void release(Owner owner, String handle, UUID attemptId) {
        if (owner.accountId() == null) throw new Failure(PracticeError.PRACTICE_EXPIRED);
        requireCurrent(owner);
        var attempt = attemptId == null ? null : cancel(new AttemptKey(owner, attemptId));
        if (attempt != null) {
            try {
                handle = attempt.awaitHandle();
            } catch (Failure failedStart) {
                // A failed replacement can leave the earlier handle valid.
            }
        }
        var slot = ownedSlot(owner, handle);
        if (slot == null) throw new Failure(PracticeError.PRACTICE_EXPIRED);
        slot.lock.writeLock().lock();
        try {
            if (!owns(slot.run, owner, handle)) throw new Failure(PracticeError.PRACTICE_EXPIRED);
            boolean expired = expired(slot.run);
            if (slot.run.attempt != null) cancel(slot.run.attempt.key());
            clear(slot);
            if (expired) throw new Failure(PracticeError.PRACTICE_EXPIRED);
        } finally {
            slot.lock.writeLock().unlock();
        }
    }

    Lease acquire(Owner owner, String handle) {
        var slot = ownedSlot(owner, handle);
        if (slot == null) throw new Failure(PracticeError.PRACTICE_EXPIRED);
        slot.lock.readLock().lock();
        var run = slot.run;
        if (!owns(run, owner, handle) || expired(run)) {
            slot.lock.readLock().unlock();
            throw new Failure(PracticeError.PRACTICE_EXPIRED);
        }
        run.lastUsed = clock.instant();
        return new Lease(slot, run);
    }

    @Scheduled(fixedDelay = 5 * 60 * 1000)
    void reap() {
        if (!enabled()) return;
        synchronized (cancelledAttempts) {
            clearCancelledBefore(clock.instant());
        }
        for (var slot : slots) {
            if (!slot.lock.writeLock().tryLock()) continue;
            try {
                if (slot.run == null ? slot.dirty : expired(slot.run)) clear(slot);
            } finally {
                slot.lock.writeLock().unlock();
            }
        }
    }

    @PreDestroy
    void closePools() {
        for (var slot : slots) {
            if (slot.run != null) slot.run.dataSource.close();
        }
    }

    private Slot ownedSlot(Owner owner, String handle) {
        if (owner.accountId() == null || handle == null || handle.isBlank()) return null;
        for (var slot : slots) {
            if (owns(slot.run, owner, handle)) return slot;
        }
        return null;
    }

    private boolean owns(Run run, Owner owner, String handle) {
        return run != null && run.owner.equals(owner) && Objects.equals(run.handle, handle);
    }

    private boolean expired(Run run) {
        return run.owner.ended() || !clock.instant().isBefore(run.lastUsed.plus(IDLE_TIMEOUT));
    }

    private void requireCurrent(Owner owner) {
        if (owner.ended()) throw new Failure(PracticeError.PRACTICE_EXPIRED);
    }

    private String provision(Slot slot, Owner owner, Attempt attempt) {
        requireCurrent(owner);
        closeRun(slot);
        slot.dirty = true;
        String handle = UUID.randomUUID().toString();
        try {
            slot.run = new Run(owner, handle, databases.create(slot.name), clock.instant(), attempt);
        } catch (SQLException | RuntimeException failure) {
            LOG.warn("Could not provision practice database {}", slot.name, failure);
            clear(slot);
            throw new Failure(PracticeError.PRACTICE_UNAVAILABLE);
        }
        if (owner.ended()) {
            clear(slot);
            throw new Failure(PracticeError.PRACTICE_EXPIRED);
        }
        return handle;
    }

    private void closeBrowserRuns(BrowserSession browser) {
        for (var slot : slots) {
            if (!belongsTo(slot.run, browser)) continue;
            slot.lock.writeLock().lock();
            try {
                if (belongsTo(slot.run, browser)) clear(slot);
            } finally {
                slot.lock.writeLock().unlock();
            }
        }
    }

    private boolean belongsTo(Run run, BrowserSession browser) {
        return run != null && run.owner.browser() == browser;
    }

    private void clear(Slot slot) {
        closeRun(slot);
        try {
            databases.drop(slot.name);
            slot.dirty = false;
        } catch (SQLException failure) {
            LOG.warn("Could not drop practice database {}", slot.name, failure);
        }
    }

    private void closeRun(Slot slot) {
        var run = slot.run;
        slot.run = null;
        if (run != null) {
            if (run.attempt != null) attempts.remove(run.attempt.key(), run.attempt);
            run.dataSource.close();
        }
    }

    private Attempt cancel(AttemptKey key) {
        synchronized (cancelledAttempts) {
            var now = clock.instant();
            clearCancelledBefore(now);
            cancelledAttempts.putIfAbsent(key, now.plus(CANCELLED_ATTEMPT_TTL));
            if (cancelledAttempts.size() > MAX_CANCELLED_ATTEMPTS)
                cancelledAttempts.remove(cancelledAttempts.keySet().iterator().next());
            return attempts.get(key);
        }
    }

    private void clearCancelledBefore(Instant now) {
        cancelledAttempts.values().removeIf(expiry -> !now.isBefore(expiry));
    }

    public record Owner(UUID accountId, BrowserSession browser) {
        boolean ended() {
            return browser != null && browser.ended;
        }
    }

    public final class BrowserSession {
        private volatile boolean ended;

        void close() {
            ended = true;
            // Provisioning checks again before returning. Existing databases can be
            // cleared separately from the sign-out request, after any active lease.
            if (slots.stream().anyMatch(slot -> belongsTo(slot.run, this))) {
                Thread.ofVirtual().name("practice-session-cleanup").start(() -> closeBrowserRuns(this));
            }
        }
    }

    private record AttemptKey(Owner owner, UUID id) {}

    private record Attempt(AttemptKey key, CompletableFuture<String> handle) {
        String awaitHandle() {
            try {
                return handle.join();
            } catch (CompletionException failure) {
                if (failure.getCause() instanceof Failure practiceFailure) throw practiceFailure;
                throw failure;
            }
        }
    }

    private static final class Slot {
        final String name;
        final ReentrantReadWriteLock lock = new ReentrantReadWriteLock(true);
        volatile Run run;
        boolean dirty;

        Slot(String name) {
            this.name = name;
        }
    }

    private static final class Run {
        final Owner owner;
        final String handle;
        final HikariDataSource dataSource;
        final Attempt attempt;
        final PreparedScenarios preparedScenarios = new PreparedScenarios();
        volatile Instant lastUsed;

        Run(Owner owner, String handle, HikariDataSource dataSource, Instant lastUsed, Attempt attempt) {
            this.owner = owner;
            this.handle = handle;
            this.dataSource = dataSource;
            this.lastUsed = lastUsed;
            this.attempt = attempt;
        }
    }

    final class Lease implements AutoCloseable {
        private final Slot slot;
        private final Run run;

        Lease(Slot slot, Run run) {
            this.slot = slot;
            this.run = run;
        }

        HikariDataSource dataSource() {
            return run.dataSource;
        }

        PreparedScenarios preparedScenarios() {
            return run.preparedScenarios;
        }

        @Override
        public void close() {
            run.lastUsed = clock.instant();
            slot.lock.readLock().unlock();
        }
    }

    static final class PreparedScenarios {
        LocalDate referenceDate;
        UserRole role;
        final Map<String, Map<String, String>> fixtures = new HashMap<>();
    }

    public static final class Failure extends RuntimeException {
        private final PracticeError error;

        Failure(PracticeError error) {
            super(error.name());
            this.error = error;
        }

        public PracticeError error() {
            return error;
        }
    }
}
