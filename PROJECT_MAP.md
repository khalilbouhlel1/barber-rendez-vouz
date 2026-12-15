# PROJECT_MAP

Living map of the barber booking app. Updated after every milestone.

## [TECH_STACK]

Registry-checked 2026-12-14 with `npm view <pkg>@<version> version`. Every pin resolved exactly; no
incompatibility was found, so nothing was stepped down.

| Package | Pinned version |
| --- | --- |
| next | 16.5.1 |
| react / react-dom | 19.3.1 |
| typescript | 7.0.2 |
| tailwindcss / @tailwindcss/postcss | 4.3.5 |
| next-intl | 4.17.3 |
| better-sqlite3 | 13.2.0 |
| drizzle-orm | 0.45.4 |
| drizzle-kit | 0.31.11 |
| zod | 4.6.7 |
| iron-session | 9.1.1 |
| pino | 10.4.0 |
| vitest / @vitest/coverage-v8 | 5.1.2 |
| @playwright/test | 1.66.0 |
| @biomejs/biome (formatter + linter) | 2.6.11 |
| tsx | 4.23.16 |
| qrcode / @types/qrcode | 1.5.4 / 1.5.6 |
| @axe-core/playwright | 4.14.1 |
| lighthouse / chrome-launcher | 13.8.0 / 1.2.3 |
| @fontsource-variable/inter | 5.3.2 |
| @fontsource-variable/noto-sans-arabic | 5.3.1 |
| @types/node | 24.19.5 |

Node.js: the product targets Node.js 26.13.x LTS. The build machine only has Node 24.20.0 and no
version manager, so `engines` is `>=24.20.0 <27` and all verification ran on 24.20.0. The deploy
instructions install Node 26 LTS.

## [SYSTEM_FLOW]

- Client flow: QR code → `PUBLIC_BASE_URL` → locale redirect → `/book` (service, day, free slot,
  name, phone, WhatsApp consent) → booking transaction (G1, G2) → confirmation with cancel link and
  `.ics` download (G4) → cancel page (G3).
- Barber flow: `/admin` login (G7) → today's agenda, walk-in creation, move, cancel, services,
  hours, closures, settings → Google Calendar event sync (G8, G9, G10) with failures visible.
- Reminder flow: booking transaction inserts one reminder at `start_at − 24h` (G5) → in-process
  worker sends the approved WhatsApp template with backoff (G6) → failures shown to the barber.
  Manual `wa.me` mode replaces G5/G6 with a "tomorrow" list on the dashboard.

Goal status is tracked in the milestone reports and in [ORPHANS & PENDING] until each goal is
covered by an automated test.

## [ARCHITECTURE]

Milestone M2:

