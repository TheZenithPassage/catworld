# CatWorld Architecture

CatWorld is a full-stack administration system for cat-boarding operations.

Cat profile photos use one optional `cat_photos` row owned by a Cat through a
shared UUID primary/foreign key with database cascade deletion. The row stores
the complete normalized JPEG, its dimensions, byte size, SHA-256 digest and
optional square framing. Rows without framing use a centered crop. The admin
photo endpoint returns framing metadata with the image, and the editor can
save new framing for the existing image. Photo bytes are not a Cat association and are never serialized in ordinary Cat
JSON. Every normal Cat response includes required `hasPhoto` metadata, with
collections populated by one bounded presence query.

Cat creation and update are multipart-only (`cat`, optional `photo`, and PUT
`removePhoto=false`). The PUT `cat` part requires `expectedUpdatedAt` from the
current cat response. The service checks it under a write lock before updating
the profile or its photo and returns `409 CAT_EDIT_STALE` for an outdated
edit. A failed save leaves the draft available until the operator cancels or
explicitly reloads.
Native normalization finishes before a separate proxied service transaction
atomically mutates the profile, portrait and informational gallery. The authenticated
`GET /api/cats/{id}/photo` resource returns JPEG with a strong digest ETag and
`Cache-Control: private, no-cache`, supports weak `If-None-Match` comparison,
and returns the same 404 shape for absent cats and absent photos. The native
runtime is libvips 8.18.5 with HEIF/HEVC support, invoked through vips-ffm 1.9.8
under Java 25 native access. Embedded ICC profiles are transformed through
Little CMS to built-in sRGB before metadata is stripped; alpha is canonicalized
to 8-bit and premultiplied while resizing before being flattened onto white.
Native objects remain inside `Vips.run`.

Each cat has either an exact `birthDate` or an approximate integer
`birthYear`. V24 keeps existing dates at their stored precision, including
January 1, and enforces that one representation is present. Creation requires
one representation. On internal updates, supplying either representation
replaces the pair, and omitting both preserves it. Optional
`careInstructions` are shared with the tutor. The cat and tutor notes are
private administration fields. V24 leaves care instructions unset on existing
profiles.

Cat informational photos are separate attachments for vaccination records and
other reference images. The cat detail gallery lists attachment IDs and upload
timestamps from `GET /api/cats/{catId}/informational-photos`. The detail view
shows the protected profile thumbnail beside the cat's name and places the
private gallery between the profile fields and related stays. The create and edit
forms stage new images as repeated `informationalPhotos` parts. Edits include
only the explicitly removed IDs in the `cat` JSON part's
`removedInformationalPhotoIds`. Deletions match both cat and photo under the
same transaction. Other attachments, including evidence approved through
private intake, stay in the gallery. The same
authenticated collection accepts one multipart `photo` per POST. Individual
items support JPEG reads with `Cache-Control: no-store` and deletion. Both
operations match the cat and photo IDs. Uploads use the same formats, size
limits and JPEG normalization as profile photos. Deleting the cat removes the
attachments through the database foreign key. Vaccination checks use the
dates recorded in the cat's fields.

When the application loses its authenticated session, open entity detail
dialogs close and release thumbnail and enlarged photo object URLs. Dismissing an enlarged image inside
a cat detail returns to that record and restores focus to the originating
thumbnail when available. The editor opens a separate preview dialog so
enlarging an attachment preserves the draft.

Private cat intake uses separate invitation, review and photo staging tables.
An administrator issues one active invitation per tutor from the owner
details or a calendar preparation action. The invitation captures eligible
cats, the requests for each cat and whether the tutor may register new cats.
Suggested requests cover missing information and required vaccine updates. The
operator can also request a change to an existing value. A newly issued
invitation that requests a missing food brand also requests its variety.

Vaccination assessment uses the selected stay's scheduled departure for its
cats. Other cats use their next future stay's scheduled departure or today's
business date. The server limits existing-cat submissions to the permitted
fields and rechecks eligibility and ownership at read, submission and
approval. Care instructions are shared through the form. Staff notes and the
private informational gallery stay on the administration origin. Invitations
issued before V37 retain their original expiry, cats and family editing
permissions. The recipient response lists those optional fields separately
from the original outstanding requests. Families can correct previously
submitted portraits and evidence while their proposal remains open.

The token uses 32 random bytes and is stored as a SHA-256 digest. The link
carries it in the URL fragment and expires after seven days. Replacement or
revocation ends recipient access to the previous link and keeps received
proposals available for review. The recipient sends the token as a Bearer
credential to the form, submission and photo endpoints. Their allowed browser
origin comes from `CATWORLD_INTAKE_URL`. `GET /api/intake/photos/{id}` serves
staged JPEGs on pending proposals from that open invitation.
`POST /api/intake/photo-preview` validates and normalizes one multipart
`photo` upload for an open invitation and returns the JPEG without staging
evidence or changing the invitation. The recipient can enlarge thumbnails of
new and retained evidence in a dialog within the form. The admin endpoint
`GET /api/cat-intake/review/{id}/photos/{photoId}` scopes each photo to its
review. The photo responses use `Cache-Control: no-store`. Cat profiles and
the informational gallery remain behind staff authentication on the
protected administration origin.

Recipients can return to edit pending proposals and reuse staged evidence.
They can add photos across several file selections and remove individual new
or retained photos in the draft. The pending proposal changes on submission.
Restoring an existing cat's original values and removing all staged evidence
withdraws its proposal while leaving the invitation open. A requested update
can include any actual change within the cat's request. The form asks for
confirmation before a valid partial submission and lists the remaining prompts
for each cat. It compares
the effective draft with the original values and includes previous proposals
that are still in place. Reporting a rabies or triple feline dose requires
its date and an image. One image can cover both doses. For a new or changed
dose, the household form and submission endpoint accept dates from one calendar
year before the current business date through that date, inclusive. Corrections
can retain historical dates, and administrators can apply historical dates in
review. The form receives the date bounds from `GET /api/intake/request`.
A tutor's new registration requires name, birth date or year, sex, breed, coat,
color, personality, food brand and variety, a profile photo, both current
vaccine dates and at least one supporting image. An invalid registration fails
the whole submission. Deworming and additional care instructions are optional.
Internal profile creation and approval of pending registrations use the
existing name, birth and sex minimum. A submission can include up to 20 cats, with up to five
normalized JPEGs per cat, including retained evidence. New uploads are limited
to 8 MiB per image and 32 MiB across the submission. Intake fields are strings,
using `birthYear` instead of `birthDate` when only the year is known.

Administrators compare proposed fields with the current profile and review each
cat independently. Review lists unanswered prompts from the invitation
snapshot alongside the submitted fields. V17 invitations lack this snapshot.
Review treats both birth representations as one field. The summary and
adjustments show the recorded result for any retained field, including missing
values. Administrators can approve from adjustments or cancel and restore
the previous summary. Cancel asks for confirmation when values, decisions or
evidence have changed. Explicit catalog publication takes effect immediately
and remains in the catalog after cancellation.
Approval and dismissal check the proposal revision and verify the profile
timestamp under the same cat row lock used by the internal editor.
A requested portrait can be a proposal on its own. The staged portrait has
independent framing and a separate slot from the five supporting images. Approval applies selected
fields, promotes the selected portrait, and moves selected evidence to the
informational gallery. A review can include `catalogOptionIds` to select
approved replacements. The server checks each replacement's field and name
and scopes food varieties to the brand being saved or retained. Dismissal discards the
staged values and photos without changing the cat profile or registering a new
cat. Both decisions prevent further edits to that proposal through the
invitation. The link closes when the last outstanding cat is resolved.

The household form suggests approved breeds, food brands, brand-specific
food varieties and internal and external dewormers for requested fields. A
tutor must select a matching option by ID, including when the query matches
part of the name.
Unmatched text can be proposed for review. Coat length is limited to Corto,
Largo and Sin pelo for new entries. Color and markings are free text.
Historical profile text, catalog references and pending submissions retain
their stored values.

Cat creation, editing and intake approval use an explicitly selected ID or
link an exact active match after normalizing case and whitespace. Unchanged
historical text keeps its wording and stays local. Submitted selections retain
their ID through renames and hiding. A write that would save changed catalog
fields as local text returns `CAT_CATALOG_TEXT_CONFIRMATION_REQUIRED` with
the affected field values. Send those values as `confirmedCatalogText` to
confirm. Only ADMIN can publish through `POST /api/cat-profile-options`.
The editor can read options through `GET /api/cat-profile-options` and scoped varieties
through `GET /api/food-brands/varieties`. A selected variety references its
brand and uses the same ID as the household form. A brand change removes
an incompatible variety association.

The catalog manager lets ADMIN add, rename, hide, restore and permanently
delete supported options. It covers breeds, food brands, brand-specific
varieties, own-litter details, internal dewormers and flea treatments.
Hiding a brand also removes its varieties from suggestions. Existing profiles
resolve linked labels through their catalog IDs, including hidden options.
Permanent deletion requires the option to be unused by saved cats (including
deceased cats) and pending proposals. A pending variety also protects its
contextual brand. Deleting an unused brand removes its unused varieties in the
same transaction. Free text and closed reviews do not prevent deletion.
Previously retired proposal IDs can still be reviewed as local text or
explicitly replaced with an available option.

Litter stays optional in administration. `litterPreference` distinguishes
CatWorld and own litter. Only own litter has an optional `litterDetail`,
saved as a local description or linked by catalog ID. Historic nonblank text
represents own litter except for the recorded CatWorld choice. Blank values
remain unconfirmed. The legacy `litterBrand` view remains available to older
clients. Tutors can describe special litter needs in the care instructions.
Historical preferences remain visible in administration and earlier proposals.

This document describes the currently implemented architecture and domain behavior. It is not a permanent limit on future CatWorld product scope.

This document focuses on the backend architecture, domain model, persistence decisions and testing strategy.

## Scope

CatWorld currently covers:

- Owner management.
- Cat management.
- Reference vet management.
- Stay booking management.
- Effective-dated nightly reference rates with six configurable categories,
  including four duration tiers for one-cat stays.
- Permanent stay deletion for authorized correction of mistaken records.
- Database-backed HTTP Basic application authentication.
- ADMIN-only application account management with fixed `ADMIN` and `STAFF` roles.
- Safe ADMIN-only application account deletion with creator and enabled-admin protection.
- Lookup of current, future, completed and cancelled stays.
- Quotes, pending prices and deposits, with immutable agreement breakdowns
  and price corrections.
- Individual stay payments, derived balances and payment conditions, with
  immutable evidence for sensitive economic changes and removals.
- Optional normalized cat profile photos stored in MySQL.
- Paginated operational overviews, full entity details and a responsive monthly
  calendar in the authenticated Angular interface.

## Stack

- Java 25
- Spring Boot
- Spring Web
- Spring Data JPA
- Spring Security
- MySQL
- Flyway
- Docker Compose
- JUnit 5
- Mockito
- Angular
- Angular animations
- Angular Material
- Angular CDK
- TypeScript
- SCSS
- FullCalendar
- GitHub Actions
- PlantUML

## Architecture Style

CatWorld is intentionally developed as a layered monolith.

```txt
controller -> service -> repository -> database
```

Main package responsibilities:

- `controller`: HTTP endpoints, request validation entry point and response status handling.
- `service`: business rules, transactions and application use cases.
- `repository`: persistence access through Spring Data JPA.
- `model`: JPA entities and domain behavior.
- `dto`: input and output contracts exposed by the API.
- `mapper`: conversion between DTOs and entities.
- `exception`: custom exceptions and global HTTP exception handling.

The project keeps business rules out of controllers. Controllers delegate to services and focus on the HTTP contract.

