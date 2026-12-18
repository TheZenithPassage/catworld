package com.allegaeon.catworld.practice;

import com.allegaeon.catworld.model.UserRole;

import javax.sql.DataSource;
import java.util.function.Supplier;

public final class PracticeContext {
    private static final ThreadLocal<Selection> CURRENT = new ThreadLocal<>();

    private PracticeContext() {}

    static void enter(DataSource dataSource, UserRole role, PracticeRuns.PreparedScenarios prepared) {
        CURRENT.set(new Selection(dataSource, role, prepared));
    }

    static void clear() {
        CURRENT.remove();
    }

    static DataSource dataSourceOr(DataSource ordinary) {
        var selection = CURRENT.get();
        return selection == null ? ordinary : selection.dataSource();
    }

    public static boolean active() {
        return CURRENT.get() != null;
    }

    public static String actorUsername() {
        return usernameFor(role());
    }

    static UserRole role() {
        return CURRENT.get().role();
    }

    static PracticeRuns.PreparedScenarios preparedScenarios() {
        return CURRENT.get().prepared();
    }

    // Fixed fixture data can include catalog entries that a staff operator may read but not publish.
    static <T> T seedAsAdministrator(Supplier<T> fixture) {
        var selection = CURRENT.get();
        if (selection == null) throw new IllegalStateException("Scenario requires an isolated practice database");
        CURRENT.set(new Selection(selection.dataSource(), UserRole.ADMIN, selection.prepared()));
        try {
            return fixture.get();
        } finally {
            CURRENT.set(selection);
        }
    }

    static String usernameFor(UserRole role) {
        return role == UserRole.ADMIN ? "practice-admin" : "practice-staff";
    }

    private record Selection(DataSource dataSource, UserRole role, PracticeRuns.PreparedScenarios prepared) {}
}