```
src/
  app/
    [locale]/layout.tsx       root layout, fr/ar + RTL, fonts, header/footer, CSP nonce consumers
    [locale]/page.tsx         public home: services + opening hours
    [locale]/book/            server-rendered booking wizard (service -> day -> slot -> details)
      actions.ts              validated server action: rate limit, honeypot, createBooking
      booking-details-form.tsx single client component (useActionState, field errors)
    [locale]/booking/[token]/ confirmation, cancel-once, too-late phone fallback
      actions.ts              client cancel server action
      calendar/route.ts       .ics download for the client
    [locale]/privacy/         privacy notice fr/ar
    [locale]/not-found.tsx    404 without data leaks
    [locale]/admin/           barber area
      login/                  password login (rate limited 5/15min per IP)
      (dashboard)/            protected: 401 without a sealed session
        page.tsx              today's agenda, walk-in, move, cancel, tomorrow wa.me list
        services|hours|settings/  editable shop configuration
        actions.ts            all barber mutations (server actions)
    [locale]/unauthorized.tsx 401 boundary
    globals.css               Tailwind 4 theme, brand palette, focus styles
    api/health/route.ts       DB-backed health check, no PII
  components/
    locale-switcher.tsx       visible language toggle (cookie persisted by next-intl)
    ltr.tsx                   <bdi dir="ltr"> for phones/times inside RTL
  db/schema.ts                Drizzle SQLite schema
  domain/
    bookings.ts               slots, create/cancel/move, overlap rules, phone cap, agenda queries
    calendar.ts               Google service-account JWT, token cache, insert/patch/delete,
                              exponential backoff, queue processing, failure listing
    reminders.ts              due-query, template send, backoff, terminal failure, worker loop
    schedule.ts               services/hours/closures CRUD, settings, conflict guards, retention
  i18n/                       next-intl routing, request config, navigation
  lib/
    auth.ts                   sealed admin session + scrypt verification
    config.ts                 typed env config (zod), boot validation
    db.ts                     SQLite (WAL, busy_timeout), Drizzle, migrations
    fetch.ts                  shared FetchLike type for injectable HTTP
    format.ts                 locale-aware dates/times, Western digits in Arabic
    log.ts                    pino async transport, phone masking, error helper
    maintenance.ts            nightly anonymize + online backup + 14-day retention + restore
    phone.ts                  E.164 normalization with shop calling code
    rate-limit.ts             fixed-window in-memory limiter
    request.ts                client IP behind the reverse proxy
    time.ts                   shop-timezone <-> UTC conversion, DST-safe day boundaries
    whatsapp.ts               Graph v25.0 template send + webhook HMAC verification
    worker.ts                 non-overlapping interval loop with graceful stop
  instrumentation.ts          runtime split; Edge bundle stays free of Node APIs
  instrumentation-node.ts     Node boot: config, migrations, seed, workers, shutdown
  messages/{fr,ar}.json       translations (key parity enforced by a unit test)
  proxy.ts                    next-intl routing + nonce-based CSP
scripts/qr.ts                 printable SVG + PNG QR for PUBLIC_BASE_URL
scripts/backup.ts             manual nightly maintenance run
scripts/restore-backup.ts     validated restore into DATABASE_PATH
scripts/load-smoke.ts         concurrent HTTP smoke against a running server
scripts/lighthouse.mjs        mobile Lighthouse gate (perf 90+, a11y 100)
deploy/Caddyfile              automatic HTTPS reverse proxy
deploy/barber.service         systemd unit with SIGTERM graceful shutdown
deploy/deploy.sh              build + restart on the VPS
README.md                     setup, env, Google/WhatsApp, deploy, backup/restore, barber guide
drizzle/                      generated SQL migrations
tests/
  unit/                       vitest domain/unit tests (time, DST, G1, G2, schedule, bookings, rate limit)
  e2e/                        Playwright: booking/cancel, 404, axe, fr+ar, 360px+desktop
  helpers/                    in-memory DB and multi-process booking worker
  setup.ts                    deterministic test env
```

### Schema

`services`, `hours`, `closures`, `bookings`, `reminders`, `settings` as defined in
`src/db/schema.ts`. All timestamps are UTC ISO strings. Operational columns added beyond the brief
are listed in [DECISIONS].

### Invariants

- Every active booking is unique on `start_at` (partial unique index on `status = 'confirmed'`),
  so two concurrent requests for one slot cannot both succeed.
- Overlap checks and the insert happen in one `BEGIN IMMEDIATE` transaction, so two OS processes
  serialize on the write lock before re-reading availability. Verified by a real two-process test.
- Busy intervals include the post-cut buffer: `[start, end + buffer]`.
- Booking + reminder rows are created in the same transaction; one reminder per booking.
- Shop-local wall times are converted to UTC only at the edges using `SHOP_TIMEZONE`; day
  boundaries are DST-safe (23/25-hour days tested in Europe/Paris).
- Hours/closures changes that would strand a booking are rejected with the conflicting list;
  nothing is auto-cancelled.
- Secrets come from the environment only; never logged, never committed.


## [ORPHANS & PENDING]

| Feature | Status | Blocking item |
| --- | --- | --- |
| Google Calendar sync | code complete; live sync unverified | Google service account + calendar sharing with the service account email (external) |
| WhatsApp reminders | code complete; live send/webhook unverified | WhatsApp number/token/template approval (external); manual wa.me fallback works |
| Production deployment | pending | production host and domain (external) |
| Real shop data | pending | barber's real working hours, haircut list, phone and name (external input) |

## [OUT OF SCOPE]

Recorded but not built: reading the barber's Google "busy" time to block slots; payments; client
accounts; loyalty; multi-barber; SMS; email; analytics; multi-shop.

## [DECISIONS]

Every default or choice the brief did not state, with the reason.

1. **Node runtime 24.20.0 locally, Node 26 LTS in production.** No version manager is installed on
   the build machine; the app uses only APIs available in both, and `engines` documents the range.
2. **next-intl `localePrefix: 'always'`.** With `as-needed`, an unprefixed default-locale URL is
   resolved from the locale cookie, so the "switch to French" link could stay Arabic. Explicit
   `/fr` and `/ar` URLs make the toggle deterministic; the QR root URL redirects.
