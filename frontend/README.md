# CatWorld Frontend

Angular frontend for the CatWorld cat boarding management application.

## Features

- Role-aware navigation with a remembered desktop sidebar preference and a phone layout.
- Owner, cat and vet management screens.
- Monthly calendar home with a daily agenda, scheduled stay status and
  access to upcoming arrivals that need preparation.
- Stay quotes, reservations with an optional deposit, agreement confirmation
  and payment management. Stay details and ordinary edits open in dialogs.
- Internal tasks and administrator-only price and payment history.
  The [shell](src/app/app.ts) moves destinations to the overflow menu as space changes.
- Private household intake with per-cat requests, staged vaccination evidence
  and administrator review. Cat profiles and internal galleries remain protected.
- ADMIN-only configuration of dated nightly rates, transfer rates and litter rates.
- Paginated operational overviews and complete record details.
- Responsive FullCalendar with daily-label, daily-count and entry/exit modes.
  Status, owner, cat and date filters apply across views. Opening or closing
  the filter panel preserves drafts and keeps the applied criteria visible.
  Closing a daily summary returns to the same calendar.
- [Contextual help](../docs/ARCHITECTURE.md#contextual-help-and-stay-guidance)
  during ordinary work and optional [isolated practice](../docs/ARCHITECTURE.md#administration-practice-data-and-recovery).
- English and Spanish interface.
- Light/dark mode in the public and authenticated shells, with a local browser preference.
- Angular Material foundation for interactive UI components and application-wide theming.
- Responsive component SCSS for layout and product-specific presentation.

## Run Locally

From `frontend/`:

```bash
npm install
npm start
```

The development server runs on port 4200 and is available to other devices on
the same LAN at:

```text
http://<PC_LAN_IP>:4200
```

The local backend is expected at `http://localhost:8080`. During development,
the Angular server proxies requests from `/api` to that backend, so LAN clients
only connect to the Angular server.

The development API base URL is configured under:

```text
src/environments/
```

## Validation

```bash
npm run format
npm run format:check
npm run build
npm run test:ci
```

### Browser layout check

From `frontend/` with Node.js 22, run:

```bash
npm ci
npx playwright-core install chromium
npm run build
npm run test:layout
```

With Chrome already installed, set `CATWORLD_LAYOUT_BROWSER=chrome` in the
environment to use it and skip the Chromium installation. Rebuild whenever the
application under test changes.

For browser-specific changes such as replacing a populated date segment,
run the same checks with a second engine. Install the selected test browser
with `npx playwright-core install webkit` or `npx playwright-core install firefox`.
Set `CATWORLD_LAYOUT_BROWSER` to `webkit` or `firefox` for `npm run test:layout`.
Firefox uses a narrow viewport and touch input without mobile emulation.
These checks do not exercise a physical phone keyboard.

The check serves the built Angular files inside an isolated browser context and
intercepts API calls with fictional data. It requires no server, open port or
credentials and blocks requests to other origins. It signs in, declines the
practice invitation, signs out and checks the next entrance in motion.
It restores the session on a direct link and checks the sidebar controls in
both desktop states, and checks the relative position of the booking dates and
transfer checkbox. It checks fields inside the form and the payment dialog
at desktop and phone widths, including the 195 CSS pixel stress case.
Frontend CI runs the same check in Chrome after the build and unit tests.

### Design QA for a candidate

Run on demand after the build above. Playwright Test defaults to Chromium
or the same `CATWORLD_LAYOUT_BROWSER=chrome` setting. It uses fictional data,
the local build, family intake files and the public guide. No live services,
accounts or private links are needed.

```bash
npm run test:design
npx playwright show-report tmp/design-qa/report
```

On the designated local review host, the [private gallery](../scripts/review-gallery/README.md)
can preserve and publish selected synthetic comparisons during this run. It is off
by default. The focused `npm run gallery:capture` selects the journeys with gallery
checkpoints, including returning to a calendar day, a balance or the intake queue.
Tag each selected journey with `@gallery` in `design-qa.spec.mjs`. Its checkpoint
must also be declared in `gallerySteps` in `review-gallery.mjs`. Check the selection
with `npm run gallery:capture -- --list`. Renaming a journey preserves the selection
as long as it keeps the tag. Adding a question no longer requires a package change.

Use `npm run test:design -- --grep "Practice"` for a focused rerun. Set
`CATWORLD_QA_VIDEO=1` for video (`npx playwright install ffmpeg` if needed).
Use `--trace on` after the npm argument separator to investigate a successful
interaction. Failures retain traces by default.

For browser-sensitive changes, repeat the affected journey with another
installed engine. Unset `CATWORLD_LAYOUT_BROWSER` before selecting WebKit or
Firefox with Playwright Test. For example, check keyboard return under the
sticky toolbar with `npm run test:design -- --browser=webkit --grep "previous guide field"`.
The engine flag applies to Design QA. The layout tests use the environment
variable described above.

The report pairs screenshots with axe findings at sign-in, on the calendar,
while starting a reservation, entering practice, opening a family request,
editing the guide and reading it. The editor check moves back by keyboard
under the publication toolbar. A passed run means the scripted actions and
scans completed.
Check the console warnings and the report's violations and incomplete checks.
They require assessment. Inspect ordinary states too. For a motion judgment,
replay the interaction with normal motion. Captures can finish animations early.
The practice test enters on a narrow viewport with reduced motion, then
resizes the same step to desktop. Its video cannot verify a normal-motion
transition or an independent desktop entry.

Keep the revision, local differences, browser and scope with the review. The
next run replaces the local results under `tmp/design-qa/`. Keep useful evidence
locally before rerunning. Use [the shared review method](https://github.com/TheZenithPassage/product-context/blob/main/skills/design-user-interfaces/SKILL.md#design-qa)
before accepting any image as a visual reference. These checks complement the
layout tests and cannot verify real session or data boundaries.

## Structure

```text
src/app/
  core/       authentication, configuration and infrastructure
  features/   feature-specific screens and logic
  app.*       application shell and navigation
  shared/     reusable UI and helpers
```

## UI Foundation

Angular Material and Angular CDK are the default foundation for interactive UI
components, theming and shared UI behavior in the authenticated administration
interface.

Start with [frontend responsibilities](../docs/ARCHITECTURE.md#frontend-ui-foundation)
when changing shared controls, overlay behavior or an integration with
FullCalendar. Pages own their form state, payloads, validation timing and
navigation. Consult the [shared layout](../docs/ARCHITECTURE.md#styling-responsibilities)
before changing local spacing. [Date and time entry](../docs/ARCHITECTURE.md#date-and-time-entry)
is shared between administration and practice.

## Theme preference

The theme choice belongs to the browser and applies across sign-in and
sign-out. [Theme initialization and updates](../docs/ARCHITECTURE.md#material-theming)
must agree across first paint, the running application and overlays. The
standalone intake site has independent styles and receives shared artwork
and fonts through the [frontend image build](Dockerfile).

## Production

The production build is served by Nginx from an immutable ARM64 image through
Docker Compose. Browser requests to `/api` are proxied to the internal Spring
Boot service. The frontend binds only to host loopback for the dedicated
Cloudflare Tunnel; Cloudflare Access protects the admin hostname. See the
[operations runbook](../docs/OPERATIONS.md) for the release and deployment
procedure.

See the [root README](../README.md) for the complete project overview and startup instructions.
