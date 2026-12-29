# CatWorld architecture

## Source of truth

Use this map when a change crosses a boundary or when two similar values
have different meanings. [Product Context](../README.md#architecture-and-operations)
records intent and approved requirements. Check behavior against the code,
configuration and migrations on the revision under review. Investigate any
discrepancy before changing a rule.

| Change | Related decisions |
| --- | --- |
| [Stay dates or participants](#stay-model) | [Availability and status](#scheduled-stay-lifecycle), [preparation](#calendar-and-upcoming-preparation) and [pricing](#quotes-and-agreements) |
| [A household request](#cat-profiles-and-family-intake) | Access to each cat, staged evidence, staff review and [catalog identity](#catalogs-and-historical-values) |
| [An agreement or payment](#payments) | The accepted basis, current balance and [history that survives deletion](#auditing) |
| [Access or deletion](#authentication) | The current actor, the affected records and [database constraints](#persistence) |
| [Shared controls](#frontend-ui-foundation) | Return paths, [live assistance](#contextual-help-and-stay-guidance) and [isolated practice](#administration-practice-data-and-recovery) |

## Architecture style

CatWorld runs as a layered Spring Boot monolith. In the [backend](../src/main/java/com/allegaeon/catworld/),
controllers and DTOs define the HTTP boundary. Services resolve the
current account, apply business rules and own the transaction. Repositories
own queries and locking. Angular owns unsaved work and how the operator returns to it.
Several rules have both a single-record implementation and a database
predicate for filtering before pagination. Check both when changing one.

The [administration](../frontend/src/app/) and [family form](../frontend/intake-site/)
share a backend but have separate entry points and credentials. Nginx
serves the clients and proxies API requests. Network access to the
administration does not establish an application role. See
[Operations](OPERATIONS.md#production-topology-and-boundaries) for the
deployment boundary, release pair, demo reset and recovery procedures.

The [public website](OPERATIONS.md#public-boarding-website) has its own static
Nginx origin. The administration publishes ordered editorial content and
media to one configured directory. The public server reads the published
files and has no route to the API or MySQL. The administration API returns a
revision for the guide and its text, independent of the album. Guide writes
check the draft's revision under the same lock as publication in the single
administration instance that writes the directory.
The [Cat World guide](../frontend/public/guide-preview/)
owns the navigation, themed illustrations, footer and responsive layout. Its renderer runs
on the standalone site and in the editor's same-origin preview, which uses
the draft and local image URLs without publishing them. The preview keeps
theme changes in memory. Only the [public entry point](../public-site/site.js)
remembers the guide theme, reads the published manifest and enables sharing
and external links. Shared links identify a public tab and omit search parameters.

## Persistence

[Flyway migrations](../src/main/resources/db/migration/) own the MySQL schema.
Hibernate validates it. Some installations applied migrations in a different
order across releases. [HistoricalMigrationConfig](../src/main/java/com/allegaeon/catworld/config/HistoricalMigrationConfig.java)
recognizes specific histories and limits out-of-order work to their missing
steps before normal migration resumes. Preserve applied checksums. A clean
install cannot demonstrate that an older database upgrades correctly.

For changes to migration history, native reads, locks or constraints, use
the relevant MySQL cases under [backend tests](../src/test/java/com/allegaeon/catworld/)
and the [validation instructions](../README.md#validation). The
[diagrams](uml/) and [earlier upgrade evidence](V1_DATABASE_UPGRADE_VALIDATION.md)
describe particular relationships or runs. Check their scope before relying
on them for a later release.

## Authentication

[Spring Security](../src/main/java/com/allegaeon/catworld/config/SecurityConfig.java)
authenticates staff against the account table. Startup credentials bootstrap
an empty table. Changing them leaves populated installations alone.

Private administration uses a server session. On initial navigation Angular
asks `GET /api/auth/session` for the current identity and a CSRF token before
opening protected routes or restoring practice. The login form sends credentials
once to `POST /api/auth/session`. The browser handles the HttpOnly cookie.
The [interceptor](../frontend/src/app/core/auth/auth.interceptor.ts) attaches the
expected account ID to private requests and the CSRF token to writes. The ID
guards against switching accounts in another tab. The authenticated server
identity remains authoritative. Signing out uses `DELETE /api/auth/session`.

The default session has a one-hour idle limit. The server reports the
remaining time and configured limit on session responses. Status checks
and passive refreshes cannot extend the deadline. This includes
`POST /api/stays/quote-preview`, which calculates a price from a request body
and can run automatically. The calculation still checks authentication and
pricing permissions, and browser sessions require the matching account ID
and CSRF token. When an ordinary request counts as activity, the server uses
its arrival time to calculate the deadline. A delayed response cannot renew
an expired session.

The browser limits how often it reports genuine input such as editing a
draft. Clicking or using the keyboard to request the current price is
reported through the same activity mechanism. The server checks the account
and CSRF token on `PUT /api/auth/session`. This also lets staff continue from
the five-minute warning.

The browser covers the administration screen at its last known deadline
even without a network connection. The open tab keeps the editor in
memory and blocks private requests. Reopening it requires the server to
confirm the same account identifier, role and account revision. A signed-out
operator enters their password again. An explicit sign-out, revoked access
or a different identity closes the editor. Other tabs receive the sign-out
event. A timestamp in browser storage covers a suspended tab that missed
it. This timestamp contains no account details or credentials. Closing or
reloading the tab discards its unfinished work. Practice databases end
with their original session. Returning staff can resume the saved lesson
in a fresh environment.

An explicit choice on a personal
device adds a separate, revocable cookie. Its server record stores a digest
of the random value and the account version. Its original 30-day deadline
also limits any session it restores. Signing out revokes this device's
grant. Disabling an account or changing its credentials or role invalidates
access. Losing authentication never saves an unfinished form.

Tabs share one account per browser profile. A new tab can restore that
account. An existing tab with a different expected account asks the operator
to reload before switching. Never replay a write to recover a session.

The demo keeps its explicit credentials and generation check across shared
dataset resets. Existing API clients that supply HTTP Basic explicitly do
not need a browser session. Family invitations use their own bearer token.

Private password sign-in and HTTP Basic share one attempt limit. The fifth
failure within the last five minutes for a normalized login name starts a
five-minute pause. The server returns `429` and `Retry-After` in seconds
from that failure. Further requests during the pause leave its deadline in place.
Successful authentication clears previous failures. The bounded counters
live in the application process. Established sessions and remembered grants
use their existing validation on requests that need no password.

Route guards and response hints reflect access. Services recheck the
persisted actor and applicable record state when writing. Removing an
account, demoting it and disabling it can all remove the last enabled
administrator. [UserAccountService](../src/main/java/com/allegaeon/catworld/service/UserAccountService.java)
protects the current administrator's own access. All three paths resolve
the target before locking the enabled administrators and checking that
another will remain. Role and enabled status update separately so neither
can overwrite the other from a stale read. Each update advances the
timestamp because these statements bypass JPA auditing.

### Deletion and attribution

Creator identity comes from the authenticated account. For owners, cats,
vets and stays, `canDelete` combines [creator and age policy](../src/main/java/com/allegaeon/catworld/service/DeletionAuthorizationPolicy.java)
with entity-specific constraints. On deletion authorize before inspecting
protected relationships, then recheck references and flush inside the
transaction. A reference can appear after the hint was rendered.

Historical participation still blocks cat deletion. Even annulled payments
block stay deletion while their rows exist. After payment removal, its
history still restricts who can delete the stay. Account references preserve
creator and audit attribution. [Internal tasks](#internal-operations-tasks)
survive deletion even when their optional link is cleared.

### Contact edits

Owner and veterinarian responses include an `editVersion`. Updates require the
version from the editor's last reviewed snapshot as `expectedEditVersion`. Each
service checks it while holding the contact row lock and flushes before returning
the saved version. Hibernate advances it on entity changes. Other database writes
to contact fields must advance it in the same transaction. On `CONTACT_EDIT_STALE`,
the editor keeps its draft, compares it with the latest saved fields and sends a
fresh update only after the operator reviews the differences.

## Stay model

A stay groups one owner's cats under one schedule and cancellation. A cat
needing an independent departure or cancellation needs its own stay.
`Stay.owner` preserves who booked the stay even if a cat changes
household later. Lookup shows current relationships. Deriving past ownership
from that lookup would rewrite history. `StayCat` also carries historical
per-cat pricing choices.

### Scheduled stay lifecycle

The facility clock connects [Spring](../src/main/java/com/allegaeon/catworld/config/ApplicationClockConfig.java)
and Angular through `BUSINESS_TIME_ZONE` and the runtime configuration.
Stay times are local wall times, payment dates are calendar dates and audit
events are UTC instants. Converting all three through the browser's zone can
change a booking day or the reporting period.

- **Status.** [StaySchedule](../src/main/java/com/allegaeon/catworld/model/StaySchedule.java) derives status at
  read time. Cancellation takes precedence and an earlier recorded closure
  remains final. A repeated local hour cannot reopen a stay. The
  [overview predicates](../src/main/java/com/allegaeon/catworld/repository/StayOverviewReadRepository.java)
  must agree with the single-record decision before counting and paging.
  The list refreshes at the next relevant schedule boundary. This includes
  stays outside the current page or about to enter the selected statuses.
  Only a reservation can be cancelled. The ordinary editor requires an
  open stay. Payment eligibility has its own policy even after closure.
- **Editing.** `PUT /api/stays/{id}` requires the `editRevision` from the
  version the editor loaded, sent as `expectedEditRevision`. The service
  checks the schedule, notes and transfer revision under the stay write
  lock. Missing or outdated revisions return `409 STAY_EDIT_STALE`.
  Reload the record and review the draft before trying again. A vaccine
  override retry uses the same revision. Independent payments and price
  changes use their own checks.
- **Occupancy.** Crossing a scheduled boundary creates no evidence of a
  physical movement. Recorded movements can narrow the effective interval.
  [Availability](../src/main/java/com/allegaeon/catworld/service/StayBookingAvailability.java) checks it under
  the cat's write lock, excludes cancellations and allows consecutive stays
  to share an endpoint.
- **Nights.** The difference between scheduled local dates determines the
  current night count. A visit within one day has zero nights and
  still appears on that day. A captured pricing basis can differ from the
  current schedule.

### Calendar and upcoming preparation

The calendar loads the logical month, converting FullCalendar's exclusive
end to an inclusive date. Day filters include boundary days. The
[daily aggregation](../frontend/src/app/features/calendar/pages/calendar-page/calendar-daily-aggregate.ts)
counts distinct cats across the day, even when their times differ. It
keeps scheduled arrivals and departures separate from continuing attendance.
One cat can contribute both movements on the same day. Cancelled stays can
be looked up without contributing to the daily summary.

[StayVaccineCoverage](../src/main/java/com/allegaeon/catworld/service/StayVaccineCoverage.java) connects three
different decisions. Expiry on departure is already a conflict.

- Booking checks coverage on creation and when extending the stored end.
  An administrator's explicit override applies to that request alone.
  Other validations and later warnings remain in force.
- `UpcomingStaysService` evaluates the schedule and actionable preparation,
  including submissions the viewer can review. The upcoming list and a
  selected day's follow-up have different windows. A stay leaving the
  upcoming list does not close a family review.
- `HouseholdIntakePreparation` assesses each eligible cat through the
  selected reservation's departure when applicable, otherwise through its
  next stay or the current business date.

## Cat profiles and family intake

[Household intake](../src/main/java/com/allegaeon/catworld/service/CatIntakeService.java) separates permission
to submit, a pending proposal and an approved profile. A link grants access
only within its invitation. The family client reads the token from the
URL fragment and sends it as a bearer credential. The server stores only
its digest. Apply the same invitation, household and cat checks to staged files.
Staff notes and the private gallery stay outside the family response.
Care instructions can be shared.

- **Invitation.** The issued scope determines editable fields and permission
  to add cats. Older invitations can have different rights. Replacing or
  revoking a link ends recipient access while preserving received proposals
  for staff review.
- **Submission.** The family can revise a pending proposal. Previewing a
  photo does not stage it. A vaccine photo supports a reported dose. The
  recorded dates determine coverage. Registration through the household
  form has stricter completeness rules than internal creation.
- **Review.** Each cat is decided independently. Approval and dismissal
  check the proposal revision and, for an existing cat, its current version
  under the same row lock as the staff editor. Only approval promotes the
  selected values, portrait and evidence. A decision about one cat must
  leave other outstanding requests available.

[Profile writes](../src/main/java/com/allegaeon/catworld/service/CatMutationTransactionService.java) commit the
profile and staged photo changes together after native image normalization.
Keep libvips objects inside the native call. Ordinary reads carry
photo presence separately from protected bytes. Portrait framing belongs
to the portrait. Informational photos have independent identities scoped
to a cat.

### Catalogs and historical values

A birth year and an exact birth date represent different precision.
Preserve existing exact dates, including January 1. Deceased markers leave
historical bookings possible, while household eligibility is checked
separately. A missing litter preference cannot establish a billable choice.

[Catalog identity](../src/main/java/com/allegaeon/catworld/service/CatProfileOptionService.java) survives
renaming and hiding. A food variety belongs to its brand. Preserve unchanged
historical text and distinguish confirmed local wording from a published
option. Publishing is an independent write that survives cancelling review.
Pending proposals can protect referenced options and their parent brand
against deletion even before a profile uses them.

## Quotes and agreements

A quote can precede registration of the owner and cats. `StayQuoteService`
loads dated rates. [StayQuoteEconomics](../src/main/java/com/allegaeon/catworld/service/StayQuoteEconomics.java)
combines the accommodation, transfer legs, litter and adjustment. One
nightly rate covers the stay. The suggested period covers the most nights.
A tie needs an explicit choice. For a single cat, the duration tier uses
all scheduled nights even when a period covers only some. An unavailable
rate, an omitted extra and a waiver have different meanings when
reconstructing an agreement.

The [booking and pricing flows](../src/main/java/com/allegaeon/catworld/service/StayService.java) distinguish
three decisions.

- **Preview.** A refreshed suggestion can change independently of the
  operator's chosen amount. Selecting an extra changes the total by its
  contribution while retaining the adjustment. A late preview cannot submit
  the form. Preserve the draft on a stale calculation.
- **Commit.** A price agreed during booking and the first price set later
  share calculation rules but have different authorization. Revalidate
  the calculation against current inputs and rates at commitment. Save the
  agreement and its evidence in the same transaction. Where several rate
  locks are needed, their order is transfer, litter, then nightly.
- **Correction.** An ordinary schedule edit preserves an accepted quote.
  Changing the night count or transfer contribution can still require
  additional authority. Reopening a price preserves its original basis
  and subsequent corrections.
  Older agreements can lack some evidence. Do not reconstruct it from
  current rates.

## Payments

CatWorld records receipts collected elsewhere. Removing a payment does not
refund money. Whole monetary amounts cross the Angular boundary as decimal
strings because valid amounts can exceed JavaScript's safe integer range.

[StayPaymentEconomics](../src/main/java/com/allegaeon/catworld/service/StayPaymentEconomics.java) derives
totals and payment condition from active rows. The stay lock serializes
agreement and payment writes so a concurrent edit cannot take a known
agreement below the active total. `StayPaymentAuthorizationPolicy` uses
the current actor and stay status for ordinary changes. Permanent removal has
its own permission. Each mutation commits together with its evidence.

| State | Consequence |
| --- | --- |
| Explicitly pending price | A deposit can exist before a balance can be calculated. |
| Legacy stay with neither an agreement nor the pending marker | Treating this as pending would enable financial actions on historical records. |
| Cancelled stay with a known agreement | The operational balance is zero. Actual receipts still determine the payment condition. |
| Annulled payment | The row remains visible and contributes nothing to the active total. |

[Monthly reporting](../src/main/java/com/allegaeon/catworld/service/MonthlyPaymentsService.java) groups receipts
by payment date and outstanding stays by scheduled arrival. All active
receipts reduce the stay balance regardless of month. Filtering by a cat
retains the whole stay's amounts. The pending-only filter narrows the rows
after calculating the scope's known total and pending count.

## Auditing

JPA timestamps record when an entity changed. Financial history also needs
the actor, decision and context at that moment. The append-only records
keep foreign keys to the responsible accounts and store stay and payment
IDs without foreign keys. This preserves attribution and lets the evidence
survive operational deletion. Removal captures
the payment before deletion. Earlier records can lack a context snapshot.

The [activity read](../src/main/java/com/allegaeon/catworld/repository/SensitiveEconomicActivityReadRepository.java)
combines the event sources in SQL, pages event identities and then loads
their cats. Joining cats first would split or repeat events. Keep three
time questions separate.

- Event occurrence uses an inclusive start and exclusive end in UTC.
- The displayed household and stay dates come from the historical snapshot.
- A stay-date filter checks the **current** stay using inclusive local days.
  Deleted stays can appear in history but cannot match that filter.

## Internal operations tasks

[Task resolution](../src/main/java/com/allegaeon/catworld/service/OperationsTaskService.java) locks the task
before reading its latest transition. Retrying the last resolution can
succeed without adding a transition. A stale request cannot undo a later
change. The business date determines due groups. Deleting a linked entity
clears the optional link and leaves the task, transitions and recorded
actor names intact.

## Frontend UI foundation

The [application shell](../frontend/src/app/app.ts) derives destinations from one ordered,
role-aware list. Available space and translated labels determine which
items move into the overflow menu. A route can remain available while its
entry moves, including during practice. On return to a backgrounded tab,
the [runtime configuration](../frontend/src/app/core/config/runtime-config.service.ts)
requests a reload only for a confirmed build change. A reload also affects
[unsaved work](#administration-practice-data-and-recovery).

### Material theming

[First paint](../frontend/src/index.html) and [ThemeService](../frontend/src/app/core/theme/theme.service.ts)
resolve the same browser preference and operating-system fallback separately.
Keep them aligned. The [root theme](../frontend/src/styles.scss) reaches
overlays outside the page tree. The [family form](../frontend/intake-site/intake.css)
owns its styles separately. Stay identity, movement direction and operational
status are independent. Shared cues can also appear in date controls and
in text that never references a theme token.

### Styling responsibilities

[Shared layout styles](../frontend/src/app/shared/) govern page widths, profile forms,
dialogs and record lists. The space left by navigation or a dialog can
change while the viewport stays fixed. The scroll container determines
where headings stick. In the [calendar integration](../frontend/src/app/features/calendar/pages/calendar-page/),
the compact month follows the weekday header's sticky position. Watching
the title alone would switch early when intervening controls wrap.

### Material completion and native boundaries

Angular Material and CDK provide standard interactive controls and overlays.
Use their public APIs. Inline navigation keeps native link semantics and
short selections can use `matNativeControl` in a Material field. FullCalendar
owns its generated markup. Keep vendor-specific styling in that integration.

A bordered checkbox is one target. The projected label and
[choice directive](../frontend/src/app/shared/forms/choice.directive.ts) make the surface
actionable without letting a neighboring touch target intercept the press.
Keep independent actions outside that label. Use Material icon projection
for labeled buttons so shared alignment also applies to help.

### Route-free entity details

[Entity details](../frontend/src/app/shared/entity-detail/) keep their own parent stack,
page and focus. A stay opened from a day returns to that day. A stay
opened directly from the month returns to the month. Lightweight details
omit financial data. The separate pricing route returns to the originating
URL, which cannot reconstruct an arbitrary dialog stack.

[CreationFlowService](../frontend/src/app/core/creation-flow/creation-flow.service.ts)
keeps related registration drafts in the tab. The URL carries a flow ID. The service
checks the expected destination and restores each draft once from memory. A saved owner or cat
survives cancellation of the parent booking. Creating from a filtered list
can open the new stay once on return even if it falls outside the search.

### Record selection and filters

The [shared lookup](../frontend/src/app/shared/entity-lookup/) distinguishes typed text
from a selected identity. Editing invalidates the selection immediately.
An older search or ID lookup must never overwrite a later edit.
Check catalog controls as well when changing the shared selection styling.

Calendar and Stays share [search controls](../frontend/src/app/features/stays/components/stay-search-filters/).
Status changes apply immediately. Entity and date edits wait for explicit
application. Clearing the whole search resets draft and applied criteria
while keeping status visibility. [Stays](../frontend/src/app/features/stays/pages/stays-overview-page/stays-overview-page.ts)
reloads the first page when removing applied criteria.
[Calendar](../frontend/src/app/features/calendar/pages/calendar-page/calendar-page.ts)
filters the loaded month. Reusing the controls in activity history still
requires its [distinct time semantics](#auditing).

### Date and time entry

[TemporalPicker](../frontend/src/app/shared/temporal-picker/) shares direct entry and a
visual editor across administration and practice. The native input supplies
calendar constraints and the local ISO value. Direct entry advances after a
single digit when no two-digit value starts with it and another part follows.
An incomplete edit and a cleared optional field can both serialize to an empty
value. Use the draft state to tell them apart. The dialog edits a separate
draft so cancelling can restore partial input. A practice hint never constitutes
a selection.

### Contextual help and stay guidance

[Contextual help](../frontend/src/app/shared/guidance/) follows rendered controls. A task
can target a different region from its help topic. FullCalendar registers
and removes targets with its own rendering lifecycle. When practice is
disabled, live booking guidance can operate on **real records**. Leaving
that assistance preserves drafts and completed writes.

A change to the [daily calculation](#calendar-and-upcoming-preparation)
or a visual cue can leave the grid correct and its instructions wrong.
Check [ordinary help](../frontend/src/app/shared/guidance/guidance.translations.ts) and
[calendar practice](../frontend/src/app/features/calendar/practice/calendar-exploration.translations.ts)
in both languages. These explanations live outside the central application
catalog.

### Administration practice data and recovery

[PracticeAccess](../frontend/src/app/core/practice/practice-access.ts) decides entry after
authentication, before a business route loads. The welcome can display
an inert calendar without fetching operational records or allocating a run.
[PracticeStage](../frontend/src/app/shared/practice/practice-stage.ts) anchors
Driver.js to rendered controls. Introductions center on the area being
presented or the visible workspace. Task guidance keeps the action usable
and its result readable. Practice exercises use ordinary services.
The lesson and the user's role determine the available actions.
A simulated family response stays inside the exercise. A successful action
on the expected record advances an interactive task. The highlight alone
cannot establish completion.

An [instruction](../frontend/src/app/core/practice/lesson.ts) distinguishes
the current control and its allowed alternatives from the evidence an
operator needs to read. [PracticeJourney](../frontend/src/app/shared/practice/practice-journey.ts)
and [calendar practice](../frontend/src/app/features/calendar/practice/calendar-exploration.ts)
resolve those references against the live screen. The stage handles the
[visible evidence](../frontend/src/app/shared/practice/practice-context.ts)
and the handoff between layers. Making a result readable must never grant
an action or advance an exercise. When changing a dialog or replacing a
record in place, check the return path as well as the initial highlight.

An instruction can attach an optional [visual cue](../frontend/src/app/shared/practice/practice-gesture.ts)
to a result. The stage owns its placement and lifetime. Keep it independent
of the advance condition, the animation of the underlying records and the
saved checkpoint. Rebuilding the screen must preserve the evidence without
replaying the reaction.

Help waits for outstanding writes and for the originating editor's requests
before offering entry to practice. Changing context cancels remaining reads.
Exercise requests carry both
a practice marker and a run handle. After staff authentication,
[PracticeRequestFilter](../src/main/java/com/allegaeon/catworld/practice/PracticeRequestFilter.java) checks
the operation and account, binds the temporary data source and clears the
context when the request ends. An invalid or expired exercise request must
fail without falling back to operational data. [Provisioning](OPERATIONS.md#enable-administration-practice)
separates the MySQL credentials and reserved databases.

Recovery depends on three distinct lifetimes.

- **Learning progress.** [PracticeHistory](../frontend/src/app/core/practice/practice-history.ts)
  keeps checkpoints per account ID, browser origin and scope. A reused login
  name does not identify the same account. Earlier name-only checkpoints
  cannot be attributed safely and may lead to a fresh invitation. Saving and exiting
  pauses for manual resumption. An interruption leaves an active checkpoint
  for a recovery offer after authentication. If local storage fails, progress
  can be limited to the running page.
  An accepted entry keeps its scope and resume choice while the first
  exercise is preparing. The recovery offer uses this choice until the
  checkpoint can be saved.
- **Practice records.** Resuming rebuilds the task in a fresh database.
  A tab's handle lets [PracticeRuns](../src/main/java/com/allegaeon/catworld/practice/PracticeRuns.java) replace
  an earlier run without retrieving its rows. Before requesting a run, the tab
  remembers an account-scoped attempt ID so it can recover the same allocation
  if the response is lost. Confirmed exit can request release while that
  attempt is still preparing. Exercise requests require the server-issued run
  handle. The server remembers up to 256 cancelled attempts for five minutes
  to ignore out-of-order start requests. Completion and confirmed exit release
  the run. Server cleanup handles abandonment. Resolve selections against
  rebuilt IDs. Check old task identifiers when combining lessons.
  Private staff practice also belongs to the authenticated browser's server
  session. Ending that session releases its ready runs in the background.
  If a database is still preparing, it is discarded before that start can
  return a handle. Demo and Basic clients keep the account-and-handle boundary.
  [Calendar recovery](../frontend/src/app/features/calendar/practice/calendar-practice-progress.ts)
  restarts the episode on a later facility day. An uninterrupted run keeps
  its dates across midnight.
- **Unsubmitted work.** [PracticeReturn](../frontend/src/app/core/practice/practice-return.ts)
  can park the originating editor while the creation flow suspends parent
  drafts. Parked views suspend operational refreshes until they return to the
  original session. Discarding an exercise must not discard that work. Reloading or
  closing the page loses these in-memory drafts even if a checkpoint survives.