3. **Weekday convention `0 = Sunday`** (JavaScript `Date.getDay()`); the UI maps to Monday-first
   labels.
4. **Extra booking columns**: `reminder_opt_in` (consent), `sync_attempts`, `sync_next_at`,
   `sync_error` (calendar backoff + dashboard failure display), `created_at`, `cancelled_at`.
5. **Extra reminder columns**: `next_attempt_at`, `sent_at` (backoff without moving `send_at`,
   one reminder per booking via unique `booking_id`).
6. **`settings` table** for dashboard-editable business rules (buffer, notice, horizon, cutoff,
   phone cap) instead of hardcoding them.
7. **`proxy.ts` instead of `middleware.ts`**: Next.js 16 renamed the convention; proxy runs on
   Node.js.
8. **Biome 2.6.11 as the single formatter and linter.** `next lint` was removed in Next 16.
9. **Config is lazy (`getConfig`) and validated at boot (`instrumentation.ts`).** This keeps
   `next build` free of secrets while still failing fast when the server starts.
10. **npm audit (M0)**: 4 moderate advisories in drizzle-kit's dev-only `@esbuild-kit` → `esbuild`
    chain. No high/critical. `npm audit fix --force` would downgrade drizzle-kit to 0.18 (breaking),
    so it is documented instead. Not shipped in the runtime bundle.
11. **Barber-created bookings bypass hours, closures, notice, horizon and the phone cap** but never
    overlap another booking. The brief only exempts notice and horizon; allowing walk-ins outside
    opening hours is a deliberate manual override, and the overlap rule is absolute.
12. **Overlap check runs before the slot-offered check** so a race loser gets `slot_taken`, not
    `invalid_slot`.
13. **Buffer semantics**: a booking occupies `[start, end]`; conflict if
    `other.start < end + buffer && other.end + buffer > start`. Consecutive cuts therefore always
    have the buffer between them in both directions.
14. **DST wall times**: nonexistent times are skipped; ambiguous fall-back times resolve
    deterministically to one occurrence. Day boundaries try midnight and fall forward for zones
    that skip midnight.
15. **Schedule guards take an injectable `now`** (defaulting to the real clock) so the conflict
    rules are deterministically testable.
16. **Booking wizard is server-rendered** and driven by query params (service → day → slot), with a
    single client component for the details form (`useActionState`) so field errors stay tied to
    fields without losing typed values. Keep client JS minimal.
17. **Password hash format is `scrypt:<salt>:<hash>`.** Next's env loader performs `$VAR`
    interpolation even on values supplied by the process environment, which corrupts
    `$`-separated hashes in production; base64 never contains `:`.
18. **Playwright uses the installed system Chrome (`channel: 'chrome'`).** The Chromium CDN
    download failed with ECONNRESET/ENOTFOUND in this environment; CI can install Playwright's
    browser instead.
19. **Arabic uses `ar-TN-u-nu-latn`** so numerals stay Western in both languages; times and phone
    numbers are wrapped in `<bdi dir="ltr">`.
20. **QR code encodes `PUBLIC_BASE_URL`** (root), which redirects to the detected/default locale.
21. **`.ics` download lives at `/[locale]/booking/[token]/calendar`** (route handler) so the only
    `api` routes remain the WhatsApp webhook and health check.
22. **Dev-only `.env.local`** holds a demo password hash (`barber-dev-pass`) and a random session
    secret; it is gitignored and never deployed.
23. **G7 is literal**: Next's `unauthorized()` renders `[locale]/unauthorized.tsx` with HTTP 401
    (`experimental.authInterrupts`). Server actions also re-check the session.
24. **Admin e2e logs in once** through a Playwright setup project and shares the sealed cookie via
    `storageState`; the wrong-password test adds one attempt, staying under the 5/15-minute limit.
25. **Destructive admin actions use `<details>` confirmation** (no client JS) and the agenda is
    today-first on mobile. Settings changed in the dashboard are stored in the `settings` table.
26. **Walk-in bookings may be created outside opening hours and past the phone cap** (decision 11);
    the overlap rule still applies absolutely.
27. **E2E database is rebuilt per run** by `scripts/prepare-e2e.ts` (migrations + idempotent seed).
28. **Calendar sync is asynchronous** through an in-process worker: the booking transaction never
    waits on Google, so G10 holds by construction. Insert/patch/delete are chosen from
    `google_event_id` and the booking status, never by creating a second event.
