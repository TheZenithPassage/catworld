# CatWorld Operations

This runbook covers production on EC2 and the [public demo on Windows](#public-demo-on-windows).
Its commands are instructions for an authorized operator. Record observed
production results in the release, deployment or operations record. The separate
release acceptance task owns actual production checks.

## Production topology and boundaries

CatWorld runs on an ARM64 EC2 host with Docker Compose. The fixed Compose project
is `catworld-prod` in `/opt/catworld`. `compose.prod.yml` runs MySQL 8.0 (`db`),
the Java 25 Spring Boot API (`app`) and the Angular/Nginx `frontend`. MySQL data,
including normalized cat photos, lives in the persistent
`catworld_mysql_data` Docker volume. Neither `db` nor `app` publishes a host
port. The frontend alone binds `127.0.0.1:${FRONTEND_PORT:-4200}`.

A dedicated Cloudflare Tunnel sends `admin.catworld.com.ar` to
`http://127.0.0.1:4200` on the host. Cloudflare Access limits entry to approved
operator identities. CatWorld's own staff login and backend `ADMIN`/`STAFF`
rules remain necessary after that gate. Verify the actual Access policy,
unauthorized rejection and authorized login before use. Keep EC2 inbound
application ports closed. The apex `catworld.com.ar` is reserved for the
[public boarding website](#public-boarding-website).

Keep the administration and its API on the same origin. The production
Compose file sets `CATWORLD_SECURITY_SESSION_COOKIE_SECURE=true` because
the tunnel terminates HTTPS upstream. Verify a fresh login, a reload of
a protected page and a logout through the actual HTTPS entry point.
Confirm the cookie has Secure, HttpOnly, SameSite and path `/api` without
recording its value. The local HTTP Compose setup uses a separate cookie
name. When running multiple trusted previews on one host, give each a
distinct `CATWORLD_SECURITY_SESSION_COOKIE_NAME`. Cookies are shared across
ports, so use separate hosts or browser profiles for untrusted sites.

Leave “Mantener la sesión iniciada” unchecked on shared computers. A
browser can restore session cookies when it restores windows, so explicitly
sign out before handing over a device. A normal session expires after one
hour without activity and a server restart clears it. Five minutes before
idle expiry, choose “Seguir trabajando” to continue. If the screen locks,
keep the tab open and sign in again with the same account to resume. Test
this with an unfinished edit before relying on recovery. On a personal device
the optional second cookie can restore access after a restart for up to
30 days from sign-in. Test both cases and check that signing out prevents
restoration in another tab. A successful reload restores access to saved
records, not unsaved work. See the [authentication flow](ARCHITECTURE.md#authentication).

Use the administration controls for account changes where available. If an
operator must update access directly in the database, update the account's
`updated_at` in the same change. The browser uses that revision to discard
an expired draft even if the account has since been re-enabled.

The host's `.env.production` contains private database and first-admin
bootstrap values and must remain outside Git with root-only access. The
bootstrap account is created only when the application user table is empty.
Never print the environment file or paste its values into an issue or log.
The production app requires Java native access and libvips 8.18.5 with
HEIF/HEVC and Little CMS support for photo normalization; these dependencies
are built into the backend image, not installed by compiling on EC2.

### Enable private recovery email

Configure the sender only during an authorized private administration rollout.
Set `CATWORLD_RECOVERY_ADMIN_ORIGIN` to the administration's HTTPS origin behind
Cloudflare Access, with no path. Set `CATWORLD_RECOVERY_MAIL_FROM`,
`SPRING_MAIL_HOST` and `SPRING_MAIL_PORT` for the approved sender. If the relay
requires authentication, set `CATWORLD_RECOVERY_SMTP_AUTH=true` and provide its
username and password through `SPRING_MAIL_USERNAME` and `SPRING_MAIL_PASSWORD`.
Production requires STARTTLS. Keep the sender credentials in the protected
environment file. Leave the recovery settings unset in the demo.

On the existing account, open **Settings → Recovery email**, enter the agreed
address, confirm the current password and open the verification link received
at that address. Confirm it and return to Settings to check the verified address.
Keep the account, username and existing password. If the application restarts,
request a fresh link. Pending links from a database restored into a new process
are no longer valid. Rehearse this with a disposable mailbox before configuring
real delivery.

For a forgotten password, use **Forgot your password?** on private sign-in. The
operator enters the usual username, checks the verified mailbox and follows
the link through the private origin. Opening the link leaves the account
unchanged. Saving the new password consumes the link and revokes existing
sessions and remembered access for that account. The operator then signs in
with the same username and new password. Requests get the same confirmation
with or without an eligible account. Rehearse the full flow in a private
test environment before enabling real delivery, including a remembered second
browser, a stale link and return through the temporary Access session. Keep
tokens and real address details out of logs and workflow records.

## Public boarding website

Start the standalone site with `docker compose -f compose.public-site.yml up -d`
and open `http://localhost:4173/`. The [public entry point](../public-site/)
and [illustrated guide](../frontend/public/guide-preview/) run without the
administration. The three tabs have shareable links.

To edit the page, start the regular local administration with its usual
environment and `docker compose -f compose.yml -f compose.public-site-admin.yml up -d --build`.
Sign in as an administrator and open **Web pública**. The first line of the
introduction is the homepage headline. Preview the draft, then publish the
sections, questions and optional artwork together. Album changes publish
separately. The first photo leads the album and the illustration stays in
the welcome. Reload the website to see published changes. Both Compose projects use
`CATWORLD_PUBLIC_SITE_DATA`, which defaults to `.local/public-site` under the
checkout. The admin writes the manifest, normalized JPEGs and optional GIFs
with a still image for reduced motion. Public Nginx mounts `published/` and the
separate Reel transfer directory read-only. A manifest without a guide uses
the shared starter
sections alongside the saved text and photos. An explicitly empty list of
sections stays empty. The demo has no public-site editor.

Release the site and editor together from the same 1.3 revision. For the
first production start, use an empty, persistent content directory. The page
already has editable starter text and works without any facility photos.
Keep local preview data out of production. Reuse the production directory on
subsequent releases so the operator's edits survive.

For an authorized EC2 rollout, place `public-site/`, `frontend/public/guide-preview/`,
`public-site.nginx.conf`
and [`compose.public-site.yml`](../compose.public-site.yml) from the reviewed
revision in a dedicated directory. Set `CATWORLD_PUBLIC_SITE_DATA` to the same
absolute persistent path in both projects (in the administration's
`.env.production` and the public project's `.env`). Put `compose.public-site-admin.yml`
from the selected revision beside `compose.prod.yml`. Pass
`--enable-public-site-editor` on every administration deployment or restore
that should offer the editor. Start the public project
independently. Route only `catworld.com.ar` through the EC2 tunnel to
`http://127.0.0.1:4173` (or the selected `CATWORLD_PUBLIC_PORT`). Verify the
expected public content and check that `/api/admin/public-site`, `/api/cats`
and `/login` return 404 on the public origin.

### Back up and restore published website content

Pause publishing and album changes while copying the complete `published/`
directory under `CATWORLD_PUBLIC_SITE_DATA`. Keep a recoverable off-host copy
and refresh it after published changes you need to keep. Preserve `site.json`
with the saved text, section and album order, and media references. Keep the
album JPEGs in `photos/` and guide media in `illustrations/`, including the
JPEG still for each animated GIF. Unsaved editor work stays in the browser.

If the installation already has memories, stop the administration writer
while taking a matching database dump and website backup. The memories worker
can update the files even when staff have stopped publishing. Keep the complete
`published/`, `memories-private/attempts.json` and `memories-private/covers/`
together with that dump in protected off-host storage. Leave out
`memories-private/work/`, the Reel transfer directory and temporary uploads.
The backup keeps the covers and publication history. Videos stay out of it.

Restore `published/` under a new, empty persistent directory and confirm the
manifest and all referenced media are present. Set `CATWORLD_PUBLIC_SITE_DATA`
to that parent in both projects and use the matching 1.3 site and editor. The
site needs read access to `published/` and the administration needs write
access to its parent.

A first upgrade from 1.2 has no memories to migrate. For a later 1.3 restore
with memories, restore the matching journal and private covers under that
same parent before starting the editor. On startup it rebuilds
`published/memories.json` and reconciles the covers in `published/memories/`
from the journal. If the journal is missing while memories exist, the editor
preserves the existing public listings and covers but cannot manage memories.
Restore the matching journal and private covers before resuming memory management,
even with Instagram disabled.

For both the upgrade and restore rehearsals, give the public site and the
administration different unused `--project-name` values. Set
`CATWORLD_PUBLIC_PORT` to a free loopback port and bind the administration to
its own loopback port. Use a separate database volume for the rehearsal editor.
Keep both origins outside all tunnels and leave the family intake listener
and Instagram integration disabled. Leave the Instagram variables empty and
give both projects the same separate rehearsal transfer path. Leaving
`CATWORLD_REEL_TRANSFER_PATH` empty uses `reel-transfer/` under the rehearsal
content directory. The editor cleans that path on startup even with Instagram
disabled. Check the resolved projects, ports, database volume, content
directory and transfer mounts with `docker compose config` before starting.

Open the restored guide without signing in and check saved text, an album
photo and a guide illustration where present. Check the reduced-motion still
for an animated illustration. Starter content alone signals an incomplete
restore of a previously published guide. Verify a live restore by reading the
existing content and reserve test publication for an isolated rehearsal copy.
On that copy, reopen the guide and album in **Web pública**, publish a small
edit and reload the public page to confirm the new text and retained media.
If the backup includes memories, open **Recuerdos** in the editor and compare
its entries and the public covers with the backup. Check that covers hidden
in the backup stay hidden. Keep Instagram disconnected during the rehearsal.
Record the copy and revision tested.

### Optional Instagram memories

The website can start without Instagram. Leave the following three variables
empty until the owner authorizes a live connection. Set them in the **administration**
environment only. Keep credentials out of the web project, logs and source control.

- `CATWORLD_INSTAGRAM_USER_ID` is the app-scoped ID of the intended professional account.
- `CATWORLD_INSTAGRAM_ACCESS_TOKEN` is its long-lived Instagram User token.
  Use [Instagram Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login)
  with `instagram_business_basic` and `instagram_business_content_publish`.
  Check access for this account and app. Track the returned expiry outside
  the application. Refresh after the first 24 hours and before expiry, then
  replace the secret and recreate the administration service.
- `CATWORLD_INSTAGRAM_PUBLIC_ORIGIN` is the standalone HTTPS origin, with no
  path, query or fragment. Meta needs to fetch the temporary video directly.

Set `CATWORLD_REEL_TRANSFER_PATH` **in both projects** to the same dedicated
host directory on a bounded Linux `tmpfs`. The app uses a separate 128 MiB
`tmpfs` for incoming multipart requests. Before offering or accepting a new
publication, it checks that both directories are writable on `tmpfs`. With
the default disk-backed development directory, it can still manage existing
covers and recover post links. New transfers stay disabled. Check available
memory and host swap policy before enabling publication.
Exclude the transfer path and temporary files from backups, caches and URL
logging, including at the tunnel. Keep up to 32 MiB available per transfer.
The app and static server must see the same file. Check GET, HEAD and a byte
range with a disposable clip, then check 404 after removal. Keep directory
listings, arbitrary filenames and private state inaccessible.

Only an administrator can submit a finished MOV or MP4 for a completed
stay. Check [Reel requirements](https://developers.facebook.com/documentation/instagram-platform/content-publishing)
and permission for the images and soundtrack. The application limits the
video to 32 MiB and the JPEG cover to 512 KiB. It uses Graph API v26.0.
The temporary URL gives access to anyone who knows it until cleanup. The app
removes the video once processed or failed, checks for stale transfers older
than ten minutes and cleans up on startup. The static server can keep serving
a leftover file while the app is down. Before enabling publication, verify
[independent transfer cleanup](#independent-transfer-cleanup).

Follow the [website recovery procedure](#back-up-and-restore-published-website-content)
to back up and restore the journal, covers and matching stay data. After a
live restore, check pending or unconfirmed attempts against Instagram before
allowing another post. A missing response can mean that the Reel was published.

An Instagram media ID confirms publication even if the link is missing.
The app tries to retrieve the link up to three times. If it is still missing,
use **Consultar enlace** to look up that same post without publishing again.
Until a valid link is available the cover stays off the website. A successful
lookup applies the original website selection.

Hiding a cover on the website leaves the Reel on Instagram. For the
first authorized live check, confirm the account, public post, playback after
a click and the cover fallback when embedding is unavailable.

#### Independent transfer cleanup

Run the cleanup once a minute through the host's existing scheduler, even
when Spring is stopped. Keep publication disabled until the host can provide
and verify that schedule. A transfer becomes eligible for removal when its
modification time is ten minutes old. With the schedule running on time, its
URL stops serving on the next pass, within about eleven minutes of that
timestamp. Reading a transfer leaves its expiry unchanged. The cleanup makes
no Instagram requests.

This example uses GNU `find`, GNU `stat` and `findmnt`. Use a dedicated `tmpfs`
mount at `/run/catworld-reel-transfer` and set `CATWORLD_REEL_TRANSFER_PATH`
to that exact path in both projects. The command checks the mount before
examining regular files immediately inside it. The filename check
covers completed transfer copies and the app's unfinished `upload-*.tmp`
copies.

```sh
transfer=/run/catworld-reel-transfer
cd -P "$transfer" || exit 1
[ "$PWD" = "$transfer" ] &&
  [ "$(findmnt -rn -o FSTYPE --mountpoint "$transfer")" = tmpfs ] &&
  [ "$(stat -f -c %T .)" = tmpfs ] || exit 1
find -P . -xdev -maxdepth 1 -regextype posix-extended -type f \
  -regex '.*/([0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(mp4|mov)|upload-[^/]*\.tmp)' \
  ! -newermt '10 minutes ago' -delete
```

Rehearse on a disposable `tmpfs` with nginx running and the writer stopped.
Use a synthetic clip and an unfinished `upload-*.tmp` copy with modification
times over ten minutes old. Include a recent clip and an unrelated file. Read
the old clip, then replace `-delete` with `-print` and check that only the
expired transfer names are selected. Run one cleanup pass manually and verify
that the old URL returns `404`, the unfinished copy is gone and the recent
clip and unrelated file remain. Check that the guard rejects an ordinary
directory and a symlink.

## Publish and select a release

1. Merge the reviewed product changes, including this documentation, into the
   exact source revision intended for release. In GitHub, create the release tag at
   that full commit SHA and publish a non-prerelease GitHub Release for the tag.
   A bare tag or draft Release does not trigger image publication. Do not retarget
   the tag after publication.
2. The committed [release workflow](../.github/workflows/release-pair.yml) checks
   out the tag commit on a native `ubuntu-24.04-arm` runner, verifies backend
   and frontend, builds ARM64 images, exercises the image-only stack, and pushes
   backend and frontend packages to GHCR. Both images carry the same source
   revision and version labels. The workflow checks anonymous pulls by digest
   and uploads one `catworld-delivery.json` asset only after the pair is usable.
3. Confirm the GitHub Release tag, full source commit, successful workflow run
   and delivery asset agree. The record's `backend` and `frontend` fields are
   immutable `ghcr.io/...@sha256:...` references; deploy those two exact
   digests together. Do not select a run tag, `latest`, a partial push or images
   from different releases.

The first push may create private GHCR packages. The release workflow does not
change package visibility. The repository owner must explicitly approve public
visibility for **both** packages, verify an unauthenticated pull of each digest,
then retry the **same Release's** failed workflow. A retry uses new run/attempt
image tags but cannot replace an existing delivery asset. Follow the
[release-pair interface](../scripts/RELEASE-PAIR.md) for that one-time decision,
anonymous-pull guard and safe retry; do not bypass the guard or republish a
different tag to work around it.

## Prepare EC2 and deploy without compiling

Use Session Manager and an authorized root shell for the root-owned
`/opt/catworld` files. Establish the current host identity and free memory/disk,
Docker/Compose service health, private configuration mode, Cloudflare Tunnel
and Access settings before mutation. The [production template](../.env.production.example)
lists the required keys. Provision unique database and bootstrap credentials,
`BUSINESS_TIME_ZONE=America/Argentina/Buenos_Aires`, the frontend loopback port,
and `CATWORLD_SECURITY_CORS_ALLOWED_ORIGINS=https://admin.catworld.com.ar` in
`/opt/catworld/.env.production`. Compose supplies the same IANA business zone to
both application services. Use the host's existing private file when
updating; never replace it with the public template. Populate `BACKEND_IMAGE`
and `FRONTEND_IMAGE` with the verified record's exact digest references for
ordinary later Compose operations. For the 1.3 website, set
`CATWORLD_PUBLIC_SITE_DATA` to the [shared production path](#public-boarding-website)
before deploying the administration.

From the authorized release, download the delivery asset and the production
Compose/template/preflight files from the record's full source SHA. Example for
the selected version (replace the tag only for a separately authorized release):

```bash
set -euo pipefail
cd /opt/catworld
mkdir -p scripts
RELEASE_TAG=v1.3.0
TAG_SHA="$(git ls-remote --exit-code https://github.com/TheZenithPassage/catworld.git \
  "refs/tags/${RELEASE_TAG}" "refs/tags/${RELEASE_TAG}^{}" | \
  awk '$2 ~ /\^\{\}$/ {peeled=$1} $2 !~ /\^\{\}$/ {tag=$1} END {print peeled ? peeled : tag}')"
[[ "$TAG_SHA" =~ ^[0-9a-f]{40}$ ]] || { echo 'Invalid release tag commit' >&2; exit 1; }
curl -fL "https://github.com/TheZenithPassage/catworld/releases/download/${RELEASE_TAG}/catworld-delivery.json" -o catworld-delivery.json
SOURCE_SHA="$(python3 -c 'import json; print(json.load(open("catworld-delivery.json"))["source_sha"])')"
[[ "$SOURCE_SHA" == "$TAG_SHA" ]] || { echo 'Release asset and tag disagree' >&2; exit 1; }
curl -fsSL "https://raw.githubusercontent.com/TheZenithPassage/catworld/${SOURCE_SHA}/compose.prod.yml" -o compose.prod.yml
curl -fsSL "https://raw.githubusercontent.com/TheZenithPassage/catworld/${SOURCE_SHA}/compose.public-site-admin.yml" -o compose.public-site-admin.yml
curl -fsSL "https://raw.githubusercontent.com/TheZenithPassage/catworld/${SOURCE_SHA}/scripts/production_pair.py" -o scripts/production_pair.py
curl -fsSL "https://raw.githubusercontent.com/TheZenithPassage/catworld/${SOURCE_SHA}/.env.production.example" -o .env.production.example
```

The tag lookup independently resolves annotated and lightweight tags to their
commit; the asset must agree before its source revision's script is fetched.
Also inspect the published Release in GitHub and confirm its version, commit
and successful workflow before running the preflight. Preserve existing host
files safely if a download or identity check fails. On a new host only, create the private file
from the template, edit its placeholders and restrict it:

```bash
cp .env.production.example .env.production
chmod 600 .env.production
```

The first command below validates only the record's schema, repository, tag,
source and digest references; it does **not** inspect Docker or prove the host
is ready. The `--deploy` command additionally checks Compose isolation and
persistence, pulls both ARM64 digests, verifies architecture, repository digest
and OCI source/version labels, then starts the fixed project with
`up --no-build --pull never -d --wait`. A failure before startup must leave the
running services untouched; no step builds application images on EC2.

```bash
python3 scripts/production_pair.py --delivery catworld-delivery.json \
  --tag "$RELEASE_TAG" --source "$SOURCE_SHA"
python3 scripts/production_pair.py --delivery catworld-delivery.json \
  --tag "$RELEASE_TAG" --source "$SOURCE_SHA" --enable-public-site-editor --deploy
```

The preflight downloads `mysql:8.0` only if absent and does not implicitly
upgrade an existing MySQL image. A database image upgrade needs separate
compatibility and recoverability checks. Never add `--build`, select floating
application tags, expose ports 8080/3306, or deploy a pair that failed the
source/digest checks.

After startup, inspect the exact selected services and immutable image digests,
the MySQL volume, local frontend response, authenticated API, cat photo
normalization and the Access-protected external route. Check memory, disk and
container health on the small EC2 host. Record which checks actually passed;
an image smoke in CI is not an EC2 or Cloudflare acceptance result.

```bash
cd /opt/catworld
docker compose --project-name catworld-prod --env-file .env.production -f compose.prod.yml ps
curl -fsSI http://127.0.0.1:4200/
```

For an authorized stop, use the same project and private environment file:

```bash
docker compose --project-name catworld-prod --env-file .env.production -f compose.prod.yml down
```

`down` without `-v` preserves MySQL data. Restart or roll back an older
application pair only after checking its compatibility with the **current**
Flyway schema and data; changing image digests does not downgrade MySQL.

For the earlier confirmed stay lifecycle upgrade, Flyway validates the original
V21 movement schema when it is installed and applies that migration on known
compatible histories where it was omitted. It can also fill the V14–V17 gap
from the original movement-only history. V29 adds the lifecycle schema. V30
classifies existing stays once using the backend's configured
`BUSINESS_TIME_ZONE` at migration time. It keeps existing actual movements and
leaves unknown times and authors empty. Stop the old application before
starting the new pair so that only one lifecycle policy writes to MySQL.

For 1.3, the active lifecycle follows scheduled dates again. Recorded movements
remain historical facts. Check the [current rules](ARCHITECTURE.md#scheduled-stay-lifecycle)
before interpreting an older stay. V35 changes the nightly reference key to
`(effective_from, category)`. V36 retains the basis of quoted agreements and V37
distinguishes explicit family requests. Treat an older application pair as
incompatible once these migrations run, even before anyone edits a rate.

Keep a verified pre-upgrade backup and the matching image references. Do not
run old and new writers together. Prefer a forward fix. If a rollback requires
the old schema, stop writes, preserve the current database, and reconcile
post-upgrade changes before switching to a verified restore with the matching
application pair.

### Rehearse an upgrade with older bookings

Before switching a populated installation written by 1.2.0 or earlier,
compare arrival and departure in the old application with a restored copy
running the candidate. Keep the matching backup and original image references.
The old JDBC conversion could store a different local hour or even a different
day. Identical rows can therefore produce different schedules. Check both
boundaries against the booking, especially near midnight or a status change.
An empty installation needs no historical reconciliation.

For 1.2.0, use two isolated restores of the **same backup**. Run the old
images with their original time settings against one and the candidate
against the other. Before editing either, get the expected count with
`SELECT COUNT(*) FROM stays;` on the old restore. Obtain the complete
`GET /api/stays` response from each. A date filter or an overview page
can hide the boundary you need to check.

If the rehearsal includes the public guide, follow the
[website recovery procedure](#back-up-and-restore-published-website-content)
to isolate both Compose projects and their content and transfer directories.
If the editor overlay will be enabled, use the isolated candidate to upload
and reopen a synthetic cat photo. The overlay changes the temporary directory
for all multipart uploads, including ordinary photos. Leave the public-site
editor and family intake listener disabled when checking Administration alone.
The SQL dump includes private cat portraits and, where present, gallery and
intake photos.

From a private shell on the rehearsal host, use a fresh restricted directory
outside the repository and let curl prompt for the password. Set `operator`
to the rehearsal account name, `old_port` and `new_port` to the two loopback
administration ports and `count` to the original row count. Keep the responses
private like the backup. They contain customer data.

```sh
umask 077
checks=$(mktemp -d) || exit 1
curl -q --noproxy '*' -fsS --user "$operator" "http://127.0.0.1:$old_port/api/stays" -o "$checks/before.json" &&
curl -q --noproxy '*' -fsS --user "$operator" "http://127.0.0.1:$new_port/api/stays" -o "$checks/after.json" &&
python3 scripts/compare_stays.py "$checks/before.json" "$checks/after.json" --expected "$count"
```

The comparison is offline. Exit 2 means the input could not be used.
Exit 1 means a count, booking or field differs. In a private terminal, repeat
the Python command with `--details` for stay IDs, candidate status, changed
fields and old and new times.
Remove the temporary responses when the comparison is complete.

Exit 0 covers the compared fields only. Check both the missing and unexpected
counts before interpreting the financial and history counts for matched stays.
The comparison uses cat, owner, stay and payment IDs. It checks transfers,
pricing, balances, payment date, amount and state. A separate count covers
registration and annulment times and operators. The 1.2 response has no
equivalent of the 1.3 lifecycle status. Verify current status and permitted
actions in Administration at the business time, especially around a change
of day. Also check names, notes, photos and the original bookings separately.
Keep the [restore checks](#restore-and-verify).

Correct confirmed differences individually. An open stay can be edited in
Administration subject to its normal restrictions. An arrival already in
progress can be restricted to the same day. If an affected stay would be
closed or uneditable after migration, resolve the discrepancy with the
operator before relying on the upgraded schedule. Never apply a blanket time
offset or reopen a completed stay. After each confirmed correction on the
rehearsal copy, compare a fresh candidate response with the original 1.2
response. Check that the intended discrepancy cleared without changing
another booking or its financial history. Review each remaining historical
difference with the operator and document its disposition, even if the
comparison still returns 1.

Check the agreed amount, payments, balance and price breakdown separately.
[V40](../src/main/resources/db/migration/V40__retain_documented_pricing_nights.sql)
recovers a missing night count for a current agreement or one explicitly
returned to pending. The unique latest pricing decision must differ from the
schedule in nights and match the stored nightly rate. A manual agreement can
have no rate on either record. Existing counts, captured quotes and stays
awaiting their first agreement stay untouched, as do dates, amounts and payments.

### Return to 1.2 before accepting writes in 1.3

For an authorized cutover, pause writes in 1.2 before capturing the final
backup and keep them paused through the cutover decision. Keep that V13
backup, the matching application images and time settings, and an isolated
place to restore it. Check the candidate through private loopback access
while regular administration and family access remain closed.

If the check fails before that acceptance, stop the candidate and keep its
database for diagnosis. Start the matching 1.2 images on the untouched V13
database or restore the final V13 backup into a separate empty database and
start 1.2 there. Use the deployment instructions and Compose files from the
selected 1.2 revision. For a separate restore, choose an unused `--project-name`,
a distinct database volume and a free loopback `FRONTEND_PORT`. Confirm the
resolved project, volume and port before starting it. Point 1.2 only at V13.
Its image pair cannot undo the candidate's Flyway migrations. A separate
restore keeps both copies available without a volume deletion.

Before reopening access, sign in with a pre-upgrade account and confirm its
role. Open a representative booking and compare its dates, agreed amount,
recorded payments and balance with the 1.2 baseline. Fetch a private portrait
through the authenticated API and compare the bytes as described in
[Restore and verify](#restore-and-verify). If 1.3 already accepted writes,
preserve and reconcile them before replacing any active dataset.

## Enable administration practice

In local and production Compose, practice is optional. With the ordinary `db`
service healthy, add `PRACTICE_DB_USER=catworld_practice` and a dedicated password
to the private environment file. Generate a password with
`python3 -c 'import secrets; print(secrets.token_urlsafe(32))'`. The default
capacity is two concurrent runs. `PRACTICE_MAX_RUNS` accepts 1 through 10.

The app prepares up to two practice databases at once. The administration
proxy waits up to 120 seconds between upstream reads for the allocation
endpoint (`/api/practice/runs`) only. Check the time to the first usable
activity through the full ingress path when sizing a shared demo. Increasing
capacity adds slots, not migration workers. A shorter outer timeout can
still interrupt a start. Retry in the same tab so the browser can reuse
the pending attempt when session storage and secure UUIDs are available.

On production, use the same release commit, validated delivery record and
project selected above. Download the matching provisioning script and resolve
the pinned Compose image references from that record.

```bash
cd /opt/catworld
curl -fsSL "https://raw.githubusercontent.com/TheZenithPassage/catworld/${SOURCE_SHA}/scripts/provision_practice.py" -o scripts/provision_practice.py
export BACKEND_IMAGE="$(python3 -c 'import json; print(json.load(open("catworld-delivery.json"))["backend"])')"
export FRONTEND_IMAGE="$(python3 -c 'import json; print(json.load(open("catworld-delivery.json"))["frontend"])')"
python3 scripts/provision_practice.py --project-name catworld-prod --env-file .env.production -f compose.prod.yml
```

Apply the app settings through the [authorized release command](#prepare-ec2-and-deploy-without-compiling).

For local development, start the ordinary database first. After setting the
practice credentials in `.env`, use the existing project name shown by
`docker compose ls`. Run these commands from the same checkout, replacing
`PROJECT` with that name. On Windows, use `python` if needed.

```bash
python3 scripts/provision_practice.py --project-name PROJECT --env-file .env -f compose.yml
docker compose -p PROJECT -f compose.yml up -d
```

Keep any other active Compose files in the `up` command, such as
`-f compose.public-site-admin.yml` and `-f compose.cat-intake.yml`.
Sign in and start a lesson from the welcome screen or Help. Exit practice
to return to the ordinary calendar.

Provisioning works on existing and new MySQL volumes. It updates only the dedicated
account, whose grants cover the ten reserved databases `catworld_practice_01`
through `catworld_practice_10`. The app creates and cleans up those databases as
practice runs require them. The ordinary backup and restore commands cover the
business database. Reapply provisioning after replacing a MySQL volume.

## Backup and off-host retention

The database includes operational records **and** JPEG photo binaries. Use
`mysqldump --hex-blob` so the binary content survives a text dump. Produce
backups in a root-only directory, restrict each dump, verify it is nonempty,
and retain a separately protected recoverable copy beyond the EC2 root disk.
An on-instance `backups/` directory alone is not disaster recovery. Establish
and verify the off-host transfer, access controls, retention and recovery
credentials before depending on backups for real data; a later PC-copy setup
must be tested before it counts as external retention.

The following procedure runs from `/opt/catworld` with the selected Compose
project and a healthy `db` service. It does not stop the application:

```bash
cd /opt/catworld
install -d -m 700 backups
umask 077
timestamp="$(date -u +'%Y%m%d_%H%M%S')"
dump="backups/catworld_${timestamp}.sql"
if docker compose --project-name catworld-prod --env-file .env.production -f compose.prod.yml \
    exec -T db sh -c 'exec mysqldump -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" --hex-blob --single-transaction --routines --triggers --no-tablespaces "$MYSQL_DATABASE"' > "${dump}.partial"; then
  mv "${dump}.partial" "$dump"
else
  rm -f "${dump}.partial"
  echo 'Database dump failed' >&2
  exit 1
fi
chmod 600 "$dump"
test -s "$dump"
sha256sum "$dump"
```

Record the dump name, SHA-256, source release/schema, size, UTC time and the
location and verification of its separately retained copy without storing
secrets or real data in the repository. Preserve the matching image pair and
private recovery materials. Rehearse restoration in an isolated disposable
Compose project with a distinct volume and loopback port before treating the
backup process as recoverable.

## Restore and verify

For a return to 1.2 before accepting writes, follow the
[1.2 return procedure](#return-to-1-2-before-accepting-writes-in-1-3). For any
1.2 restore, use the selected 1.2 revision's images, Compose files and
deployment instructions.

**Destructive production operation:** obtain an explicit restore decision and
verify the chosen dump, off-host copy and compatible image/schema pair first.
Do not erase a volume because an application container failed to start.
For rehearsal, substitute a disposable project name and environment with a
different frontend loopback port; use a copy of the dump and never point the
rehearsal at `catworld-prod` or its volume.

Only when replacing the selected project's dataset is explicitly authorized,
stop that project and remove its database volume, then start a clean MySQL
service. The commands below illustrate the destructive production path; do not
run them as part of documentation validation:

```bash
cd /opt/catworld
docker compose --project-name catworld-prod --env-file .env.production -f compose.prod.yml down -v
docker compose --project-name catworld-prod --env-file .env.production -f compose.prod.yml up -d --wait db
docker compose --project-name catworld-prod --env-file .env.production -f compose.prod.yml \
  exec -T db sh -c 'exec mysql -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE"' \
  < backups/catworld_YYYYMMDD_HHMMSS.sql
```

Before starting the app, retire remembered staff sessions in the restored
business database. A backup can restore sessions revoked after it was taken.
If `staff_remembered_sessions` exists, run the following against that restored
database and confirm the count is zero:

```sql
DELETE FROM staff_remembered_sessions;
SELECT COUNT(*) FROM staff_remembered_sessions;
```

When restoring into 1.3, V38 creates an empty table if the backup predates it.
Staff must sign in again after restoration. Run this cleanup only during
restoration. Before reopening access, review staff access changes made since
the backup and reapply any necessary changes.

When restoring 1.3 with the public website, recover the
[website files](#back-up-and-restore-published-website-content) alongside MySQL
before starting the editor. For any 1.3 restore, repeat the
[release command](#prepare-ec2-and-deploy-without-compiling) with the compatible
release record, tag, source SHA and enabled options, including
`--enable-public-site-editor` where needed.

Verify representative owner, cat, vet, stay and payment records,
authentication and frontend/API health.
For a cat with a photo, retrieve the authenticated
`GET /api/cats/{id}/photo` JPEG before backup and after restore, then compare
their SHA-256 digests with `sha256sum`; record a mismatch as a failed restore.
The cat-photo resource's digest ETag is another check, not a substitute for
reading the restored bytes. Do not claim a successful restore from a completed
SQL import alone.

Keep the intake listener disabled for the first startup after a restore.
Before enabling the listener, review and revoke restored links that were
closed, replaced or revoked after the backup.

The creator-attribution checks once needed for migration #146 were a
historical rollout decision, not a standing pre-deployment command. For every
deployment, let Flyway apply the committed migrations and investigate any
schema/data incompatibility against the actual source and backup before
continuing; never invent creator attribution or bypass a failed migration.

When upgrading a database that already has V16, startup applies a missing V14
(pending stay prices) or V15 (private cat photo gallery) in a version-limited
Flyway pass before continuing with the remaining migrations. Flyway still
validates applied checksums and rejects other unexpected gaps.

The earlier intake candidate applied V1–V13, V15 and V17. For that
exact recorded sequence, startup applies the original V14 and V16 scripts
before continuing. A restart can finish V16 if V14 already succeeded during
that upgrade. The V17 intake data stays in place.

If V27 (litter pricing) was applied before the catalog changes and V26.1
(food varieties) is already present, startup can apply the missing V26.4
own-litter catalog migration and its V26.2 and V26.3 predecessors where needed.
Flyway validates the existing schema history before applying those migrations.
Installations that receive the catalogs first continue through V27 and later
migrations in order. V26.4 leaves existing litter text and proposal data in place.

## Enable private cat intake links

For a local check, run `docker compose -f compose.yml -f compose.cat-intake.yml up -d`
with any other active files. The invitation opens on this computer at
`http://localhost:4202/` by default. Change `CATWORLD_INTAKE_PORT` to move
both the listener and the generated link. An explicit `CATWORLD_INTAKE_URL`
takes precedence. Check the destination before using a link. Generate a new
one after changing the address. Local records belong to the local form.

When authorized, download `compose.cat-intake.yml` next to `compose.prod.yml`
from the same pinned source commit. Add `--enable-listener intake` to
`production_pair.py --deploy` on each deployment that should expose the intake
listener. Route `fichas.catworld.com.ar` to it in Cloudflare Tunnel (default port
4202) and set `CATWORLD_INTAKE_URL` to the external HTTPS origin used in
invitations. Keep the administrative listener behind Cloudflare Access.
The intake listener serves the standalone form and the token-protected form,
submission, photo preview and staged photo endpoints. Invitation management,
review and informational gallery access use the administrative listener.

Use a synthetic household to check the link on a phone. Submit vaccination
evidence, reopen the link to view the staged photo, and approve selected
evidence from the administration origin. Verify that administrative routes
return 404 from the intake listener and that the staged photo requires its
active invitation. Share real links individually after verifying the domain.
Revoke a link from the tutor's record if it reaches the wrong recipient.

## Public demo on Windows

The demo uses Docker Desktop's Linux engine and the fixed `catworld-demo`
project in [`compose.demo.yml`](../compose.demo.yml). It uses its own
`catworld_demo` schema, `catworld-demo_mysql_data` volume, and generated service
credentials. Only the frontend publishes a host port at `127.0.0.1:4210`.
MySQL and the API are on internal networks. The optional tunnel shares the
frontend's ingress network. Its frontend listener uses Cloudflare's visitor
address. The separate Windows loopback listener uses the connecting address.
Use only synthetic data in this shared workspace.

Use PowerShell from a stable checkout of this repository with Git, Docker Desktop,
and Python 3.12 or later. The examples use uv to select Python. A standard
installation can use `python` in place of `uv run --python 3.12 python`.

### Select and run a revision

Resolve a local branch, tag or commit to its full SHA once. The build reads
that commit from Git and labels both images with it. You can build while
the current demo is running. The `start` command requires the full SHA and
verifies both labels.

```powershell
$revision = '<local branch, tag or commit SHA>'
$sha = git rev-parse --verify --end-of-options "${revision}^{commit}"
if ($LASTEXITCODE) { throw 'Choose a revision available locally.' }
uv run --python 3.12 python scripts/demo/manage.py build $sha
if ($LASTEXITCODE) { throw 'Demo build failed.' }
uv run --python 3.12 python scripts/demo/manage.py start $sha --local-only
if ($LASTEXITCODE) { throw 'Demo startup failed.' }
uv run --python 3.12 python scripts/demo/manage.py status
```

Open `http://127.0.0.1:4210` and enter the demo. `start` verifies both image
revision labels and prepares a dated baseline against the selected schema in a
temporary, private Compose project. It checks the restored workspace before
opening the optional tunnel. It generates credentials on first use and keeps
the baseline and operator state in `%LOCALAPPDATA%\CatWorldDemo`. Keep that
directory private and retain `demo.env` for the lifetime of the demo volume.

The fictional baseline spans six years and includes recurring visits by the
same households and cats, with varied stays, catalogs, portraits, gallery
photos and intake records. Use it to explore the workflows across different
periods without relying on one fixed example year or a prescribed count of
records. Quick entry signs in as the protected demo administrator.
Administrators can create synthetic accounts from Accounts. The usual sign-in
form then appears on the demo login page, so visitors can sign out and try the
staff role. Removing all extra accounts hides that form.

Explore the generated records in these workflows:

- **Calendar.** Compare the monthly views with the daily summary. A transfer
  can apply to one leg or both. Count cats over the day separately from
  simultaneous occupancy and the number of stays.
- **Payments.** Compare a deposit recorded before an agreed price exists, a
  later balance collected after departure, and payments whose collection month
  differs from the month the stay starts. Review payment periods and both
  collected and outstanding amounts.
- **Stay periods.** Follow recurring household and cat visits across the
  available years, including earlier visits with recorded movements.
- **Family submissions.** Review new registrations and updates, including
  vaccination information and evidence that can be inspected and approved.
- **Internal tasks.** Check overdue, today, upcoming, undated and resolved
  tasks, including links to related records and task attribution.

Preparing a dated baseline uses Windows PowerShell with local script execution
enabled to render fictional JPEG receipts.

Invitations use `https://fichas-test.catworld.com.ar/` and the form reminds
recipients to use fictional data. A successful form submission counts as a save
for the hourly reset.

Starting a demo provisions a separate practice account on its existing MySQL
service. `manage.py` adds the credentials to `demo.env` when they are missing,
including on an upgrade, and allows ten concurrent runs by default. Demo baseline
staging and backups use the ordinary demo database independently of practice.

### Publish when the demo is ready

For the one-time Cloudflare setup, create a dedicated remotely managed tunnel
for the Windows demo. Add these published application routes to that tunnel.

| Public hostname | Service type | Service URL |
| --- | --- | --- |
| `test.catworld.com.ar` | HTTP | `frontend:80` |
| `fichas-test.catworld.com.ar` | HTTP | `frontend:8082` |

Use the token for this tunnel only. Keep public access enabled for both
hostnames and bypass CDN caching for `/api/*`. The intake listener serves the
form and its token-authorized API. The production admin tunnel and its Access
policy are configured independently. [Cloudflare Tunnel setup](https://developers.cloudflare.com/tunnel/get-started/)

```powershell
uv run --python 3.12 python scripts/demo/manage.py token
uv run --python 3.12 python scripts/demo/manage.py start $revision
```

Paste the token at the hidden prompt. Check that Cloudflare reports the
connector healthy and open `https://test.catworld.com.ar` to verify the demo
entry screen and synthetic records. Share a link for a fictional tutor, submit
the form and check that the proposal appears in the demo's intake review.
If the tunnel fails to start after seeding succeeds, the local demo stays available. Fix the
tunnel and retry with `uv run --python 3.12 python scripts/demo/manage.py publish`
to keep the current workspace.

### Reset, update, roll back or stop

Run `install-hourly` from the stable checkout as the Windows user who runs
Docker Desktop. It replaces the existing task with a one-minute poll while
that user is signed in. The poll leaves stopped services stopped and attempts
the automatic reset once per hour. It skips a clean workspace and defers
restoration when a save occurred during the previous hour or has an uncertain
outcome. It checks for saves again after closing ingress and draining the API.
The login page shows the next scheduled attempt in the visitor's time zone.
The demo API includes `refreshAfterMs` on status and reset responses. Outside
queued resets and reconnects, the login page uses this delay to check at the
earlier of the next hourly attempt and the end of a reset restriction,
independently of the visitor's clock.

The task refreshes the baseline for Monday and Thursday at 05:00 Europe/Madrid
using Buenos Aires business dates. It adopts the fresh baseline at the first
eligible hourly check, including when the previous baseline is clean.

Visitors can ask for an immediate reset from the login page. The task picks up
one queued request on its next poll. An open login page pauses sign-in during
the reset, retries its status check, and enables sign-in when the demo returns.
Requests that restore the workspace have a two-minute global cooldown and daily
quotas of three per visitor IP and six overall, renewed at midnight in Madrid.
Reset restores shared fixture data and
clears extra accounts, and save attempts from a previous session generation
prompt the visitor to reload. It preserves the daily reset counters.

The demo and its intake form share sustained Nginx limits of 10 API reads per
second per IP and 30 overall, and 30 writes per minute per IP and 120 overall, with short bursts for
ordinary UI actions. Uploads have an 8 MiB request limit and the demo allows 32
photo upload requests per generation.

The task uses the absolute checkout and Python paths. Reinstall it after moving
either path or upgrading from the original hourly-only task. Task Scheduler
shows the result, and the script logs to
`%LOCALAPPDATA%\CatWorldDemo\hourly-reset.log`.

```powershell
uv run --python 3.12 python scripts/demo/manage.py install-hourly
uv run --python 3.12 python scripts/demo/manage.py reset
uv run --python 3.12 python scripts/demo/manage.py reset-quota
uv run --python 3.12 python scripts/demo/manage.py stop
```

`reset` explicitly replaces the running workspace even after recent activity.
`reset-quota` reopens today's public reset allowances while preserving any
pending reset and the global cooldown.
For an update, build a locally available commit and run `start` with its
resolved SHA. For a rollback, run `start` with the previous SHA and its
retained image pair. Add `--local-only` to keep the public tunnel stopped. Both operations
prepare a baseline for the selected revision and keep the demo volume.

Before replacing an existing workspace, the command saves a demo-only SQL
snapshot in `%LOCALAPPDATA%\CatWorldDemo\recovery.sql`. On a replacement failure
it attempts to restore the snapshot and check the previous running revision
before reopening its tunnel. If restoration fails or replacement is interrupted,
`status` reports the pending recovery and new replacements preserve the backup.
Fix the underlying failure, then run `uv run --python 3.12 python scripts/demo/manage.py recover`.
This restores the previous revision and starts it locally. Run `publish` to open
the tunnel when it is ready. Keep `recovery.sql` and `recovery-revision` together
until recovery completes.

`stop` closes the demo tunnel and services and keeps the volume. The public
demo is unavailable while the PC or Docker Desktop is off, and is started again
explicitly.
