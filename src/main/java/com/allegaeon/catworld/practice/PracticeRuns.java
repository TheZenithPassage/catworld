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
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.locks.ReentrantReadWriteLock;

@Service
public class PracticeRuns {
    private static final Logger LOG = LoggerFactory.getLogger(PracticeRuns.class);
    private static final Duration IDLE_TIMEOUT = Duration.ofMinutes(30);

    private final PracticeDatabases databases;
    private final List<Slot> slots;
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

    public String allocate(UUID accountId, String previousHandle) {
        if (accountId == null) throw new Failure(PracticeError.PRACTICE_FORBIDDEN);
        if (!enabled()) throw new Failure(PracticeError.PRACTICE_UNAVAILABLE);
        var previous = ownedSlot(accountId, previousHandle);
        if (previous != null) {
            previous.lock.writeLock().lock();
            try {
                if (owns(previous.run, accountId, previousHandle)) {
                    return provision(previous, accountId);
                }
            } finally {
                previous.lock.writeLock().unlock();
            }
        }

        for (var slot : slots.subList(0, maxRuns)) {
            if (!slot.lock.writeLock().tryLock()) continue;
            try {
                if (slot.run == null || expired(slot.run)) return provision(slot, accountId);
            } finally {
                slot.lock.writeLock().unlock();
            }
        }
        throw new Failure(PracticeError.PRACTICE_CAPACITY);
    }

    public void release(UUID accountId, String handle) {
        var slot = ownedSlot(accountId, handle);
        if (slot == null) throw new Failure(PracticeError.PRACTICE_EXPIRED);
        slot.lock.writeLock().lock();
        try {
            if (!owns(slot.run, accountId, handle)) throw new Failure(PracticeError.PRACTICE_EXPIRED);
            boolean expired = expired(slot.run);
            clear(slot);
            if (expired) throw new Failure(PracticeError.PRACTICE_EXPIRED);
        } finally {
            slot.lock.writeLock().unlock();
        }
    }

    Lease acquire(UUID accountId, String handle) {
        var slot = ownedSlot(accountId, handle);
        if (slot == null) throw new Failure(PracticeError.PRACTICE_EXPIRED);
        slot.lock.readLock().lock();
        var run = slot.run;
        if (!owns(run, accountId, handle) || expired(run)) {
            slot.lock.readLock().unlock();
            throw new Failure(PracticeError.PRACTICE_EXPIRED);
        }
        run.lastUsed = clock.instant();
        return new Lease(slot, run);
    }

    @Scheduled(fixedDelay = 5 * 60 * 1000)
    void reap() {
        if (!enabled()) return;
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

    private Slot ownedSlot(UUID accountId, String handle) {
        if (accountId == null || handle == null || handle.isBlank()) return null;
        for (var slot : slots) {
            if (owns(slot.run, accountId, handle)) return slot;
        }
        return null;
    }

    private boolean owns(Run run, UUID accountId, String handle) {
        return run != null && run.accountId.equals(accountId) && Objects.equals(run.handle, handle);
    }

    private boolean expired(Run run) {
        return !clock.instant().isBefore(run.lastUsed.plus(IDLE_TIMEOUT));
    }

    private String provision(Slot slot, UUID accountId) {
        closeRun(slot);
        slot.dirty = true;
        try {
            String handle = UUID.randomUUID().toString();
            slot.run = new Run(accountId, handle, databases.create(slot.name), clock.instant());
            return handle;
        } catch (SQLException | RuntimeException failure) {
            LOG.warn("Could not provision practice database {}", slot.name, failure);
            clear(slot);
            throw new Failure(PracticeError.PRACTICE_UNAVAILABLE);
        }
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
        if (run != null) run.dataSource.close();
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
        final UUID accountId;
        final String handle;
        final HikariDataSource dataSource;
        final PreparedScenarios preparedScenarios = new PreparedScenarios();
        volatile Instant lastUsed;

        Run(UUID accountId, String handle, HikariDataSource dataSource, Instant lastUsed) {
            this.accountId = accountId;
            this.handle = handle;
            this.dataSource = dataSource;
            this.lastUsed = lastUsed;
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
