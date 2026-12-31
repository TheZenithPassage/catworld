# Local review gallery

A read-only viewer for selected synthetic Design QA journeys. The gallery does not run
inside CatWorld or its Docker images. Only the separately installed private launcher can
mount the owner action below. This default local command has no update capability.
Use a trusted checkout on the designated publishing computer. Use Node 22.13 or newer
with built-in SQLite and the frontend's existing dependencies and Chromium installation.

## Run from frontend

```sh
npm run gallery -- enable
npm run build
npm run gallery:capture
npm run gallery -- serve
```

Open the loopback address printed by the server. Keep that process running while reading.
Restart the last command after restarting the computer. Stored comparisons survive a
restart, new build, test cleanup or removal of the originating worktree. There is no
scheduled job. Normal `npm run test:design` runs that reach an enrolled checkpoint now
publish the matching results after that journey passes, even if the viewer is closed. The focused capture command
runs the same test and reports publication errors as failures. To use installed Chrome
set `CATWORLD_LAYOUT_BROWSER=chrome` as for Design QA. Run `npm run gallery:test` to
exercise the publisher and viewer with temporary data.

Enrollment belongs to the Git checkout and its linked worktrees that include this hook.
CI, other engines and tests without the selected journey are excluded. Use
`REVIEW_GALLERY_OFF=1` for one run or `npm run gallery -- disable` to stop future
publication. Disabling keeps the history. Use a separate absolute `REVIEW_GALLERY_HOME`
for experiments. Keep the normal data folder outside any checkout or shared directory.

## Evidence and recovery

- In **Galería**, use **Comparar en móvil** (or the selected size) to step through
  different image pairs with the arrows. **Cambios → Ver todas** returns to the
  full list in place. A manual device or history selection also exits this shortcut.
  The reference stays the same when switching devices. Existing links remain pinned.
- Capture resting states with the pointer out of the way. When the scenario and
  context match the last publication, omit a repeat if all three views match or
  differ only by one 8-bit step in at most 0.1% of the color channels per view.
  Compare in the existing synthetic browser. Keep the original three PNGs if any
  view exceeds that tolerance. The shortcut skips quiet sizes within such a
  comparison. History still opens the actual files. The publisher checks the
  comparison base under the usual lock. Never rewrite a historical capture. A different
  image may still reflect rendering differences rather than a design decision.
- Build the intended revision before QA. The source label identifies the checkout at
  capture and any local frontend edits. A separate fingerprint identifies the actual
  browser output. It does not certify how that output was built or deployed.
- The checkpoint list in `frontend/review-gallery.mjs` covers the blank sign-in, monthly
  calendar with and without a filter, adjusted quote (including selected text after a denied copy),
  stay selection and details, empty stay and deposit,
  demo entry, invitation, first practice step, family intake, approval, editor and
  public welcome. Only named synthetic states can supply screenshots.
  Reuse a journey's existing PNG at the matching viewport. Capture missing sizes on
  the same page and restore the viewport. The test checks the
  expected state and decodes each PNG. No model, OCR, upload, watcher or image approval
  participates. Snapshots show rendered results. They cannot establish a real save.
- When changing fixture meaning or framing, bump the scenario revision in
  `frontend/review-gallery.mjs`. Otherwise the same build and scenario are one observation.
  Identical media across builds is reused. A reference must match the scenario and context.
  Opening a detail records the last viewed version in that browser only. History and copied
  links retain the chosen versions. Reopening the root shows the latest question.
- The default private directory is `~/.local/share/private-review-gallery`. The publisher
  keeps its enrollment and SQLite intake/receipts outside `public`. The journal serializes
  publishers. After validating the entire batch, it checks each card's expected version,
  Git ancestry and build time, writes media by digest and replaces the index once for
  all valid updates in the run. A conflicting card keeps its current version and history.
  The run reports its published count and lists the pending card keys in its conflict note.
  A stopped writer releases the lock. A retry recognizes each already published card.
  The entire run must pass its test, capture and validation before any card is published.
- Run `npm run gallery -- status` for pending IDs. Use `npm run gallery -- retry` for
  ready work after an interruption. If a batch conflicts or failed capture validation,
  inspect the checkout and re-run the intended journey against the current reference.
  Then use `npm run gallery -- discard <id>` to close that superseded failed or conflicting
  entry. Never edit the index or overwrite a newer result to resolve a conflict.
- Serve on loopback only. The default viewer accepts reads of static assets, index and
  named images. The visible tab checks for new cards every 45 seconds. Switching to
  new results is explicit. Never commit private data, captures, settings or traces.

## Earlier linked 1.3 checkouts

Until the gallery branch is integrated, use the gallery checkout's
`frontend/gallery-qa.mjs` with Node from the **target frontend** immediately after
building that target. Pass ordinary Playwright filters and worker options. This is
a replacement for one invocation of `npm run test:design`, never an additional run.
It checks the shared Git directory and the three original journey definitions,
then exercises the target's build and assets without writing to tracked files.
If definitions differ, run that checkout's own suite and reconcile its differences
before publishing. Retire this temporary launcher once the release contains the hook.

## Existing private host only

Keep the user-specific shell, shortcuts, access settings, image store and database
outside the checkout. Install a reviewed copy of the viewer, `update.js`, `update.css`,
`control.mjs`, `host.mjs`, `preview.mjs`, `start-private.mjs` and the frontend's
`preview-access.mjs` with its locked jose package in a versioned child of the gallery root.
The private shell loads update.css and deferred update.js ahead of gallery.js.
The private launcher expects local `access.json` with origin, issuer, audience,
owner email in `owner` and the absolute Git checkout in `repository`. Configure Access
for the whole hostname, including the control. Never expose the loopback origin directly.

Open **Abrir CatWorld → Actualizar CatWorld** to request a refresh. Only the owner's
validated same-origin POST can start work. A reload or a gallery publication cannot.
Opening the dialog compares captures with the last checked revision. The button
checks the latest candidate before applying any update.
The host checks PR 492 against its designated branch, the running private projects,
image revisions, effective Compose hashes, mounted inputs and local HTTP responses.
Unchanged units retain their original revision. The pinned preview templates leave
outbound services disabled. New Compose, Docker build instructions or schema changes
beyond the reviewed candidate require a host review. No release workflow runs.

Each operation stages immutable sources, backs up the synthetic database before
migrations and verifies changed services individually. A failed replacement attempts
to restore the previous unit. Keep previous files, image tags, private data and
the status receipt in the private host folder. Verify the per-service result after
an interruption and use the same button to retry. HTTP checks establish availability
only. A saved booking or form submission needs independent functional evidence.
