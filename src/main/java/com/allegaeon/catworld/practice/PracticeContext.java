package com.allegaeon.catworld.practice;

import com.allegaeon.catworld.model.UserRole;

import javax.sql.DataSource;

public final class PracticeContext {
    private static final ThreadLocal<Selection> CURRENT = new ThreadLocal<>();

    private PracticeContext() {}

    static void enter(DataSource dataSource, UserRole role) {
        CURRENT.set(new Selection(dataSource, role));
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
        return usernameFor(CURRENT.get().role());
    }

    static String usernameFor(UserRole role) {
        return role == UserRole.ADMIN ? "practice-admin" : "practice-staff";
    }

    private record Selection(DataSource dataSource, UserRole role) {}
}
