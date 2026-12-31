package com.allegaeon.catworld.practice;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSessionBindingEvent;
import jakarta.servlet.http.HttpSessionBindingListener;
import org.springframework.http.HttpHeaders;
import org.springframework.web.util.WebUtils;

import java.util.UUID;

/** Keeps the practice lifetime tied to the authenticated servlet session that started it. */
public final class PracticeBrowserSession implements HttpSessionBindingListener {
    private static final String ATTRIBUTE = PracticeBrowserSession.class.getName();
    private final PracticeRuns.BrowserSession browser;

    private PracticeBrowserSession(PracticeRuns runs) {
        browser = runs.new BrowserSession();
    }

    public static PracticeRuns.Owner owner(HttpServletRequest request, PracticeRuns runs, UUID accountId) {
        if (accountId == null || request.getHeader(HttpHeaders.AUTHORIZATION) != null)
            return new PracticeRuns.Owner(accountId, null);

        var session = request.getSession(false);
        if (session != null) {
            try {
                synchronized (WebUtils.getSessionMutex(session)) {
                    var binding = (PracticeBrowserSession) session.getAttribute(ATTRIBUTE);
                    if (binding == null) {
                        binding = new PracticeBrowserSession(runs);
                        session.setAttribute(ATTRIBUTE, binding);
                        if (session.getAttribute(ATTRIBUTE) != binding)
                            throw new PracticeRuns.Failure(PracticeError.PRACTICE_EXPIRED);
                    }
                    return new PracticeRuns.Owner(accountId, binding.browser);
                }
            } catch (IllegalStateException endedSession) {
                // The session ended between authentication and practice routing.
            }
        }
        throw new PracticeRuns.Failure(PracticeError.PRACTICE_EXPIRED);
    }

    @Override
    public void valueUnbound(HttpSessionBindingEvent event) {
        browser.close();
    }
}