The production delivery boundary is separate from this application layering:
GitHub Actions builds and checks backend and frontend ARM64 images from a
published release's exact source commit. `catworld-delivery.json` selects the
immutable GHCR digest pair. On EC2, Docker Compose runs those images without
building source, alongside MySQL with a persistent volume. The Nginx frontend
binds host loopback only and proxies `/api` to the internal Spring service;
Spring and MySQL publish no host ports. A dedicated Cloudflare Tunnel routes
`admin.catworld.com.ar` to that loopback frontend behind Cloudflare Access.
CatWorld's own HTTP Basic authentication and backend role checks remain a
separate application boundary. The apex `catworld.com.ar` is reserved for a
future public website. See [Operations](OPERATIONS.md) for the repeatable
release, deployment, backup and restore procedures.

## Domain Model

### Main Entities

#### Owner

Represents a cat owner and contact information.

An `Owner` can have:

- multiple cats
- multiple stays
- one application account recorded as its creator

An Owner may store optional operational `notes` through its normal create,
update and response contract.

#### Vet

Represents a reference veterinarian.

A `Vet` can be associated with multiple cats, but a cat can also exist without a vet.

Each Vet may store one optional professional `registrationNumber`. The normal
Vet request and response contract exposes the value, backend mapping trims
surrounding whitespace and converts blank input to null, and accepted values
have a 100-character maximum without uniqueness or registry-format rules.

Each `Vet` stores the application account that created it.

A Vet may also store optional operational `notes` through its normal contract.

#### Cat

Represents a cat registered in the boarding system.

A `Cat` belongs to one `Owner` and may optionally reference one `Vet`.

A Cat may store optional operational `notes` through its normal create, update
and response contract.

Each `Cat` stores the application account that created it.

Owner, Cat, Vet and Stay share one nullable notes contract: requests accept at
most 10,000 characters, backend mutation mapping trims surrounding whitespace,
blank input becomes `null`, and internal whitespace and line breaks are
preserved. Owner, Cat and Vet details render the complete value through their
normal response DTOs. Their overview search, lookup and relationship-summary
contracts remain notes-free; the existing Stay overview behavior is unchanged.

Cat and Owner records carry a reversible deceased marker. The flag defaults to
false for existing rows and is updated through the normal edit request.
Omitting it preserves the recorded value. Details, overviews and lookup
results expose the marker separately from the stored name. It does not filter
records or affect stay creation, so operators can enter historical stays.

#### Stay

Represents one boarding stay.

A `Stay` contains:

- `startAt`
- `endAt`
- `cancelledAt`
- historical movement evidence and a persisted closure marker for earlier records
- `notes`
- nullable retained nightly reference rate
- independent arrival and departure transfer requirements, a pricing-only waiver, and a nullable captured per-leg transfer rate
- nullable retained litter rate per kilogram
- nullable agreed whole-stay amount and an explicit pending-price flag
- `owner`
- participating cats through `StayCat`
- the application account that created it

