# Local review gallery

A read-only viewer for selected synthetic Design QA journeys. The gallery does not run
inside CatWorld or its Docker images and cannot start, update or sign in to a product.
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
scheduled job. Normal `npm run test:design` runs that include the booking journey now
publish its matching results, even if the viewer is closed. The focused capture command
runs the same test and reports publication errors as failures. To use installed Chrome
set `CATWORLD_LAYOUT_BROWSER=chrome` as for Design QA. Run `npm run gallery:test` to
exercise the publisher and viewer with temporary data.

Enrollment belongs to the Git checkout and its linked worktrees that include this hook.
CI, other engines and tests without the selected journey are excluded. Use
`REVIEW_GALLERY_OFF=1` for one run or `npm run gallery -- disable` to stop future
publication. Disabling keeps the history. Use a separate absolute `REVIEW_GALLERY_HOME`
for experiments. Keep the normal data folder outside any checkout or shared directory.

## Evidence and recovery

- Build the intended revision before QA. The source label identifies the checkout at
  capture and any local frontend edits. A separate fingerprint identifies the actual
  browser output. It does not certify how that output was built or deployed.
- The booking fixture covers the initial form and the family with a deposit, separately.
  Only these two declared states of the isolated, synthetic route can supply screenshots.
  Three real browser viewports use one locale, clock and theme. The test checks the
  expected state and decodes each PNG. No model, OCR, upload, watcher or image approval
  participates. Snapshots show rendered results. They cannot establish a real save.
- When changing fixture meaning or framing, bump the scenario revision in
  `frontend/review-gallery.mjs`. Otherwise the same build and scenario are one observation.
  Identical media across builds is reused. A reference must match the scenario and context.
  Opening a detail records the last viewed version in that browser only. History and copied
  links retain the chosen versions. Reopening the root shows the latest question.
- The default private directory is `~/.local/share/private-review-gallery`. The publisher
  keeps its enrollment and SQLite intake/receipts outside `public`. The journal serializes
  publishers. It checks the expected version, Git ancestry and build time, writes media by
  digest and replaces one complete index. A stopped writer releases the lock. A retry
  recognizes a batch that was already published. A failed journey never publishes a
  partial comparison. Rerun the journey after a failure before durable intake.
- Run `npm run gallery -- status` for pending IDs. Use `npm run gallery -- retry` for
  ready work after an interruption. If a batch conflicts or failed capture validation,
  inspect the checkout and re-run the intended journey against the current reference.
  Then use `npm run gallery -- discard <id>` to close that superseded failed or conflicting
  entry. Never edit the index or overwrite a newer result to resolve a conflict.
- Serve only on the local machine. The viewer accepts reads of its static files, index
  and named images. It has no remote authentication. External access and interactive
  deployments require separate authorization and protection. Keep data, screenshots,
  operational settings, traces and reports out of Git.
