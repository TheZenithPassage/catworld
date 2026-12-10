# CatWorld

![Backend CI](https://github.com/TheZenithPassage/catworld/actions/workflows/backend-ci.yml/badge.svg)
![Frontend CI](https://github.com/TheZenithPassage/catworld/actions/workflows/frontend-ci.yml/badge.svg)

CatWorld is an administration system for cat boarding. Its Angular interface and Spring Boot API manage owners, cats, reference vets, stays, pricing, payments and operational records. Staff sign in to the administration application. Tutors can open a private cat intake form when an administrator shares an invitation.

## Features

- Manage owners, cats, reference vets and cat profile photos. Search paginated overviews and open complete record details.
- Create and edit multi-cat stays for one owner, cancel reservations, and confirm arrivals and departures. Scheduled dates determine night counts and booking overlap. Confirmed movements and cancellation determine operational status.
- Inspect stays in a monthly FullCalendar view with daily counts and labels, entry/exit display modes and independent filters.
- Review outstanding arrivals and departures from the dashboard, with transfer requirements and preparation items per arriving cat.
- Administrators can share one private intake link per tutor from the tutor record or an upcoming arrival. Tutors can fill in missing information, propose profile changes, register new cats and submit vaccination evidence. Administrators review and approve each cat separately.
- Configure nightly reference rates and a transfer rate. Preview the authoritative accommodation and transfer suggestion, then explicitly confirm an agreed amount when creating a stay or making a pricing-affecting change.
- Register, correct and annul individual stay payments; view payment history, derived paid totals, remaining balance and payment condition. Administrators can make the focused corrections and removals permitted by the backend.
- Review durable sensitive economic activity with actor and stay context. The backend enforces role and status restrictions for economic changes and permanent deletion.
- Sign in with database-backed HTTP Basic credentials. `ADMIN` manages accounts and rates; `STAFF` has operational access within the backend's role rules.
- Store normalized cat photos in MySQL; serve them through an authenticated JPEG resource with a digest ETag.

The detailed rules and role boundaries are in [Architecture](docs/ARCHITECTURE.md).

## Stack

**Backend:** Java 25, Spring Boot, Spring Security, Spring Data JPA, MySQL, Flyway and libvips.

**Frontend:** Angular, TypeScript, Angular Material, SCSS and FullCalendar.

**Delivery:** Docker Compose, Nginx, GitHub Actions and immutable ARM64 GHCR images.

## Quick Start

Install Docker Desktop or Docker Engine with Docker Compose. Copy `.env.example` to an ignored `.env`, replace its local placeholder credentials, then run:

```bash
docker compose up --build
```

Open `http://localhost:4200`. On a fresh database, the configured bootstrap credentials create the first administrator. This is the local development stack; production uses the image-only procedure in [Operations](docs/OPERATIONS.md).

## Demo Flow

Use synthetic records in a local environment:

1. Sign in as `ADMIN`, add an owner and reference vet, then add a cat with an optional profile photo. Open the cat detail and photo.
2. Configure the applicable nightly reference rate and, if demonstrating transfers, the transfer rate.
3. Create a stay: select cats belonging to that owner, preview the calculated nights and suggested amount, and submit an explicit agreed amount and matching pricing confirmation. A different agreement needs a reason when a suggestion is available.
4. Open the stay detail, inspect its pricing and payment summary, register a payment, and observe the derived balance and payment condition.
5. Find the stay through the overview filters and calendar. Review the sensitive economic activity as `ADMIN` after a permitted economic change.

## Validation

Backend:

```bash
./mvnw verify
```

The optional native MySQL suite uses `CATWORLD_NATIVE_MYSQL_URL`,
`CATWORLD_NATIVE_MYSQL_USERNAME` and `CATWORLD_NATIVE_MYSQL_PASSWORD` for a
dedicated test database. Upgrade regression is a separate opt-in through
`CATWORLD_MIGRATION_MYSQL_URL`, `CATWORLD_MIGRATION_MYSQL_USERNAME` and
`CATWORLD_MIGRATION_MYSQL_PASSWORD`. Use a MySQL 8 server URL without a database
and an account permitted to create, migrate and drop only databases matching
`cw453_migration_<UUID>`. Run it with
`./mvnw -Dtest=PendingPriceMigrationMySqlIntegrationTest test`.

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
- [Architecture and domain contracts](docs/ARCHITECTURE.md)
- [PlantUML diagrams](docs/uml)
- [Production operations, release and recovery procedures](docs/OPERATIONS.md)
- [Frontend development](frontend/README.md)
