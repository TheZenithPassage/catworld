package com.allegaeon.catworld.practice;

import com.zaxxer.hikari.HikariDataSource;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpSession;

import java.time.Clock;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.*;

class PracticeRunsTest {
    @Test
    void invalidatingAServletSessionReleasesOnlyItsPracticeForTheSameAccount() throws Exception {
        var databases = mock(PracticeDatabases.class);
        var pool = mock(HikariDataSource.class);
        var neighborPool = mock(HikariDataSource.class);
        String firstSlot = PracticeDatabases.NAMES.getFirst();
        String secondSlot = PracticeDatabases.NAMES.get(1);
        when(databases.enabled()).thenReturn(true);
        when(databases.create(firstSlot)).thenReturn(pool);
        when(databases.create(secondSlot)).thenReturn(neighborPool);
        var runs = new PracticeRuns(databases, 2, Clock.systemUTC());
        var accountId = UUID.randomUUID();
        var session = new MockHttpSession();
        var first = browserOwner(runs, accountId, session);
        var neighbor = browserOwner(runs, accountId, new MockHttpSession());
        var demo = new PracticeRuns.Owner(accountId, null);
        var attempt = UUID.randomUUID();
        try {
            String handle = runs.allocate(first, null, attempt);
            assertEquals(handle, runs.allocate(browserOwner(runs, accountId, session), null, attempt));
            String neighboringHandle = runs.allocate(neighbor, null, attempt);
            assertNotEquals(handle, neighboringHandle);
            assertThrows(PracticeRuns.Failure.class, () -> runs.acquire(neighbor, handle));
            assertThrows(PracticeRuns.Failure.class, () -> runs.acquire(demo, handle));

            session.invalidate();

            verify(databases, timeout(5000)).drop(firstSlot);
            assertThrows(PracticeRuns.Failure.class, () -> runs.acquire(first, handle));
            assertThrows(PracticeRuns.Failure.class, () -> runs.allocate(first, null, attempt));
            try (var lease = runs.acquire(neighbor, neighboringHandle)) {
                assertEquals(neighborPool, lease.dataSource());
            }
            verify(neighborPool, never()).close();
            verify(databases, never()).drop(secondSlot);
        } finally {
            runs.closePools();
        }
    }

    @Test
    void invalidationDuringProvisioningLetsLogoutFinishAndDropsTheDatabaseWhenReady() throws Exception {
        var databases = mock(PracticeDatabases.class);
        var pool = mock(HikariDataSource.class);
        var preparing = new CountDownLatch(1);
        var finishPreparation = new CountDownLatch(1);
        String database = PracticeDatabases.NAMES.getFirst();
        when(databases.enabled()).thenReturn(true);
        when(databases.create(database)).thenAnswer(call -> {
            preparing.countDown();
            assertTrue(finishPreparation.await(10, TimeUnit.SECONDS));
            return pool;
        });
        var runs = new PracticeRuns(databases, 1, Clock.systemUTC());
        var session = new MockHttpSession();
        var owner = browserOwner(runs, UUID.randomUUID(), session);
        try (var executor = Executors.newFixedThreadPool(2)) {
            var start = executor.submit(() -> runs.allocate(owner, null, UUID.randomUUID()));
            try {
                assertTrue(preparing.await(10, TimeUnit.SECONDS));
                executor.submit(session::invalidate).get(3, TimeUnit.SECONDS);
            } finally {
                finishPreparation.countDown();
            }
            var failure = assertThrows(ExecutionException.class, () -> start.get(10, TimeUnit.SECONDS));
            assertEquals(PracticeError.PRACTICE_EXPIRED, ((PracticeRuns.Failure) failure.getCause()).error());
            verify(pool).close();
            verify(databases).drop(database);
        } finally {
            runs.closePools();
        }
    }

    @Test
    void ignoresStartsThatArriveAfterTheirExitAndPreservesTheOtherSession() throws Exception {
        var databases = mock(PracticeDatabases.class);
        var neighborPool = mock(HikariDataSource.class);
        var practicePool = mock(HikariDataSource.class);
        when(databases.enabled()).thenReturn(true);
        when(databases.create(PracticeDatabases.NAMES.getFirst())).thenReturn(neighborPool);
        String otherSlot = PracticeDatabases.NAMES.get(1);
        when(databases.create(otherSlot)).thenReturn(practicePool);
        var runs = new PracticeRuns(databases, 2, Clock.systemUTC());
        var owner = new PracticeRuns.Owner(UUID.randomUUID(), null);
        try {
            String neighbor = runs.allocate(owner, null, UUID.randomUUID());
            var delayed = UUID.randomUUID();
            assertEquals(PracticeError.PRACTICE_EXPIRED, assertThrows(PracticeRuns.Failure.class,
                    () -> runs.release(owner, null, delayed)).error());
            assertEquals(PracticeError.PRACTICE_EXPIRED, assertThrows(PracticeRuns.Failure.class,
                    () -> runs.allocate(owner, null, delayed)).error());
            verify(databases, never()).create(otherSlot);

            var received = UUID.randomUUID();
            String active = runs.allocate(owner, null, received);
            assertNotEquals(neighbor, active);
            runs.release(owner, active, null);
            assertEquals(PracticeError.PRACTICE_EXPIRED, assertThrows(PracticeRuns.Failure.class,
                    () -> runs.allocate(owner, null, received)).error());
            String replacement = runs.allocate(owner, null, UUID.randomUUID());
            assertNotEquals(active, replacement);
            verify(databases, times(2)).create(otherSlot);
            try (var lease = runs.acquire(owner, neighbor)) {
                assertEquals(neighborPool, lease.dataSource());
            }
        } finally {
            runs.closePools();
        }
    }

    @Test
    void joinsAStartTheDatabaseIsStillPreparing() throws Exception {
        var databases = mock(PracticeDatabases.class);
        var pool = mock(HikariDataSource.class);
        var preparing = new CountDownLatch(1);
        var finishPreparation = new CountDownLatch(1);
        String database = PracticeDatabases.NAMES.getFirst();
        when(databases.enabled()).thenReturn(true);
        when(databases.create(database)).thenAnswer(call -> {
            preparing.countDown();
            assertTrue(finishPreparation.await(10, TimeUnit.SECONDS));
            return pool;
        });
        var runs = new PracticeRuns(databases, 1, Clock.systemUTC());
        var owner = new PracticeRuns.Owner(UUID.randomUUID(), null);
        var attemptId = UUID.randomUUID();

        try (var executor = Executors.newFixedThreadPool(2)) {
            var original = executor.submit(() -> runs.allocate(owner, null, attemptId));
            try {
                assertTrue(preparing.await(10, TimeUnit.SECONDS));
                var retryStarted = new CountDownLatch(1);
                var retry = executor.submit(() -> {
                    retryStarted.countDown();
                    return runs.allocate(owner, null, attemptId);
                });
                assertTrue(retryStarted.await(10, TimeUnit.SECONDS));
                assertThrows(TimeoutException.class, () -> retry.get(250, TimeUnit.MILLISECONDS));
                finishPreparation.countDown();
                assertEquals(original.get(10, TimeUnit.SECONDS), retry.get(10, TimeUnit.SECONDS));
                verify(databases).create(database);
            } finally {
                finishPreparation.countDown();
            }
        } finally {
            runs.closePools();
        }
    }

    private PracticeRuns.Owner browserOwner(PracticeRuns runs, UUID accountId, MockHttpSession session) {
        var request = new MockHttpServletRequest();
        request.setSession(session);
        return PracticeBrowserSession.owner(request, runs, accountId);
    }
}