Current status is derived at read time. See [Scheduled Stay Lifecycle](#scheduled-stay-lifecycle)
for status and retained movement evidence, and [Quotes and Agreements](#quotes-and-agreements)
for the economic snapshots.

#### StayCat

Represents the link between a `Stay` and a `Cat`. A historical link can also
record the booking's per-cat litter choice.

The project uses an explicit link entity instead of a plain `@ManyToMany`.

#### UserAccount

Represents an application login account.

A `UserAccount` contains:

- unique username
- encoded password hash
- fixed `ADMIN` or `STAFF` role
- enabled state
- auditing timestamps

`UserAccount` does not store its own creator. Operational creator attribution
is stored only on owner, cat, vet and stay records.

#### NightlyReferenceRate

Represents the optional whole-stay nightly amount for one effective start date
and one of six fixed `NightlyReferenceRateKey` values: `ONE_CAT`, `ONE_CAT_7_TO_14`,
`ONE_CAT_15_TO_29`, `ONE_CAT_30_PLUS`, `TWO_CATS` or `THREE_PLUS_CATS`. The
amount is a positive whole number with at most 19 digits, represented in Java
by `BigDecimal` and persisted as `DECIMAL(19,0)`.

#### NightlyReferenceRateChange

Represents one immutable, append-only transition of a nightly reference rate.
It records the effective start date, category, exact previous and new nullable
amounts, the `UserAccount` that made the change and the application-clock
timestamp.

#### StayPricingDecision

Represents an immutable pricing decision. A quoted agreement captures the
scheduled dates, night count, rate period or special nightly amount, component
amounts, accepted litter terms and any signed adjustment with its reason.
Earlier decisions retain their original fields, including per-cat litter
evidence. The decision records the actor and timestamp and identifies its stay
by a scalar UUID so the history survives operational stay deletion.

#### StayAgreedAmountCorrection

Represents one immutable administrative correction of a stay's agreed amount.
It records the nullable exact previous amount, exact new amount, required
reason, deciding `UserAccount` and application-clock timestamp. It stores the
stay UUID as indexed audit evidence without an operational foreign key, so the
history survives cancellation and permanent stay deletion. The event also
captures the retained litter rate and consumption choices.

#### StayPayment

Represents one operational payment registered against a stay. It retains the
exact positive whole-unit amount, payment date, optional note, registering
`UserAccount`, timestamps and an annulled flag. Amount correction is the only
supported edit and annulment is terminal. An `ADMIN` may permanently remove an
active or annulled payment through the focused removal operation, which first
persists durable evidence and then deletes the operational row atomically.

#### StayPaymentEdit and StayPaymentAnnulment

Represent focused immutable evidence for real payment amount changes and
annulments. Each records scalar stay/payment UUIDs, the responsible
`UserAccount`, application-clock timestamp and required reason; edit evidence
also records the exact previous and new amounts. Scalar operational identities
let this evidence survive deletion of the payment's stay.

#### SensitiveStayContext and StayPaymentRemoval

`SensitiveStayContext` is an immutable per-event snapshot of the affected
stay, owner and deterministically ordered cats. It stores scalar operational
UUIDs plus names and stay dates, with no foreign keys to operational stay,
owner, cat or payment rows. Eligible pricing overrides, every new agreed-amount
correction, payment edit, payment annulment and payment removal each own one
context. Legacy producer rows are not backfilled and remain ineligible.

`StayPaymentRemoval` is immutable append-only evidence containing the exact
payment amount, date, note, annulled state, original registrar/time, removing
administrator/time and mandatory reason. Its stay and payment identities are
scalar; restrictive account foreign keys preserve attribution.

## Stay Model

### Key Rule

A `Stay` represents **one boarding stay**.

It can include:

- one cat
- multiple cats from the same owner

All cats inside the same `Stay` share:

- scheduled arrival (`startAt`) and departure (`endAt`)
- `cancelledAt`
- `notes`

If one cat needs a different checkout time, a separate cancellation or a different lifecycle, it should be modeled as a separate `Stay`.

## Relationships

Main relationships:

- An `Owner` may have zero or more `Cat` records; each `Cat` belongs to one `Owner`.
- A `Vet` may be referenced by zero or more cats; each `Cat` may reference zero or one `Vet`.
- An `Owner` may have zero or more `Stay` records; each `Stay` belongs to one `Owner`.
- A `Stay` contains one or more `StayCat` links.
- A `Cat` may have zero or more `StayCat` links.
- Each `Owner`, `Cat`, `Vet` and `Stay` references the `UserAccount` that
  created it.
- Each `NightlyReferenceRateChange` references the `UserAccount` that made the
  transition.
- Each `StayPricingDecision` references the `UserAccount` that confirmed the
  price and identifies its stay by an indexed UUID without an operational
  foreign key.
- Each `StayAgreedAmountCorrection` references the `UserAccount` that made the
  correction and identifies its stay by an indexed UUID without an operational
  foreign key.
- Each `StayPayment` belongs to one `Stay` and references the `UserAccount` that
  registered it.
- Each `StayPaymentEdit` and `StayPaymentAnnulment` references its actor but
  identifies the affected stay and payment with indexed scalar UUIDs rather
  than operational foreign keys.
- Each eligible stay-scoped economic event references one immutable
  `SensitiveStayContext`; its cat children reference only that context.
- Each `StayPaymentRemoval` references its original registrar, removal actor
  and context, but has no operational stay/payment foreign key.

The persisted `Stay <-> Cat` relationship is materialized through `StayCat`.

## Modeling Decisions

### Stay Stores the Owner

`Stay` stores a direct reference to `Owner`.

Reasons:

- Preserve historical ownership more clearly.
- Avoid changing past stay history if a cat owner changes later.
- Simplify queries involving stays by owner.

Even though the owner could be derived from the cats, storing it directly makes the stay aggregate easier to query and safer historically.

### Stay-Cat Uses a Link Entity

The relationship between `Stay` and `Cat` is represented with `StayCat`.

Reasons:

- Make the relationship explicit in the domain model.
- Control the database structure directly.
- Prevent duplicate pairs with a composite primary key.
- Leave room for future relationship-specific fields if needed.

### Scheduled Stay Lifecycle

The backend uses `StaySchedule` and the configured business clock. Explicit
cancellation takes precedence. A stay is `RESERVED` before its scheduled
arrival, `CHECKED_IN` from that instant and `CHECKED_OUT` from its scheduled
departure. The API names represent reserved, in progress and completed.
A boundary in a repeated local hour is reached on its first occurrence, so
passing through that hour again cannot reopen a completed stay.

Previously recorded closures remain final, including early departure and
historical checkout without an actual timestamp. Historical arrivals,
departures, attribution and corrections remain available as recorded evidence.
`GET /api/stays/{id}/actual-movements` is a read of that history. Scheduled
transitions create no movement evidence. Calendar and preparation use the
scheduled movement times. Booking overlap validation also preserves any
occupancy boundaries released by recorded movements.

An open stay can be edited within the existing authorization, overlap and
vaccine rules. Cancellation is available while reserved. After completion a
further booking uses a consecutive stay and a separate agreement. Payment
authorization is separate from ordinary stay editing.

### Calendar and Upcoming Preparation

The administration opens on the monthly calendar. Its three views share a
day dialog opened from the day number, the day cell or the daily total.
A stay entry opens its details directly. The day dialog groups participating
cats by stay and shows scheduled arrivals, departures, ongoing stays, the
transfer requirement on each relevant leg and links for actionable preparation.
Cancelled stays are excluded from the day dialog. Contextual actions carry
the originating month, selected day, view and applied filters back to the
calendar. The calendar updates its own history entry before leaving so the
browser Back action restores the same context.

`GET /api/operations/preparation?daysAhead=N` returns one row per future
reserved stay needing preparation, ordered by scheduled arrival. The browser
remembers its horizon. The default runs through day seven, zero covers the
rest of today, and the last business day is included in full. An arrival
leaves this list at its scheduled time. `date=YYYY-MM-DD` instead returns
preparation scoped to the selected calendar day. The response includes
`X-Arrivals-Refresh-After-Ms` for the next relevant schedule or business-day
boundary. The existing `/api/operations/arrivals` and
`/api/operations/departures` reads retain their response shapes and use
scheduled status.

Preparation identifies missing vaccination dates, expiry on or before
arrival, and expiry after arrival through the scheduled departure date. It
also includes family submissions the viewer can review. Eligible administrators
can share an invitation or open the pending cat review from the affected
entry. Profile gaps such as breed or a missing portrait can be requested on
a household form. Pending submissions remain available in administration after
the scheduled arrival.

### Stay Nights Are Response-Derived

Stay responses expose `numberOfNights` as an authoritative backend calculation.
The value is the number of days between the local calendar dates of `startAt`
and `endAt`. Time-of-day does not affect the calculation after each timestamp
is converted to its local date, so a valid positive-duration stay on one
calendar date returns zero nights.

`numberOfNights` is not accepted in stay request contracts and is not persisted
on the `Stay` entity or in the database schema.

### Quotes and Agreements

Both authenticated roles can use `POST /api/stays/quote-preview` with scheduled
dates, a cat count and any selected extras. The authoritative calculation
runs without owner or cat records. Accommodation, transfers and litter each
contribute to the suggestion. The optional overall rounding preview offers
the neighboring multiples of 5,000 pesos and the signed adjustments. The
operator can accept the exact amount, choose a rounded total or enter another
amount.

A direct reservation starts with an explicitly pending price. The operator
can record a deposit or open the pricing controls to make an agreement during
creation. Pending creation leaves a null agreed amount and captures no new
rate. A converted quote carries its dates, count, extras and chosen amount
into the booking, including across owner and cat registration. If the
current suggestion changes, the operator can keep the chosen amount or adopt
the new suggestion.

At commitment, the backend validates booking and quote inputs, checks the
calculation version against current rates and persists the stay and accepted
pricing evidence in one transaction. Conflicts preserve the frontend draft
for refresh. Whole monetary amounts can have up to 19 digits and serialize
as decimal strings in frontend pricing and payment responses. For a manually
chosen first price that differs from the calculation, the operator can give a
pricing reason such as rounding, a special price or a discount, or write a
reason under Other.

Editing the schedule of an open stay keeps the agreed amount and captured
basis. The form can preview the updated suggestion independently. The
backend retains the existing permission checks for changes that affect the
scheduled night count or transfer contribution. Older request contracts for
pricing confirmation remain available to their callers.

### First Price and Administrative Corrections

An administrator uses `POST /api/stays/{id}/first-price-preview` and
`PATCH /api/stays/{id}/first-price` to calculate and commit a first price
after a pending reservation exists. The first price uses the shared quote
calculation and current applicable rates. An earlier captured reference on a
stay with no prior agreement remains historical evidence.

`PATCH /api/stays/{id}/agreed-amount` supports the focused administrative
correction of a recorded agreement, including returning it to pending.
Previously agreed stays retain their captured basis and history when returned
to pending. The pending-price preview uses the original quoted agreement and
its recorded contributions and adjustment where available. Later corrections
remain in the history. Stay reads expose `originalAgreedAmount` alongside the
captured price breakdown, even if a reference subtotal was unavailable.
`pricingNumberOfNights` represents the captured price basis and
`numberOfNights` represents the current schedule.
A real correction or reopening requires a written reason.
Numerically equal submissions are no-ops after authorization. Inherited
stays with no agreement and no pending marker retain their original state.

The backend locks the stay before committing an agreement, correction or
payment and enforces the active-payment floor. It appends the price decision
or correction evidence in the same transaction. The agreement history
survives cancellation and permanent stay deletion.

### Stay Payments Are Operational; Balances Are Derived

Stay reads return payment history ordered by creation time and derive
`totalPaid`, nullable `remainingAmount` and `paymentCondition` from the
active rows and current agreement.
`NO_PAYMENT`, `PARTIAL_PAYMENT` and `FULL_PAYMENT` are response values, never
persisted state. Annulled rows remain visible but contribute nothing to the
active total. For a cancelled stay with a known agreement, `remainingAmount`
is the operational balance `0`, while
`paymentCondition` continues to describe the real active-payment history.

Inherited stays with a null agreement return zero paid, null remaining,
`NO_PAYMENT` and empty history. Payment
mutations and focused agreement corrections are rejected because no recorded
economic agreement exists to mutate. Their pricing page shows a localized
absence message and omits economic actions. Explicitly pending stays accept payments
and return the active total with no calculable remaining amount. Their payment
condition is `PARTIAL_PAYMENT` when an active payment exists and `NO_PAYMENT`
otherwise. When an agreement is known, active payments may never exceed it,
including an agreement of zero.

Registration, amount-only edits, annulments, pricing reconfirmation and focused
agreement correction all serialize through the existing pessimistic `Stay`
lock. A real agreement change is rejected below the active-payment total;
numeric correction no-ops are still detected before reason and floor
validation. Operational payment mutation and its edit/annul evidence commit or
roll back in one transaction. Permanent removal is `ADMIN`-only in every stay
status, requires a non-blank reason, accepts active or annulled payments and
uses the same lock. Context/removal evidence is flushed before the operational
payment deletion, and the refreshed response derives economics from the rows
that remain.

## Stay Business Rules

Current rules:

- A `Stay` must include at least one cat.
- All cats in a `Stay` must belong to the same `Owner`.
- The `Stay` owner must match every cat owner.
- The same cat cannot be repeated inside the same `Stay`.
- `endAt` must be after `startAt`.
- A cat cannot have overlapping bookings in the applicable occupancy intervals.
- Cancelled stays are ignored during overlap validation.
- Payment amounts and the active aggregate use at most 19 whole digits.
  The active aggregate cannot exceed a known agreed amount.
- Payment edits require a real amount change and a non-blank reason;
  annulments require a non-blank reason and are terminal.
- Payment removal requires `ADMIN`, a non-blank reason and exact durable
  evidence; it is not a refund operation.
- Outstanding Payments includes non-cancelled stays with an explicitly
  pending price or a known positive remaining amount.
- Stored rabies and triple-feline vaccination dates must cover the complete
  stay. Each vaccine expires on its recorded date plus one calendar year.
  The conflict reports a missing date, expiry on or before arrival, or expiry
  after arrival through checkout, including the expiry date when available.
- Stay creation and updates that extend `endAt` beyond the currently persisted
  value aggregate every conflicting cat-vaccine pair into a structured `409
  Conflict`. Updates that keep or shorten the persisted end time skip the
  vaccine-conflict policy while all other stay rules remain active. `STAFF`
  remains blocked on a conflicting creation or extension even when an override
  is supplied. `ADMIN` receives the same conflict by default and may continue
  only with an explicit request-scoped override.
- Vaccine expiry, override intent and warning state are calculated for the
  request only and are not persisted. An administrator override bypasses only
  the vaccine policy; all other stay rules remain active.
- Completed and cancelled stays are closed to ordinary edits.
- Cancellation is available for reserved stays.
- Permanent stay deletion is separate from cancellation. Authorized deletion
  removes the stay and its `StayCat` links, preserves cat, owner, vet and
  application-account records and sensitive economic evidence, and is not
  blocked by operational stay status. Operational payments always block deletion;
  after all payments are removed, historical payment evidence still blocks
  `STAFF` while `ADMIN` may complete the safe deletion order.

## Nightly Reference Rates

Each effective start date has six independently configurable slots. One-cat
stays resolve by the full scheduled night count, with fallback through shorter
tiers to `ONE_CAT`. Two-cat and larger stays use their own duration-independent
slot.

| Category | Nights |
| --- | --- |
| `ONE_CAT` | 0–6 |
| `ONE_CAT_7_TO_14` | 7–14 |
| `ONE_CAT_15_TO_29` | 15–29 |
| `ONE_CAT_30_PLUS` | 30 or more |
| `TWO_CATS` | Any |
| `THREE_PLUS_CATS` | Any |

The quote applies one nightly amount to the whole stay, based on the period
covering the most scheduled nights. Ties require choosing a period or entering
a special nightly amount. The operator may choose another period that covers
part of the stay or enter a special nightly amount for this quote. Rates are
whole-stay nightly amounts, with null for an unconfigured slot.

Both roles can read the set through `GET /api/nightly-reference-rates/periods`.
Administrators create periods through `POST` to that collection and update or
clear slots through `PUT` or `DELETE` on `/periods/{effectiveFrom}/{key}`
under the same base path. The earlier unqualified rate routes address the
period active on the current business date. Real changes append the period,
category, previous and new amounts, actor and timestamp atomically. Changes
apply to later pricing calculations and leave captured agreements intact.

## Transfer Rate

`transfer_rates` has one canonical row (`id = 1`) with a nullable positive
whole per-leg amount. `GET /api/transfer-rate` is available to authenticated
`ADMIN` and `STAFF`; `PUT` configures and `DELETE` clears it for `ADMIN` only.
Changes lock that row and never create sensitive-economic activity or reprice
existing agreements. The quoted agreement captures the applicable rate and
accepted transfer contribution when the price is agreed.

## Persistence

The application uses MySQL in local development through Docker Compose.

Schema management is handled by Flyway migrations under:

```txt
src/main/resources/db/migration
```

Hibernate schema auto-update is not used for development schema evolution. The application validates the schema instead.

When V16 was applied before the pending-price release, V14 is a resolved migration
below the installed version. Startup recognizes that exact single ignored
migration and runs Flyway with out-of-order execution limited to target V14,
then resumes the original Flyway configuration. Applied checksums and history
remain validated. Additional ignored migrations or other validation failures
retain Flyway's normal rejection. Installations ending at V13 migrate normally,
and an already applied V14 is never rerun.

Important schema points:

- `owners` stores owner contact data.
- `vets` stores reference vet data, including nullable
  `registration_number VARCHAR(100)` without a uniqueness constraint.
- `cats` has `owner_id` and optional `vet_id`.
- `stays` has `owner_id` plus nullable `retained_nightly_rate` and
  `agreed_amount` `DECIMAL(19,0)` snapshots, independent transfer flags,
  waiver and nullable captured per-leg transfer basis. Existing rows are not
  backfilled.
- `stays` does not have `cat_id`.
- `stay_cat` stores the relationship between stays and cats.
- `stay_cat` prevents duplicate pairs through primary key `(stay_id, cat_id)`.
- V26.4 adds the cat's explicit litter preference and optional own-litter
  description and catalog ID. Existing litter descriptions remain readable.
- V27 adds the current singleton `litter_rates` row, a nullable retained
  litter rate on stays, per-cat choices on `stay_cat`, and litter evidence
  on pricing decisions and agreed-amount corrections. The upgrade initializes
  earlier bookings to the own-litter choice with no captured rate or charge.
- V28 leaves ambiguous V27 own-litter choices unconfirmed on stays awaiting a
  first agreement. It preserves shared choices, saved rates, agreements and payments.
- The schedule-based status is derived. Historical `movement_status` and
  recorded movement evidence preserve earlier closures and occupancy.
- V35 gives the six nightly reference-rate slots and rate-change evidence an
  effective start date. Existing rates become the baseline period.
- V36 adds captured quote evidence and retained economic basis. Existing
  agreements, litter evidence and payments keep their recorded values.
- V37 distinguishes explicitly scoped household invitations from legacy ones.
- `user_accounts` stores persistent application users for HTTP Basic authentication.
- `owners`, `cats`, `vets` and `stays` each store a non-null `created_by_id`
  foreign key to `user_accounts`.
- `nightly_reference_rates` stores six categories per effective start date
  with nullable positive whole-number `DECIMAL(19,0)` amounts.
- `nightly_reference_rate_changes` stores immutable previous/new snapshots,
  effective start date, category, actor and microsecond timestamp. Whole-number column scale and
  database checks reject invalid persisted categories, non-positive values and
  transitions with no state difference.
- Rate-change actor foreign keys are restrictive; account deletion is blocked
  while a rate-change audit row references the target.
- `stay_pricing_decisions` stores append-only pricing confirmations with the
  stay UUID, captured pricing components, transfer flags and waiver, accepted
  amount and adjustment, reason, actor and microsecond timestamp. Its actor foreign key is restrictive, while the stay
  UUID deliberately has no foreign key so audit evidence survives stay
  deletion.
- `transfer_rates` has exactly the canonical `id = 1` row. Its nullable amount
  is either unavailable or a positive whole `DECIMAL(19,0)` value. V12 checks
  also reject retained transfer basis without a required transfer leg on stays
  and pricing-decision evidence.
- `stay_agreed_amount_corrections` stores append-only focused administrative
  corrections with indexed scalar stay UUID, nullable exact previous amount,
  required exact new amount, required reason, actor and microsecond timestamp.
  Checks require a real whole-unit transition. The restrictive actor foreign
  key preserves attribution, while the deliberate absence of a stay foreign
  key preserves evidence after operational deletion. V6 creates no backfill
  rows.
- `stay_payments` stores operational positive `DECIMAL(19,0)` amounts,
  immutable payment date/note/registrar attribution, timestamps and terminal
  annulment state. Its restrictive stay foreign key prevents deleting a stay
  that has payment history.
- `stay_payment_edits` and `stay_payment_annulments` store immutable focused
  evidence with indexed scalar stay/payment UUIDs and restrictive actor foreign
  keys. They deliberately omit operational stay/payment foreign keys so
  evidence survives operational deletion. V7 creates no legacy payment or
  audit rows and persists no derived totals, balances or conditions.
- V8 adds `sensitive_stay_contexts` and `sensitive_stay_context_cats` as
  immutable operationally independent snapshots, nullable context links on the
  four existing stay-scoped producers, and exact payment snapshots on edit and
  annulment evidence. It performs no legacy backfill.
- `stay_payment_removals` stores immutable exact removal evidence. Only context
  and account attribution use restrictive foreign keys; scalar stay, owner,
  cat and payment identities deliberately remain free of operational foreign
  keys so safe deletion cannot erase accountability.

## Authentication

HTTP Basic credentials are authenticated through Spring Security against `user_accounts`.

Successful login returns the canonical stored username and its fixed `ADMIN` or `STAFF` role. Angular keeps that identity and role in its in-memory authentication state alongside the HTTP Basic credentials.

The login route remains in the public application shell until Router navigation
completes away from `/login`, even after the in-memory session becomes
available. During that post-authentication interval, the login page exposes the
shared localized Material loading state and prevents another authentication
request. Failed, cancelled or otherwise incomplete destination navigation clears
the in-memory session through the normal logout behavior and restores a usable
login form with generic localized failure feedback.

The `/api/users` endpoints list, create and update application users and are restricted to `ADMIN`. Angular exposes the corresponding Accounts area at `/accounts` only to an authenticated `ADMIN` and protects direct route access with the same role distinction. `STAFF` retains access to all existing operational routes. A `403 Forbidden` from `/api/users` clears the potentially stale frontend session, while forbidden responses from unrelated APIs do not trigger that behavior. When an account DELETE receives that response, the redirect carries a fixed internal reason so the login page can explain the failed removal in the active language without exposing raw backend text.

Nightly reference-rate reads allow authenticated `ADMIN` and `STAFF` roles,
while configure, replace and clear operations require `ADMIN`. Spring Security
method-aware matchers enforce this HTTP boundary before the generic
authenticated API rule, and the application authorization policy repeats the
authoritative persisted-account decision at the service boundary.

Both authenticated roles may create a stay with an explicit agreement or
pending price.
Only `ADMIN` may set a first price after creation or correct an agreement.
The backend also requires `ADMIN` for schedule edits that change the
authoritative night count or transfer contribution. These contextual decisions
are enforced after the stay is locked.

The focused agreed-amount correction route remains under the generic
authenticated HTTP rule because its authoritative `ADMIN` decision uses the
persisted current account at the service boundary after taking the same stay
lock. `STAFF` can reach the route but cannot change the agreement or append
correction evidence.

Both authenticated roles may read payment history and derived stay economics.
Payment registration, edit and annul routes also remain under the generic
authenticated HTTP rule; the service makes the authoritative decision from
the persisted current account after taking the stay lock. `ADMIN` may mutate
payments in any stay status, while `STAFF` may do so only for `RESERVED` and
`CHECKED_IN` stays.

`DELETE /api/stays/{stayId}/payments/{paymentId}` requires `ADMIN` at the HTTP
boundary and repeats the decision against the persisted current account after
locking the stay. `GET /api/sensitive-economic-activity` is likewise
`ADMIN`-only and returns a discriminated six-event union ordered by occurrence
time descending, event-type order and event UUID. Optional actor, inclusive
`occurredFrom`, exclusive `occurredTo`, event type, owner, cat and stay filters
compose conjunctively; invalid time ranges return `400 Bad Request`.

`DELETE /api/users/{id}` allows an authenticated `ADMIN` to delete another
application account. The service rejects authenticated self-deletion with
`403 Forbidden`, returns `404 Not Found` for a missing target, and blocks
deletion with `409 Conflict` while any creator record, nightly-rate change,
pricing decision, correction, operational payment, payment edit/annulment or
payment removal references the target as actor or original registrar. Deleting
an `ADMIN` is allowed only when a different enabled `ADMIN` remains; disabled
administrators do not satisfy that invariant.

Account deletion resolves the target and authenticated account, checks creator
references, then locks the enabled-admin set for every eligible target. The
service validates the deletion against that locked current state rather than
the target role read before locking, then deletes and explicitly flushes in one
transaction. Existing creator foreign keys remain final protection against
concurrent reference creation, and an integrity or optimistic-locking race maps
to `409 Conflict`. The operation never cascades, detaches, reassigns or deletes
operational records to make account deletion succeed.

Account deletion, every non-self role change to `STAFF`, and every non-self
enabled change to `false` share one enabled-admin critical section. Each path
resolves its target before acquiring the enabled-admin write lock, validates
that the locked current set contains an enabled administrator with a different
target UUID, and mutates only after that validation succeeds. Whether the lock
is acquired never depends on the target's pre-lock role or enabled snapshot.
Role and enabled mutations then use column-scoped updates and reload the target:
a role write cannot publish a stale enabled value, an enabled write cannot
publish a stale role, and a validated reducer is persisted even when the
pre-lock target snapshot already contains its requested value. Each focused
statement also advances `updatedAt`. This target-first lock ordering and focused
persistence protocol serialize deletion, demotion and disabling without
changing their existing HTTP contracts.

Before an administrator role change to `STAFF` or enabled change to `false`
enters that critical section, the service compares the target with the
persisted authenticated account and rejects removal of the current
administrator's own access with `409 Conflict`. This self-mutation rule applies
even when another enabled administrator exists. Account management mirrors the
rule by fixing the current administrator's role and omitting its disable action;
the backend remains authoritative for stale UI state and direct requests.

On a fresh database, the configured `catworld.security.username` and `catworld.security.password` create the first `ADMIN` account. The password is encoded before it is stored. When any user already exists, startup does not create, update, re-enable or overwrite accounts.

When authenticated users create owner, cat, vet or stay records, the backend
resolves the stored `UserAccount` for the current Spring Security username and
persists it as the record creator. Creator attribution is server-controlled and
is not part of operational client request payloads or response display.

Owner, cat, vet and stay deletion use a shared backend authorization policy.
`ADMIN` accounts may delete operational records regardless of creator or record
age. `STAFF` accounts may delete only records they created, and only while the
record's `createdAt` timestamp remains strictly less than 15 minutes old
according to server time. At exactly 15 minutes, and after that boundary, staff
deletion is forbidden. The policy uses the backend time source and maps
authorization denial to `403 Forbidden`; Angular does not calculate or enforce
this rule. Entity lookup, relationship and state checks stay in the responsible
services outside the shared authorization policy.

Owner, cat, vet and stay responses expose a backend-calculated `canDelete`
rendering hint for the current authenticated user. The hint combines the shared
deletion policy with entity-specific integrity rules: an owner must have no cat
or direct stay references, a cat must have no `StayCat` history, and a vet must
have no cat references. A stay must have no operational payments; historical
payment-removal evidence also leaves the hint false for `STAFF`, while an
otherwise authorized `ADMIN` may complete the safe deletion order. Authorization failure
short-circuits relationship probing, and these hints remain advisory; every
DELETE request recomputes the current server-side rules.

Permanent deletion follows lookup, authorization, relationship checks where
applicable, delete and explicit flush in that order. Missing records return
`404 Not Found`, authorization denial returns `403 Forbidden` before protected
relationships are queried, and a known reference or delete/flush race returns
`409 Conflict`. Any cat or direct stay reference blocks owner deletion; any
historical, cancelled, active or future `StayCat` reference blocks cat
deletion; and any cat reference blocks vet deletion. Authorized stay deletion
removes the stay and its links while preserving owners, cats, vets and
application accounts. Existing foreign keys remain the final integrity
protection, and no dependent record is cascaded, detached or reassigned merely
to make owner, cat or vet deletion succeed.

## Frontend UI Foundation

Compose passes `BUSINESS_TIME_ZONE` to Spring and nginx. It accepts an IANA
zone such as `Europe/Madrid` and defaults to `America/Argentina/Buenos_Aires`.
Spring uses the configured clock for schedule transitions, business dates and
cancellation timestamps. Operational permissions use the authoritative status.
JDBC binds and reads scheduled stay wall times
as `LocalDateTime` without a time zone. Native audit
projections preserve those same local fields, and their stay date filters use
the same day boundaries as operational reads. Audit instants are stored, read
and filtered as UTC.
Nginx writes the zone into the frontend runtime configuration,
which `BusinessTimeService` uses for the current business day, instant display
and sensitive activity filters. Stay `LocalDateTime` values keep their stored
wall-clock fields. Payment `LocalDate` values remain dates without a timezone.
App-rendered times use 24-hour `HH:mm` while native editors follow the browser.
The generated runtime config also contains a build ID derived from the SHA-256
digest of the deployed Angular `index.html`. Angular retains that identity in
memory and re-fetches the uncached runtime config when a page is shown or a
backgrounded tab becomes visible. A confirmed build-ID mismatch requests one
page reload; missing config, missing build identity, and failed checks leave the
running application unchanged. Nginx serves both `index.html` and
`runtime-config.json` with `Cache-Control: no-store` while fingerprinted Angular
assets retain their normal caching behavior.

The authenticated Angular administration interface uses Angular Material and
Angular CDK as its default UI foundation for interactive components,
application-wide theming and shared UI behavior.

Angular Material was selected and approved as the frontend foundation in
GitHub issue #176. Issue #177 establishes the foundation and migration
boundaries without migrating complete pages, forms, tables, shell controls or
feature workflows.

### Material Theming

`frontend/src/styles.scss` owns the application-wide Material theme.

The theme:

- Uses Angular Material public Sass APIs from `@angular/material`.
- Defines plum navigation and headings, warm ivory surfaces, orange primary
  actions and light blue selection accents. Locally served Fraunces headings
  and Inter labels and data also appear in the private family site.
- Provides the Material system tokens that future Material components inherit.
- Supports light and dark palettes through the root `data-theme` attribute,
  including Material/CDK overlays, native `color-scheme` and FullCalendar surfaces.

The public and authenticated shells expose the same accessible dark-mode toggle
in English and Spanish. `ThemeService` keeps an explicit `catworld.theme` value
(`light` or `dark`) in browser local storage, independent of accounts and login.
Without a valid explicit choice it follows the OS preference, including live
changes, and falls back to light if detection is unavailable. Inferred values
are never persisted. Storage failures leave switching and the current page's
in-memory explicit choice usable.

The synchronous initializer in `frontend/src/index.html` applies the same
resolution policy before the app renders; the service tests cover agreement
between that initializer and Angular. Keep both policies and the initial document
backgrounds aligned when changing theme behavior. Global `--color-*` tokens own
application surfaces and semantic states; component styles consume those tokens.
Calendar events have a separate operational palette. The full Cat World logo
has a light backing. The compact navigation and favicon use the small mark.

Material customization must use supported theming APIs and public component
APIs. CatWorld must not rely on private Angular Material selectors, internal
DOM structure or implementation details for customization.

### Styling Responsibilities

Global styles are limited to:

- Material theme setup.
- Document and application-level defaults.
- CatWorld design tokens and CSS custom properties.
- Truly shared utilities.
- Integration boundaries for external libraries.

Use the [page composition rules](https://github.com/TheZenithPassage/product-context/blob/main/products/catworld/skills/catworld-frontend/SKILL.md#page-composition)
when choosing the working width. In `app/shared/_page-layout.scss`, `.cw-page`
centers a list in the space left by navigation. Its `--form`, `--work` and
`--wide` variants support profiles, multi-part forms and comparisons. The
same stylesheet aligns headings, actions and searches. Create and edit screens
for cats, owners and vets share the grid and field spacing in `_profile-form.scss`.
Component SCSS owns the remaining local layout.

Payments and Accounts use `cwRecordList` around a `.cw-record-table`. Container
queries use the thresholds in `_record-layout.scss` to switch the table and
its cells to labelled records together. When the table fits, the page scrolls
and column headings stick to the viewport. Only an oversized comparison
scrolls inside its own region, with the headings pinned there.

Shared utilities should stay small, semantic and broadly useful across
approved migrated surfaces. They should not become a parallel component system.
Global styles must not recreate native button, input, select, textarea, table
or checkbox component systems for authenticated administration surfaces that
use Angular Material.

FullCalendar remains a custom integration where Material does not provide the
relevant calendar interaction or structure. FullCalendar-specific styling stays
explicitly separate from Material component customization. The compact month
tracks a marker at the weekday header's sticky offset. The marker shares the
month height with the header so changes to controls above the grid do not
trigger an early handoff.

### Material Completion and Native Boundaries

Authenticated administration controls use Angular Material when Material
provides the matching interaction role. CatWorld no longer keeps a global
native-control styling system alongside the Material foundation.
Material form fields use dynamic subscript sizing by default. The parent
layout owns spacing between fields. Hints and validation messages take up
their rendered height only while present.

In the administration, section help and other outlined actions use
`mat-stroked-button`. Project an icon with `matButtonIcon` so Material
keeps it aligned with the label. Use `cw-inline-link` on inline links and
text buttons that open related records. Icon buttons that clear a value
or close a detail share `cw-dismiss` and an accessible name for the action.
Its decorative cross and the `HelpSymbol` used by section help, contextual
markers and the task guide are independent of text font metrics.

For a bordered choice with one action, apply the `cwChoice` directive to
the Material checkbox and `cw-choice-label` to its projected text wrapper.
The label covers the entire option and activates the native input. The
shared style replaces Material's extra touch target and the directive
keeps taps in the gaps from activating a nearby choice. Handle `change`
once. Keep independent actions outside that label.
`StayStatusFilters` owns the shared controls on the calendar and stays
list. Each page retains its own search state and applies visibility changes.

Retained native markup is limited to explicit boundaries:

- Native `<select>` elements may remain inside `mat-form-field` with
  `matNativeControl` for short option lists where Angular Material explicitly
  supports the native select control and the existing form behavior does not
  require the custom `mat-select` overlay.
- Plain router links handle inline navigation, such as the preparation count,
  and the home logo. These retain text flow and image proportions without
  the padding or interaction styling of a button.
- A photo thumbnail doubles as its preview button. The framing slider uses
  a native range input for continuous adjustment. Help markers and the
  sidebar toggle attach to the edges of their targets and keep their own
  shape and placement.
- FullCalendar owns its internal buttons, tables and event markup. CatWorld
  styles that vendor boundary only through the calendar component integration
  styles, not through global native-control selectors.
- Browser-provided dialogs such as cancellation confirmation prompts remain
  browser controls unless a feature explicitly approves replacing the
  interaction.

Any future retained native control in an authenticated administration surface
must record its reason and must not depend on global legacy native-control
styling.

### Material Shell and Shared States

The authenticated shell uses Material buttons and menus with inline SVG icons.
Desktop navigation uses a collapsible sidebar. The browser remembers an explicit
choice in `catworld.navigation.collapsed`. The available height between the brand
and utilities determines how many destinations fit. More appears for overflow.
Up to 767 CSS pixels wide, the bottom bar fits as many of the first four
translated destinations as their labels allow. More keeps all remaining
authorized destinations in order, followed by language, theme and sign-out.
Both layouts derive navigation from the same role-aware list.

Day and record details, long dialog editors and media viewers use the available
phone viewport. Short confirmations stay compact. On desktop the day dialog
opens at the right edge of the month. The dark theme gives floating dialogs
a warm edge and dims the preceding layer. Full-screen surfaces omit the edge.

### Contextual help and stay guidance

In the administration, `SectionHelp` offers a tour, contextual markers or a
guided action when the feature supplies one. Register the actual control with
`cwHelp` and a topic from `shared/guidance/guidance.translations.ts`. Specify
the tour order at the section. FullCalendar uses the same registry from its
mount and unmount hooks. Register an item's containing element when a later
step explains the group. For example, the outline expands from a visible
stay to its own calendar cell. The shared layer follows rendered controls,
skips missing examples and respects reduced motion.

When practice is enabled, Help offers the full tutorial, the current
section and saved activities. Finishing a section offers a return to work
or continuation through the remaining sections available to that role.
Contextual questions are visible by default. The operator can hide them
per account and browser. Attach a question to the control it explains,
or put a named question about the whole page in the Help menu. Both open
the same explanation. A focused practice launched there ends after its
own task. Live booking assistance and the older automatic introductions
remain available only in environments without practice.

For help during real work, mount one nonmodal `TaskGuide` beside the form or
above the bottom navigation. It follows the rendered targets, reserves space
for the controls and leaves the form editable. A `cwHelp` target can also
identify the current task step. Set `cwTask` when the task groups controls
differently or a control needs only a task outline.

`StayTip` supplies the booking explanation and related owner and cat steps.
`StayGuide` tracks the step and the saved stay to point out. The booking form
uses `STAY_SECTIONS` for both guide order and submission. Next checks the
current section. Either Create action checks the whole form and returns an
active guide to the first unresolved section. `CreationFlowService` owns the
draft across forms. Leaving guidance changes none of those values.
The private family form keeps its optional explanations beside the task.

### Administration practice data and recovery

`PracticeAccess` resolves the invitation after login and before activating a
business route. At `/practice`, a native modal introduces CatWorld and offers
guided practice or ordinary work. The demo describes the shared workspace
in place of real records. Both use the same welcome and language catalogs.

The inert backdrop reuses `CalendarPage` with the current business month
and no practice visit IDs. It reads no operational records, leaves calendar
preferences alone and has no tutorial event bindings. Displaying the welcome
creates neither a progress record nor a practice database. Entering the
workspace proceeds to the requested route with its usual preferences.
Only accepting practice starts the opening sequence and allocates a temporary
database on the [configured MySQL server](OPERATIONS.md#enable-administration-practice).
The scenario calendar can appear while Flyway runs. Saving waits for allocation.

The HTTP interceptor cancels outstanding reads on a context switch and marks
exercise requests with both `practice=true` and an opaque run header. Spring
authenticates the ordinary account. `PracticeRequestFilter` checks the handle,
account and operation before binding the request to a temporary datasource.
Existing services run with the authenticated role and a local practice actor.
Uploads, external invitations and other unrelated operations are outside the
allowlist. Failure or expiry stops the request. A run can be replaced after a
reload using the tab's temporary handle. Confirming exit or finishing releases
it. Inactivity and startup cleanup cover abandoned runs.

`features/calendar/practice` owns the opening sequence and its fictional inputs.
`calendarPracticeScenario` derives all dates from one facility day.
`recordsForPractice` selects prerequisites for the pending task. The isolated
records endpoint materializes them together using the normal services. The
operator creates the owner, cat and bookings through their usual endpoints.
The return exercise checks the selected owner ID and the presence of the
original cat ID in that household. The search text only narrows the results.
A different family stays selected until the operator clears the selection.
The operator must still choose the cat explicitly on the first attempt.
The practice asks for just the conflicting dates. An operator who anticipates
the correction gets a hint about the exercise. Only a genuine overlap response
reveals the requested month. The first stay and the rejected draft survive
the transition to correcting both dates.

`CalendarExploration` continues on the same calendar after the second booking.
It follows the rendered day groups in order and reads the totals from the
calendar. A name inside the selected day opens the usual stay detail. Closing
it returns to the pending day or to its summary, depending on where it opened.
The same dialog, view switches, search and status filters serve ordinary use.

During practice, the opening frame and `PracticeStage` share a target that
tracks the visible part of the calendar above fixed navigation. The opening
combines orientation and the meaning of a stay. Older checkpoints for the
second introduction resume at that combined step. The optional
orientation step uses the current-day cell in the displayed booking month.
`practiceMotion` centralizes the pace of tutorial effects. The calendar groups
mounted day labels by stay ID and frames each new stay before playing its
effects. The operator advances from the populated month at their own pace.
When filtering, the practice preview briefly retains the outgoing labels
while the normal search result determines which ones stay in place. The next
instruction waits for the effects to finish. Reduced motion preserves the
same framing and skips the effects.

`PracticeJourney` continues across normal administration routes. The lazy
`practice-catalog` composes exercises from their feature areas, filters by
role and chooses the full path, section or short practice. Each exercise
owns a stable identifier, prerequisites, entry route and ordered instructions.
Keep prerequisites sufficient for direct entry as well as natural arrival.
`PracticeScenarioController` prepares synthetic records in the current run.
Related activities reuse existing results, including payments and per-cat
review decisions. A simulated household reply supplies sample evidence
without sending a link or accepting a public submission. The operator works
with normal forms, dialogs and services under the signed-in role.

`PracticeStage` anchors Driver.js to controls supplied by the rendered page.
Use semantic targets and the result of the action, such as a selected record
or a successful mutation for the expected entity. The route guard limits
movement to destinations used in the activity. When changing a control, check
the affected exercise, its permission and return path, including any nested
selector or dialog.

`PracticeHistory` stores educational progress per account and browser origin.
A confirmed exit pauses that scope for manual resumption. An interruption
leaves it active for a recovery offer after authentication. Checkpoints
identify the scope, reference date, episode and pending task. Authentication,
drafts and business IDs stay outside them. A fresh database is reconstructed
for that task. A later facility day restarts the episode with new dates.
An uninterrupted run retains its dates across midnight.

During a manual practice, `PracticeReturn` parks the originating editor in
memory. `CreationFlowService` suspends any parent drafts separately. Returning
within that session restores the editor and its original navigation context.
A reload can recover educational progress, but cannot restore in-memory drafts.

On recovery, `explorationStart` derives the month, view and filters for the
task from the rebuilt scenario. Reopen any required details above the same
summary. Resolve a saved selection through the practice cat lookup using the
new run's ID. Check both direct recovery and arrival from the preceding task
when changing a checkpoint.

### Date and time entry

Administration forms, filters and practice use `TemporalPicker` as one
Material form-field control and Angular value accessor. Day, month, year,
hour and minute are editable in local order as appropriate for each field.
Tab and Shift+Tab move one part at a time. Finishing a part keeps focus
there until a navigation key, a separator or the next digit. Left and right
move between parts, and up and down adjust the focused part. Pasting
accepts local values with or without separators and ISO form values.

The visible parts keep the draft. A hidden native input carries the local
ISO value, browser constraints and existing form and practice bindings.
An incomplete or impossible value has no ISO representation but still
fails validation. An intentionally empty optional field remains valid.
The owning form retains business-time conversion and submission rules.
Month-based reports commit on leaving the group, Enter or confirmation.

The trigger opens a lazy Material dialog with its own draft. The calendar
uses the facility's current day. Departure fields can mark arrival for
reference. Hours and five-minute options use a keyboard-navigable grid.
Any minute can also be entered with the on-screen or physical keypad.
Only confirmation publishes a valid result. Escape and cancellation
preserve the previous draft, including a partially typed value.

During practice, the field and the dialog linked through `aria-controls`
belong to one task. The exercise supplies an optional target and hint
level. The first visit opens the requested month and marks choices without
applying them. The next booking supplies the instruction alone. After the
overlap response, the calendar points towards the requested month while
the operator changes dates and keeps the times. The independent family
site retains native controls and the birth-year option.

### Booking and quote validation

The quote, booking and pending first agreement use `StayQuotePricing` to
validate the current calculation. `FirstPriceEditor` also checks the final
amount and any required reason through `FirstPriceFields`. A missing input
or a pending calculation stops that attempt. A later result never submits
the form on its own. The backend still validates the write.

Keep errors beside their controls. `FormFeedback` resolves a target within
the component after Angular renders the message, then focuses the control
and reveals its Material field. Use `data-feedback-group` when the explanation
belongs to several controls.

### Shared controls

The root application configuration provides Angular animations for Material
overlays and interactive shell components.

Reusable loading, empty and error states live under
`frontend/src/app/shared/ui-state/`. Pages continue to own data fetching,
filtering, retries and domain decisions; the shared state component owns only
Material-themed presentation, accessible status or alert semantics and optional
retry-action rendering.

Reusable permanent-deletion presentation lives under
`frontend/src/app/shared/permanent-deletion/`. The shared Material confirmation
dialog accepts plain-text record context and returns a positive result only for
the explicit delete-permanently action; cancel and dismissal remain
non-confirming. Shared deletion error handling maps backend `403`, `404` and
`409` responses to localized permission, missing-resource and integrity-conflict
messages, with a generic fallback for other failures. It does not calculate
deletion authorization, correction windows or relationship eligibility.

The existing stay, cat, owner, vet and application-account API services expose
their implemented permanent `DELETE` endpoints. Entity features remain
responsible for action placement, backend-provided eligibility hints, request
and loading state, success refresh or removal, and any entity-specific conflict
context. Stay cancellation remains a separate operation and keeps its distinct
“Cancel stay” terminology.

### Route-free Entity Details

Owner, cat, vet and stay references open in one host-owned Material dialog. The
dialog owns read-only/edit transitions and a stack of detail or relationship-list
entries, so Back restores the actual parent and fixed-five page without changing
the browser URL, query parameters or storage. Owner-to-cat, owner-to-stay,
cat-to-stay, vet-to-cat and stay-to-cat navigation all reuse that history,
late-response guard, page clamping, focus restoration and paginator behavior.

Cat, owner and vet details offer Edit in the dialog header and footer. All
four editors offer Cancel in both locations and submit the same form from
either Save button.
Both owner profile sharing buttons use the same administrator permission check.
The existing-cat editor compares the full draft, including staged photo
changes, with its starting state. A dirty draft prompts before closing,
cancelling or navigating away, and a document exit uses the browser prompt.
Restoring the starting values clears the indicator. A failed save or photo
preview preserves the draft. Session loss closes the editor immediately.

The backend exposes typed lightweight detail responses and typed relationship
preview/page envelopes. A preview loads at most four ordered candidates and
includes items only when the total is one through three; larger relationships
are loaded on demand in server-fixed pages of five. Cats use `name ASC, id ASC`
and stays use `startAt DESC, id ASC`. Stay detail derives status and night count
at read time and intentionally excludes economics, payments and deletion hints.
Its owner and participating cats remain read-only relationship targets. The
detail response includes the owner's deceased flag and the cats' relationship
entries include both the cat and current owner flags for display beside names.

Calendar and overview stay activation open the route-free dialog and refresh
or replace the edited stay in their existing collections after a successful
dialog update. Overview rows are pointer and keyboard activatable and contain
no separate Actions column. A transfer-required Stay shows one decorative car
indicator in both ordinary and contextual overview rows, while the row's
accessible name retains its detail label and adds the localized transfer meaning.
Stay detail obtains the full operational Stay only
to check whether an agreement or pending price exists before exposing Pricing & Payments;
the lightweight detail response remains economics-free.

The reusable stay editor owns dates, notes, transfer options, an optional
updated pricing preview and vaccine conflict handling. The stay detail loads
the operational stay for editing and refreshes the lightweight detail after
a successful save. Stay edits happen inside the detail dialog.
Reserved stays expose cancellation in the route-free
detail through a distinct Material confirmation dialog. A successful
cancellation reloads the lightweight backend-authoritative detail, while a
failed request remains recoverable in the open confirmation dialog; permanent
deletion remains a separate interaction.

### Material Forms

The login, account management, owner create/edit, vet create/edit, cat
create/edit and stay create/edit forms use Angular Material form fields,
inputs, supported native selects, checkboxes and buttons for their interactive
controls where Material provides the matching control role. Each routed form
page keeps its own signal-based field state, request payload shaping, submit
method, navigation and responsive form layout in component SCSS.

Related-record creation continuity uses one focused root-provided Angular
creation-flow service. A same-tab in-memory flow is identified by the opaque
`creationFlowId` query parameter and owns independent typed Cat and Stay draft
frames plus the next expected route hop. Intentional create-and-return hops
propagate that identity; a matching consumer restores its frame once. Cat photo
drafts retain the accepted `File`, never an object URL, and restoration passes
the file through the photo input's normal acceptance path to create a fresh
preview. The service clears the flow on unrelated imperative navigation,
browser history traversal, authentication loss and root completion or cancel.
It uses no browser storage, history state, backend persistence or API contract.

Required-field validation for these migrated forms is presented through
Material field errors while preserving existing validation rules and submit
timing where the control has field-level validation. Page-level loading,
backend errors and cross-field or selection errors use the shared
`UiStateComponent` where that presentation fits the existing behavior.

Stay create and edit forms recognize the backend's structured vaccine-validity
conflict response and present every affected cat and vaccine in a localized
Material warning dialog. `STAFF` may review and dismiss the warning but receives
no override action. `ADMIN` may cancel or explicitly continue, which retries the
same request once with request-scoped vaccine-override intent. Closing or
cancelling preserves the entered form values, fresh submissions do not retain
override intent, and the backend remains authoritative for the role policy.

The calendar links to `/stays/quote` and `/stays/new`. Pricing controls open
when requested in direct creation. Quote conversion carries the chosen amount
and quote inputs through the same-tab creation flow. Angular keeps exact
monetary values as decimal strings and refreshes stale calculations while
retaining the draft. An expired rate selection returns the same
`STALE_PRICING_CONFIRMATION` conflict as an outdated quote. Refreshing the
reference leaves the quoted amount intact until the operator changes it.
New bookings and pending first agreements share one
editable final amount and reason. The server supplies the reference subtotal
and itemized contributions. A change to an extra updates the final amount
by the change in its contribution. The same-tab creation flow retains draft
inputs separately from the last successful preview while registering an owner
or cat. Schedule edits preserve existing agreements. The
dedicated Pricing & Payments page owns first-price confirmation after
creation, corrections and focused payment actions.

Creation from the Stays overview carries its filtered URL and page through
related registrations. Both cancellation and save return to that URL. On save,
transient router navigation information opens the created stay in its detail
dialog without changing the search results or reopening it on reload.

### Reusable Entity Lookup and Selection

Owner, cat and vet lookup is a focused read contract for scalable interactive
selection. `GET /api/owners/search`, `GET /api/cats/search` and
`GET /api/vets/search` accept a trimmed non-empty `q` and a zero-based `page`
whose default is zero. They return `{ items, page, pageSize, totalElements }`
with a server-fixed page size of five; the envelope deliberately exposes
neither `totalPages` nor `hasNext`. Search uses MySQL's case- and
accent-insensitive comparison behavior for partial matches. Owner search
matches the owner's full name or a current cat's name. Cat and vet searches
match the cat's or vet's own name. Cat results show the current owner as
context. Stable ordering uses the display name followed by identifier. Angular
uses `totalElements` to decide whether another fixed-five page remains and
accepts transient empty pages without clamp/reload recovery.

Owner lookup items contain `id`, `fullName`, `deceased` and every current cat
with its `id`, `name` and `deceased` flag. Owner results display each marked
cat's marker beside its name. Focused `GET /api/owners/{id}/lookup` returns that
same complete shape so known Stay owner identifiers can be resolved without a
broad list. Cat lookup items contain `id`, `name`, `ownerId`, `ownerName`,
`deceased` and `ownerDeceased`. Vet lookup items contain `id` and `name`.
Current owner/cat relationships are discovery and display context only:
selection never mutates a relationship, and the owning consumer remains
responsible for mutations, historical filters and business resets. The
focused reads use existing owner, cat and vet storage and relationships.
Leading-wildcard normalized name matching does not rely on a name index.
They add no persistence model or cache.

Angular provides one API- and domain-agnostic Material autocomplete remote
single-selector under `shared/entity-lookup`, plus focused Owner, Cat and Vet
adapters. The generic selector receives search/resolution and presentation
behavior rather than calling domain APIs. It debounces only text edits, accepts
every non-empty trimmed query, and performs later-page loading, Retry and
known-ID resolution immediately.
Text editing immediately invalidates a committed identifier and removes old
results; typing an exact label never selects it. Only activating a result emits
a positive full lookup value. A distinct lightweight trusted selection carries
only its stable identifier and selected label; it never fabricates a complete
domain lookup result. Separate state exposes the authoritative selected
identifier, any full positively activated value, immediate null invalidation
and raw-content presence so consumers can enforce required/optional submission
rules and selection-time mutual exclusion without discarding an opposite
committed filter merely because the user types.

Every request path uses cancellation plus request identity, including initial
known-ID resolution, so superseded work cannot restore old text, selection,
errors, results or pages. Consumers may install a trusted lightweight Owner or
Vet value converted from existing CRUD reads without searching its label;
asynchronous initialization is guarded from later interaction. Stay flows use
the complete focused Owner resolution when current cat identifiers and names
are required. A public complete reset clears text, value, request identity,
accumulated results, counts, status and paging progress.

Lookup entity results are standard `mat-option` values in Material's normal
autocomplete overlay, so result changes do not enter document flow. Material
owns combobox/listbox semantics, active-option keyboard navigation, explicit
activation, Escape dismissal and overlay positioning. After explicit selection,
the shared selector drops input focus and returns the horizontal view to the
start of the selected label. Public active-option and panel-scroll APIs request the next backend page; each successful
later page appends to the existing options, which remain selectable while more
results load. A new query discards the prior accumulated session and starts at
page zero. Lookup has no paginator, custom overlay, inline fallback, page-clamp
recovery or concurrent-mutation reconciliation.

Loading, no-result and failure states are distinct, localized and field-local.
One passive suffix status slot shows a spinner while loading, a green approval
check for an explicit valid selection, or a red exclamation mark after a
successful zero-result search or a failed required/unresolved submission.
Angular Material owns the corresponding field error state and renders the
localized reason through `mat-error` in its normally reserved subscript area,
without custom external error rows or dynamic layout expansion. Editing clears
prior submit validation before the new lookup lifecycle, and clear restores
the neutral state. Infrastructure failure remains separate: Retry remains
immediate, preserves the typed query and stays outside the listbox. Passive
loaded/total progress remains outside option semantics. A committed selection
uses the approval check in the same suffix slot and
uses a green outline plus lighter green control background rather than adding a
separate selected-status row. The adapter-selected presentation stays inside
the input; Owner selections include every available current Cat name in one
parenthesized list after the Owner name and clip visually to the available
single-line width. Stored
failures reset when language changes while derived labels always use the active
language. Owner results retain every ordered current Cat as secondary context;
Cat results retain current Owner context; Vet results remain name-only. Option
context wraps vertically at full width without horizontal overflow. Cat
create/edit, Stay create, and Stay search filters are the confirmed consumers;
those features own form timing, domain mutations and cross-field reset policy
rather than recreating lookup/search or label behavior. Stays overview and
Calendar retain each selector's clear action and intentionally expose no
additional composition-level Clear Filters button.

Entity lookup changes no database schema, UML diagram, authentication policy,
deployment topology or operational procedure.
`EntityLookupMySqlIntegrationTest` proves MySQL 8 case- and accent-insensitive
matching plus literal `!`, `%` and `_` LIKE behavior. Focused controller,
service and H2 persistence tests establish deterministic ordering, distinct
Owner count and results, complete Owner-current-Cat projection and hydration,
fixed-page and envelope semantics, and validation; full Maven verification
provides backend regression evidence. Focused Angular tests own request
encoding and envelope shapes plus selector concurrency, initialization,
validity, accumulated paging, public Material overlay/option interaction,
keyboard/pointer reachability and localized presentation; full frontend tests,
production build and responsive browser smoke provide integration regression
evidence.

Calendar app-owned filters, display options, stays overview status filters and
shared stay search filters are Material-based. FullCalendar vendor-owned
controls remain a separate integration boundary. Material inputs, supported
native selects, checkboxes and buttons do not depend on legacy global
native-control selectors.

### Operational Overview Pagination

Owner, Cat, Vet and Stay operational overviews use focused server-side reads
that return `{ items, page, pageSize, totalElements }`, with zero-based pages
and a server-fixed size of ten. The envelope deliberately exposes neither
`totalPages` nor `hasNext`; non-negative pages beyond the current population
return an empty `items` list and the complete matching total. Their existing
collection, detail, fixed-five lookup and relationship contracts remain
unchanged. Calendar uses the existing Stay collection with a bounded logical
active-view date interval.

Owner, Cat and Vet default pages are ordered by creation time descending with
an identifier tie-breaker. Their optional trimmed substring search is applied
by the database using its case- and accent-insensitive comparison behavior and
orders matching display names followed by identifiers. Owner pages are chosen
before one bounded current-Cat hydration query. Cat photo presence is resolved
for only the selected page without loading photo bytes. Stay overview status,
Owner, Cat and inclusive date filters are likewise
applied before counting and paging. Status uses stored movement state and
cancellation, and results use start time followed by identifier order.

Sensitive Economic Activity uses the same fixed-ten envelope. Its existing
authorization, filter validation, six discriminated variants, monetary strings,
durable snapshots and global event ordering remain intact. The database counts
and pages complete event identities before the selected events' snapshot Cats
are hydrated, so a multi-Cat event cannot be split or duplicated across pages.

Angular exposes the matching generic `OverviewPage<T>` model under shared
pagination and provides the localized `MatPaginatorIntl` once at application
configuration level. Fixed-size lists use `PaginatorLayout` with the page's
`MatPaginator`. When the available width cannot fit the range and controls
side by side, the layout places the range above buttons that call the same
paginator's public navigation methods. Page state and events remain with
Material. Relationship lists retain their fixed size of five.

For stays with an agreement or pending price, authenticated `/stays/:id/pricing` is the only
post-creation routed economic surface and exposes
backend-authoritative economics and operational active and annulled payment
history, including exact string amounts, payment dates, notes and registration
attribution. Annulled operational entries also expose the user and instant
recorded by the existing immutable annulment, so both `ADMIN` and `STAFF` can
understand ordinary payment history without access to sensitive economic
activity. The page shows only owner, cats, operational status and dates as Stay
context, never Stay notes, and replaces its displayed full Stay from successful
payment output. Direct access remains valid for historical stays with neither
an agreement nor a pending price, but shows an explicit empty economic state and no summary, history or
economic actions. Pricing Back returns to a captured internal Angular URL,
including its query string, and otherwise falls back to `/stays`; it does not
reconstruct a detail dialog or use browser storage. Historical stays expose no
Pricing & Payments entry in detail. Ordinary editing remains available for
reserved and checked-in stays, including otherwise-allowed non-pricing changes.
`ADMIN` receives payment mutation affordances in every
status for stays with an agreement or pending price; `STAFF` receives register, edit and annul
affordances only for reserved and checked-in stays and never receives permanent
removal.
These affordances are advisory and the backend remains the authorization and
monetary-invariant boundary. Successful payment mutations replace the displayed
stay from the complete backend response, and Angular neither derives payment
totals nor converts monetary strings through JavaScript numbers. Administrator
payment removal extends the shared permanent-deletion dialog with a mandatory
reason while preserving its explicit-confirmation and dismissal semantics.

The authenticated shell also exposes one independent sensitive-economic-activity
route to `ADMIN` only. The route uses the existing administrator guard while the
backend remains authoritative for direct API authorization. Its feature-local
HTTP boundary validates the six approved discriminated event variants at
runtime, preserves monetary JSON strings and nullable amounts without numeric
conversion, and rejects malformed or unknown variants instead of inferring an
event. The page preserves backend ordering and durable owner, cat, stay and
payment context without requiring live operational routes.

Sensitive Activity replaces raw identifier entry with Actor, Owner and Cat remote
selectors. Actor lookup uses ADMIN-only `/api/users/search` and
`/api/users/{id}/lookup`, including disabled persisted accounts. Owner and Cat
are mutually exclusive. Unresolved text blocks Apply through the selector's
field-local submission validation; candidate search validates Owner/Cat only. Known
URL identifiers resolve to human-readable selection labels.

The always-visible filter form orders Owner/Cat, Event moment, Event Type/Actor,
then one advanced Affected Stay Context disclosure, a full-width localized
summary, and Apply/Clear. Only the advanced disclosure collapses; dates, Exact
Stay or expanded candidates open it, while manual collapse preserves criteria
and exposes an active/pending indicator. Owner/Cat alone do not open it.
Affected Stay Context reuses `StayDateFiltersComponent` for optional
dates, mode and submit-time native/Material validity. `stayFrom`/`stayTo` plus
`stayDateMatchMode` filter current operational Stays through the event's `stayId`.
The three shared inclusive calendar-day modes (`OVERLAPS`, `STAY_WITHIN_RANGE`,
`RANGE_WITHIN_STAY`) remain independent of the event occurrence interval.
Backend date requests require a valid explicit mode; legacy date URLs initialize
to `OVERLAPS` and subsequent requests carry it. Missing operational Stays do not match active
Stay-date predicates; immutable event context display remains historical.

Event Type uses a compact Material select with optional supporting text for
pricing overrides and agreed-amount corrections. Global nightly-rate changes
are disabled with a visible explanation whenever Owner, Cat, dates or Exact Stay
is effective. A valid global selection hides Stay controls; an incompatible URL
keeps recovery controls visible and blocks queries/Apply. The service rejects
the same combination with HTTP 400 before repository access. Actor and event
occurrence remain compatible; mode alone is not a Stay predicate.

The Sensitive Activity summary consumes typed semantic state and human lookup
labels, with English and Spanish owning complete sentence grammar. It narrates
event set, Actor, inclusive/exclusive occurrence bounds, and broad/exact Stay
predicates in query order. Shared date-description variant selection preserves
all three date modes and boundary variants. Preparing/unavailable labels never
expose IDs; transient incomplete edits retain the last valid narrative. Draft
equality controls Showing versus When applied without replacing the separate
unapplied-results state.

An explicit Find specific stay action consumes draft Owner/Cat/Stay dates and
opens compact inline fixed-five candidates. Authenticated `/api/stays/search`
accepts optional `ownerId`, `catId`, `dateFrom`, `dateTo`, `dateMatchMode` and
`page`, reusing `StayDateFilter` and `StayDatePredicates`; it requires a
criterion, rejects simultaneous Owner/Cat and reversed ranges, and includes all
current lifecycle statuses. `/api/stays/{id}/lookup` resolves the same lightweight
Stay dates, Owner and participating Cats without economics. Candidate paging
orders Stay start time then ID and hydrates Cats only after paging. Selecting a
candidate collapses results to an Exact Stay summary. Change reopens valid
results without searching; Remove clears only Exact Stay. Editing Stay criteria
cancels pending requests and clears stale candidates/selection; unrelated edits
and Apply-as-reload never search candidates. Applied criteria and candidate
state are separate, and Clear removes both. Changes to dates or mode invalidate
the exact selection. Apply and Find are explicit shared-date validation points.

Actor, period, event-type, owner, cat and stay filters share one page-owned state
with supported query parameters. Unapplied draft changes hide retained cards and
the paginator behind a neutral localized pending state; restoring the applied
draft reveals retained results without a request. Apply on an unchanged validated
draft reloads the applied page without candidate search; no Refresh control is
shown. Clear removes every criterion, and Angular sends the composed filter
set to the backend rather than filtering or deduplicating sensitive events
locally. Loading, empty, authorization, malformed-contract and request-failure
states use localized accessible presentation. This global audit surface remains
separate from stay details and operational active and annulled payment history.

### Stay Date Filters and Explicit Application

Stay collection and overview reads accept optional calendar dates `dateFrom`,
`dateTo` and `dateMatchMode`. Temporal requests require an explicit valid mode;
missing/unsupported modes and reversed ranges return 400. OVERLAPS matches any
shared local day, STAY_WITHIN_RANGE contains Stay start/end within supplied
boundaries, and RANGE_WITHIN_STAY requires the Stay to cover the supplied period
or one-sided date. Query predicates include arrival/departure boundary days
regardless of stored time and apply before overview count/paging or collection
response hydration. Unfiltered reads remain compatible; no schema changes occur.

The reusable `shared/stay-date-filters` component owns only optional From/To,
the compact Material mode selector, native input validity, submit-time
Material errors and localized draft explanations including the year, shown as
subtitles inside each option. The closed selector keeps the date inputs' height. Its model
also supplies the existing inclusive date matcher. Owner/Cat and the projected
Filter action remain in the Stay search composition. At widths of 800px and above,
From, To, the mode selector, outlined Clear and compact Filter share one row.
Below 800px, Clear and Filter share equal widths in that order; at 520px and
below Filter then Clear stack at full width. Clear resets the entity/date draft
and date errors without changing applied filters or immediate status.

Both native date inputs use the frontend-only bounds 2000-01-01 through
2200-12-31. Native value and validity distinguish empty, partial editing, valid
and invalid states; keyboard completion, blur/change and rendered model writes
resynchronize that state even when the normalized value remains empty. Backend
LocalDate semantics remain unchanged. Same-day intervals use dedicated localized
single-day explanations for all three modes.

Empty dates disable the mode selector; usable one-sided or ordered two-sided
dates enable it. Native-invalid/out-of-range input and reversed ranges disable it and hide
help without resetting the mode. Clearing both dates resets OVERLAPS. Filter
stays enabled and validates via the component before applying any draft; native
bad input uses the existing directive, and reversed-range errors belong to To.
Errors appear after submission and disappear when corrected.

Status visibility applies immediately and persists independently of invalid or
pending non-status drafts. Stays resets page zero, synchronizes its applied route
and reloads using the applied non-status query. Calendar filters the already
bounded population without another collection request. Owner/Cat lookup remains
live and mutually exclusive, but selections and date criteria
stay draft until Filter. Pagination and contextual selection
use applied criteria. Legacy routes without a mode initialize OVERLAPS.

Calendar waits for FullCalendar's logical currentStart/currentEnd interval and
converts its exclusive end into the last inclusive local date. Every initial,
retry and navigation collection request supplies both interval dates with
OVERLAPS. Applied user criteria filter only that bounded population; changing
views preserves them. Cancellation and request identity prevent previous view
responses from replacing current data. FullCalendar remains mounted during
loading and empty states so view navigation stays available. Display mode is
an immediate independent preference, and event/daily-summary transformation
uses the applied filtered population. Adjacent-month cells are hidden so dates
outside the loaded logical interval cannot present incomplete operational results.
The month heading and view controls precede the grid. The collapsed filter
summary reflects applied criteria. Toggling the panel preserves pending edits.
Daily labels use a per-stay stripe and tinted background. The first and last
days of the sequence communicate the boundaries. Entry/exit markers and daily
counts share the arrival and departure theme roles. Entry/exit mode uses
start/end alignment and counts use arrows. A same-day stay has both markers.
Transfers use a car silhouette above the name on phones and beside it on
desktop. The daily summary and stay detail name the scheduled transfer leg.
Localized accessible event names include boundary and transfer meaning.
Individual Stay labels use fluid typography and compact horizontal spacing to
prioritize real cat-name characters; when the supported minimum size is reached,
overflow is clipped without reserving space for an ellipsis.

### Component Conventions

Standalone Material imports belong in the standalone component that directly
uses them, or in a narrowly scoped shared component that owns a real CatWorld
pattern. CatWorld should not introduce a broad global Material module that
re-exports many unused Material modules.

Icons should support recognition without replacing clear operational text.
Primary actions should keep text labels where practical. Decorative icons must
be hidden from assistive technology, and icon-only controls must have an
accessible name and a clear visible or tooltip-supported affordance.

Typography and density are configured through the Material theme. Local
typography or density overrides should be limited to documented product
exceptions on specific components.

## Internal Operations Tasks

The navigation includes `/operations/tasks` for ADMIN and STAFF. The default
tab groups all open tasks. Separate tabs show one group, including resolved
tasks. Operators create tasks in a dialog with a short description, an
optional due date and one optional link. A shared search field finds owners,
cats and stays by owner or cat name. Each task link opens the standard detail
dialog for its entity.

The page refreshes the existing list API when opened, when the browser tab
becomes visible and after task changes. While visible, it schedules the next
refresh one minute after the previous request completes. A failed refresh
keeps the last available list and offers a retry.

`GET` and `POST /api/operations/tasks` use a dedicated task contract. The
server classifies open tasks as overdue, today, upcoming or undated using one
date from the configured business clock. Resolved tasks have their own group.
The contract exposes nullable stay, owner and cat IDs and task attribution.
`GET /api/operations/tasks/link-options` returns five matches per group and
lets the caller page a single group. The database ranks stays by scheduled
status and business date before paging. Open stays come before past stays.

`PUT /api/operations/tasks/{id}/resolution` takes the desired resolution and
the revision last read by the operator. The service locks the task and appends
one transition for a real change. Repeating the immediately preceding change
returns the current revision and attribution. A stale request that would undo
a later change returns `409 Conflict`. Each transition stores its actor and
timestamp and the list shows the latest one. Actor IDs and usernames are
snapshotted for durable attribution.

Flyway V33 creates the task and transition tables with nullable foreign keys
for stays, owners and cats. Task creation accepts at most one entity link.
Deleting a linked entity clears its foreign key and preserves the task and
its transition history.

## Auditing

Main entities include:

- `createdAt`
- `updatedAt`

Entity-managed writes update these fields through JPA Auditing. The focused
bulk updates for `UserAccount.role` and `UserAccount.enabled` bypass entity
listeners, so each statement advances `updatedAt` alongside only its requested
domain column.

Operational entities also include required creator attribution:

- `Owner.createdBy`
- `Cat.createdBy`
- `Vet.createdBy`
- `Stay.createdBy`

Creator attribution is assigned by services during creation and enforced by
database foreign keys. It is separate from JPA timestamp auditing.

Nightly reference-rate history uses a separate focused audit model. Each real
transition preserves nullable previous/new exact amounts, effective start
date, category, actor and change time in `nightly_reference_rate_changes`. These rows have no update
path, are not a generic event log, and retain their actor through a restrictive
foreign key and account-deletion pre-check.

Stay pricing history preserves the immutable accommodation, transfer and
litter basis with each pricing decision. A quote snapshot also captures the
original component amounts and signed adjustment. Audit reads use the stored
evidence after rates or scheduled dates change. Decision rows outlive deletion
of the operational stay.

Agreed-amount correction history is a third focused append-only audit model.
Each real administrative correction preserves the nullable exact previous
amount, exact new amount, required reason, actor and decision time. Correction
rows expose no update or delete path and deliberately outlive cancellation and
deletion of their operational stay.

Payment correction, annulment and removal history uses focused append-only
audit models. A real amount edit preserves exact previous/new amounts; an
annulment preserves the terminal action; a removal preserves the complete
payment snapshot and both attribution points. They expose no update/delete path
and outlive their operational stay/payment identities. A focused read repository
combines these producers with rate changes, eligible pricing deviations and
real agreement corrections through one database-side `UNION ALL`; actor, time,
type, owner, cat and stay predicates and the deterministic global ordering are
applied by the database. The application service retains only authorization,
range validation and typed response mapping. This read path introduces neither
a generic event table nor a database view.

## Error Handling

The API uses custom exceptions for common error cases:

- resource not found
- bad request
- conflict

A global exception handler translates application exceptions into HTTP responses.

Typical mappings:

- `ResourceNotFoundException` -> `404 Not Found`
- `BadRequestException` -> `400 Bad Request`
- `ConflictException` -> `409 Conflict`
- validation errors -> `400 Bad Request`

## Testing Strategy

Testing focuses on backend business rules and HTTP contracts, complemented by behavior-level frontend tests for critical authentication and calendar flows.

### Service Tests

Service tests cover business rules directly.

Current focus:

- stay creation rules
- owner consistency
- overlap validation
- cancellation flow
- update flow rules
- household intake eligibility and preparation through the business date or
  scheduled checkout, including vaccine expiration on that day
- nightly reference-rate authorization, current-state transitions and audit
  construction
- stay pricing selection, explicit confirmation, role policy, reconfirmation
  and atomic audit construction
- focused agreed-amount correction authorization, numeric no-op behavior,
  atomic immutable evidence and same-stay serialization
- payment authorization, exact registration/edit/annul/removal rules, derived
  economics, agreement floors and atomic evidence construction
- sensitive economic eligibility, typed identity, global ordering, filters,
  persisted administrator authorization and payment-aware deletion hints

Repositories and mappers are mocked where appropriate.

### Controller Tests

Controller tests cover the HTTP contract.

Expected focus:

- request methods and paths
- response status codes
- request validation
- path variables
- service delegation
- exception mapping through the global exception handler
- nested stay pricing validation and authenticated-role reachability
- focused agreed-amount correction validation, delegation and representative
  authenticated reachability
- payment history/removal serialization, validation, delegation, exception mapping and
  authenticated-role reachability
- representative sensitive-activity typed JSON, filter binding and
  administrator-only reachability

Controller tests should use Spring MVC slice testing instead of booting the full application context unless there is a concrete reason.

Repository validation covers the V8 schema, the database-side sensitive
economic union and filter/ordering contract, exact active aggregation and
operational/audit rollback boundaries. A conditional isolated MySQL integration
suite additionally validates the full Flyway chain and Hibernate schema, all
six sensitive economic variants and eligibility boundaries, native zero-scale
round trips, durable deletion survival, InnoDB rollback and
payment/removal/stay-deletion contention through the shared stay lock.

### CI

GitHub Actions runs backend and frontend validation automatically.

Workflow files:

```txt
.github/workflows/backend-ci.yml
.github/workflows/frontend-ci.yml
```

Both workflows:

- run on pull requests targeting any branch
- run on pushes to `main`
- support manual `workflow_dispatch`

The backend workflow:

- sets up Java 25
- uses Maven dependency caching
- runs `./mvnw verify`

The frontend workflow:

- runs from `frontend/`
- sets up Node.js 22
- uses npm dependency caching
- runs `npm ci`
- runs `npm run build`
- runs `npm run format:check`
- runs `npm run test:ci`

## Diagrams

PlantUML diagrams live in:

```txt
docs/uml/
```

Current diagrams:

- `01-domain-classes.puml`
- `02-db-schema.puml`
- `03-components.puml`
- `04-sequence-create-stay.puml`

## Transfer pricing

Transfer assistance is independent of accommodation. Arrival and departure
flags determine the required legs. The calculated contribution is the per-leg
rate multiplied by the number of required legs, or zero when waived. An
unavailable rate is flagged in the quote. The agreement captures the transfer
basis and amount alongside the other components.

## Litter pricing

Litter is an optional whole-stay extra. The operator can enter an amount,
waive the charge or request an estimate. `GET /api/litter-rate` exposes the
nullable price per kilogram to both roles. Administrators can configure or
clear it with `PUT` or `DELETE`.

The estimate starts at half a kilogram per cat per scheduled night, with a
minimum of one day. The operator can adjust the quantity or enter a manual
amount if a rate is unavailable. The overall rounding preview may include an
outstanding estimate, but committing the price requires a litter decision.
The accepted estimate retains quantity, rate and amount. Omission, waiver
and an accepted charge are distinct. Historical per-cat choices and charges
remain available in their original records. The family form handles special
litter needs through care instructions.

## Public Repository Notes

No real credentials are required to run this project locally.

The committed environment examples use dummy local values. The real `.env` file is ignored by Git.

Database credentials for real environments must be provided through environment variables or external secret management, not committed to the repository.

## Source of Truth

The source of truth for architecture and modeling is:

- `README.md`
- `docs/ARCHITECTURE.md`
- `docs/uml/*`


## Payments

The administrator-only Payments page starts on the current business month.
Both `GET /api/payments/received` and `GET /api/payments/outstanding` accept
`scope=month|all`, defaulting to `month`. Monthly scope requires `month=YYYY-MM`.
All scope ignores the month. Optional `ownerId` or `catId` restricts results to
the stay's owner or a cat belonging to the stay. Supplying both returns 400.
Selecting one cat retains the entire stay's amounts and cat context.

`GET /api/payments/received?month=YYYY-MM&page=0` lists active payments by their
recorded payment date, regardless of when the stay starts or the payment was
entered. Cancelled stays can still have active receipts. Annulled and removed
payments are excluded. The response includes an exact total for the selected
scope and entity as a decimal string, separate from the paginated rows.

The Payments URL records the selected month, tab, scope, owner or cat,
pending-price filter and zero-based page for returning from stay pricing through
its Back button or browser history. If the
requested page has disappeared, the URL records the last available page.

The Outstanding view uses `GET /api/payments/outstanding?month=YYYY-MM&page=0`
by default and `scope=all` without a month to show outstanding stays across
months. Both scopes include non-cancelled stays with a positive balance or an
explicitly pending price, ordered by scheduled arrival. Each row includes the
backend-calculated stay `status` alongside the existing `started` flag. The
month groups stays by scheduled arrival. All active payments reduce
the stay balance regardless of their payment dates. The totals distinguish the
sum of known balances from the count of stays with a pending price.
The optional `pricePendingOnly=true` parameter filters the rows before counting,
paging and page clamping. `knownTotal` and `pendingPriceCount` still summarize
the complete month or all-month scope for the selected owner or cat. The
interface hides the known balance total while showing only pending prices.