29. **Calendar retry policy**: 5 attempts, exponential backoff `2^attempt × 15s` capped at 1h,
    then `sync_status = failed`. The attempt counter resets on success.
30. **Calendar event content**: summary `service - client`, description with service, client name
    and phone, start/end in `SHOP_TIMEZONE`. The service account JWT is RS256-signed with
    `node:crypto`; the OAuth token is cached in memory until 60s before expiry.
31. **Instrumentation is split** (`instrumentation.ts` → `instrumentation-node.ts`) because the
    Edge bundle otherwise warns about `process.once`; the Node branch is dropped from the Edge build.
32. **E2E seeds one failed calendar sync** so the dashboard failure display (and its axe check) is
    exercised in a real browser without hitting Google.
33. **WhatsApp template body has five parameters**: client name, service, date, time, shop name.
    The approved template is external; the language is `WHATSAPP_TEMPLATE_LANG`.
34. **Reminder retry policy**: 5 attempts, backoff `2^attempt × 1 min` capped at 6h, then
    `status = failed` and the dashboard lists it. A reminder created less than 24h before the
    appointment is due immediately (its `send_at` is already in the past).
35. **Reminders exist only with consent and in Cloud API mode**; the manual mode shows tomorrow's
    appointments with prefilled `wa.me` links on the dashboard instead.
36. **Delivery is at-least-once**: a crash between Meta's success and the DB update can resend,
    but one reminder row per booking (unique `booking_id`) prevents duplicates in the queue.
37. **Webhook rejects unsigned requests** with 403 before parsing; delivery statuses are logged by
    message id and status only, never message content.
38. **Nightly maintenance** checks every 10 minutes and runs once per shop-local day after 03:00;
    a server started later that day runs it on boot (idempotent, retention prunes duplicates).
39. **Backups are named in UTC** (`barber-<ISO>.db`), the 14 newest are kept, and an existing backup
    is never overwritten (timestamped names).
40. **Anonymization happens before the backup** so backup files do not resurrect deleted PII; the
    retention cutoff is 365 days.
41. **Restore requires the service to be stopped.** The command validates SQLite integrity and the
    presence of the salon tables before copying, and removes stale `-wal`/`-shm` files.
42. **Deployment is a single Node process** under systemd behind Caddy (automatic HTTPS), with
    `SIGTERM` stopping workers after in-flight jobs finish.
43. **Playwright and Lighthouse use the installed system Chrome** (`channel: 'chrome'` /
    chrome-launcher) because the Playwright Chromium download failed in this environment; CI
    should install the pinned browser instead.

## [MILESTONES]

Verified in this session (summary lines from the actual runs):

- **M0**: `vitest`: `Test Files 2 passed (2) · Tests 11 passed (11)`; `next build`: `✓ Compiled successfully`; `biome check`: `Checked 26 files ... No fixes applied`.
- **M1**: `vitest run --coverage`: `Tests 55 passed (55)`, domain `100%` lines / `93.6%` branches. G1 is a real two-process race on one SQLite file; G2 is the slot matrix (hours, closure, past, overlap, duration, horizon, notice, DST).
- **M2**: `npx playwright test`: `12 passed (29.9s)` across fr/ar and 360px/desktop, including axe and the cancel-once/404 checks.
- **M3**: `npx playwright test`: `24 passed, 1 skipped (1.7m)` including G7's literal 401, walk-in create/move/cancel and services/closures/settings edits; `vitest`: `58 passed`.
- **M4**: `vitest run --coverage`: `68 passed | 1 skipped` (Google live smoke skipped without credentials), branches `90.74%`; `npx playwright test`: `24 passed, 1 skipped (1.0m)` with the seeded calendar failure visible on the dashboard and axe clean.
- **M5**: `vitest run --coverage`: `83 passed | 1 skipped`, branches `90.38%` (G5 restart/no-duplicate, G6 backoff→failed→dashboard, webhook signature); `npx playwright test`: `24 passed, 1 skipped (57.1s)`.
- **M6**: `npm run verify`: typecheck + `biome check` + `87 passed | 1 skipped` with branches `90.32%` + `✓ Compiled successfully` + `24 passed, 1 skipped (1.2m)`. Load smoke: `requests=100 errors=0 statuses={"200":100} p50=72ms p95=279ms`. Lighthouse mobile: `/fr/book` `performance=100 accessibility=100`, `/ar/book` `performance=99 accessibility=100`. Backup/restore commands exercised end to end.
