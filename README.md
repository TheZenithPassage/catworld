# CatWorld

![Backend CI](https://github.com/TheZenithPassage/catworld/actions/workflows/backend-ci.yml/badge.svg)
![Frontend CI](https://github.com/TheZenithPassage/catworld/actions/workflows/frontend-ci.yml/badge.svg)

CatWorld is an administration system for cat boarding. Its Angular interface and Spring Boot API manage owners, cats, reference vets, stays, pricing, payments and operational records. Staff sign in to the administration application. Tutors can open a private cat intake form when an administrator shares an invitation.

## Features

- Manage owners, cats, reference vets and cat profile photos. Search paginated overviews and open complete record details.
- Book and edit multi-cat stays for one owner and cancel reservations. The business clock advances stays from reserved to in progress to completed at their scheduled times.
- Start from the monthly calendar. Open a day for scheduled arrivals, departures, ongoing stays and actionable preparation, or open a stay directly. The calendar also links to upcoming arrivals that need preparation.
- Administrators can share one private intake link per tutor for selected cats and requested fields, with optional permission to register new cats. Tutors submit answers and vaccination evidence, and administrators review each cat separately.
- Quote a stay before selecting an owner or cats. The quote uses dated nightly reference rates and can include transfers, litter and an overall rounding adjustment. Convert it to a reservation with the agreed amount, or create a reservation directly with the price pending and an optional deposit.
- Register, correct and annul individual stay payments; view payment history, derived paid totals, remaining balance and payment condition. Administrators can make the focused corrections and removals permitted by the backend.
- Review durable sensitive economic activity with actor and stay context. The backend enforces role and status restrictions for economic changes and permanent deletion.
- Sign in with a database-backed account. The private administration restores a valid [server session](docs/ARCHITECTURE.md#authentication) on reload. `ADMIN` manages accounts and rates. `STAFF` has operational access within the backend's role rules.
- Store normalized cat photos in MySQL; serve them through an authenticated JPEG resource with a digest ETag.
- Try a first booking in guided practice, then return to the calendar. Each practice session uses a separate database with fictional records.
- Publish a visitor guide with an introduction, an album and common questions. Administrators can preview edits privately. The public website runs independently.

Use the [architecture map](docs/ARCHITECTURE.md#source-of-truth) to locate domain decisions, role boundaries and the code behind them.

## Stack

**Backend:** Java 25, Spring Boot, Spring Security, Spring Data JPA, MySQL, Flyway and libvips.

**Frontend:** Angular, TypeScript, Angular Material, SCSS and FullCalendar.

**Delivery:** Docker Compose, Nginx, GitHub Actions and immutable ARM64 GHCR images.

## Quick Start

Install Docker Desktop or Docker Engine with Docker Compose. Copy `.env.example` to an ignored `.env`, replace its local placeholder credentials, then run:

```bash
docker compose up --build
```

Open `http://localhost:4200`. On a fresh database, the configured bootstrap credentials create the first administrator. Choose a password of at least 15 characters. This is the local development stack; production uses the image-only procedure in [Operations](docs/OPERATIONS.md).

For a local feature preview, read `CATWORLD_SECURITY_USERNAME` and `CATWORLD_SECURITY_PASSWORD` from the main checkout's ignored `.env`. Keep the preview's ports, origins and test database separate. On a populated database, changing the bootstrap configuration leaves existing accounts untouched. Use Accounts to provision the configured local login if it is missing.

### Explore CatWorld locally

The basic stack starts the private administration. Add the parts you want to try on the same checkout. Use fictional records throughout.

| What to try | How to start |
| --- | --- |
| Book a visit with guidance | [Enable practice](docs/OPERATIONS.md#enable-administration-practice) on the running database. Start from the welcome screen or Help. |
| Open the guide as a visitor | Run `docker compose -f compose.public-site.yml up -d` and open [the guide](http://localhost:4173/). No account is needed. |
| Edit the guide and request a family update | Run the command below. Sign in as an administrator. Look in **More** for the [website editor](docs/OPERATIONS.md#public-boarding-website). Issue a [private invitation](docs/OPERATIONS.md#enable-private-cat-intake-links) from the owner's details and open it on this computer. |

```bash
docker compose -f compose.yml -f compose.public-site-admin.yml -f compose.cat-intake.yml up -d --build
```

Keep the same files on later updates to retain both optional features. For a populated, shared workspace on Windows, follow the separate [demo instructions](docs/OPERATIONS.md#public-demo-on-windows).

## Demo Flow

Use synthetic records in a local environment:

1. Sign in as `ADMIN`, add an owner and reference vet, then add a cat with an optional profile photo. Open the cat detail and photo.
2. Configure a nightly reference rate for the stay's dates. Configure the transfer or litter rate if you want to include those estimates.
3. Open **Quote a stay** from the calendar, enter dates and a cat count, and choose an amount. Convert the quote to a stay and select the owner and cats. To try the pending-price workflow, choose **Create stay** directly, leave the price pending, and optionally record a deposit.
4. Open **Pricing & Payments** from the stay details. If the price is pending, agree the first price as an administrator. Record a payment and inspect the resulting balance and payment condition.
5. Find the stay through the overview filters and open its day in the calendar. After a price override or another recorded sensitive change, open **Price and payment history** as an administrator. Look in **More** if space is limited.

## Validation

Backend:

```bash
./mvnw verify
```

The [MySQL check](.github/workflows/mysql-integration.yml) runs on backend
pull requests and can also be started manually. It exercises the real
schema and locks, historical upgrades, and practice isolation and recovery
alongside the usual Maven verification. It uses disposable databases and separate
ephemeral credentials on the hosted runner.

To repeat either group locally, set `CATWORLD_NATIVE_MYSQL_URL`,
`CATWORLD_NATIVE_MYSQL_USERNAME` and `CATWORLD_NATIVE_MYSQL_PASSWORD` and
run the corresponding Maven command from the workflow. Use a fresh,
disposable MySQL 8 database for each group. The financial fixtures delete
accounts and records. Both the family approval and overlapping booking tests read
`performance_schema.data_locks` and `performance_schema.data_lock_waits`
to verify that concurrent changes actually waited for each other.

For local upgrade regression, opt in through
`CATWORLD_MIGRATION_MYSQL_URL`, `CATWORLD_MIGRATION_MYSQL_USERNAME` and
`CATWORLD_MIGRATION_MYSQL_PASSWORD`. Use a MySQL 8 server URL without a database
and an account permitted to create, migrate and drop only databases matching
`cw453_migration_<UUID>`. Run it with
`./mvnw -Dtest=PendingPriceMigrationMySqlIntegrationTest test`.

For local practice integration, use a disposable MySQL 8 server. Set
`CATWORLD_PRACTICE_TEST_MYSQL_URL`, `CATWORLD_PRACTICE_TEST_MYSQL_USER` and
`CATWORLD_PRACTICE_TEST_MYSQL_PASSWORD` for a fresh ordinary database, and
`CATWORLD_PRACTICE_TEST_DB_USER` and `CATWORLD_PRACTICE_TEST_DB_PASSWORD` for a
separate account with access only to `catworld_practice_01` through
`catworld_practice_10`. The test reclaims those ten databases; never run it
against existing data. Run `./mvnw -Dtest=PracticeMySqlIntegrationTest test`.

Frontend:

```bash
cd frontend
npm ci
npm run build
npm run format:check
npm run test:ci
```

These are validation commands, not claims that a particular release or deployment passed them.

## Architecture and operations

CatWorld remains a layered Spring Boot monolith (`controller -> service -> repository -> database`). DTOs and mappers separate HTTP contracts from JPA entities. Flyway manages the schema. In production Nginx serves Angular assets and proxies API requests to Spring Boot on the internal Compose network. MySQL uses a persistent volume. Cloudflare Tunnel and Access protect the administration listener at `admin.catworld.com.ar`. An optional listener serves private intake links at `fichas.catworld.com.ar`.

- [Agent guidance and approved work contracts in Product Context](https://github.com/TheZenithPassage/product-context/blob/main/README.md#find-the-relevant-context)
- [Application architecture and domain model](docs/ARCHITECTURE.md)
- [PlantUML diagrams](docs/uml)
- [Production operations, release and recovery procedures](docs/OPERATIONS.md)
- [Public boarding website and local preview](docs/OPERATIONS.md#public-boarding-website)
- [Frontend development](frontend/README.md)
