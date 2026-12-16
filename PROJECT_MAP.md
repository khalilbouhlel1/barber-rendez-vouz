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
| @fontsource-variable/plus-jakarta-sans / @fontsource/ibm-plex-sans-arabic | 5.3.1 (design, OFL-1.1) |
| argon2 | 0.45.3 |
| qrcode | 1.5.4 (runtime dependency for the printable QR poster) |
| @types/node | 24.19.5 |

Node.js: the product targets Node.js 26.13.x LTS. The build machine only has Node 24.20.0 and no
version manager, so `engines` is `>=24.20.0 <27` and all verification ran on 24.20.0. The deploy
instructions install Node 26 LTS.

## [SYSTEM_FLOW]

- Client flow: QR code → `PUBLIC_BASE_URL/b/<slug>` → localized booking page (service, day and
  time on one screen) → name/phone step → confirmation with cancel link → cancel page.
- Barber flow: email/password login → Today agenda, Add appointment (same slot picker), My shop
  (hours, blocked times, services/prices, QR poster, share link, settings, theme) → billing status.
- Super-admin flow: platform page lists shops and edits `paid_until` (manual billing gate).
- No external integrations: the database is the single source of truth; no notifications are sent.

Goal status is tracked in the milestone reports and in [ORPHANS & PENDING] until each goal is
covered by an automated test.

## [ARCHITECTURE]

Milestone: multi-tenant standalone (2026-12-16):

```
src/
  app/
    [locale]/layout.tsx       root layout, fr/ar-TN + RTL, fonts, header/footer, CSP nonce consumers
    [locale]/page.tsx         public home linking to the seeded shop booking page
    [locale]/b/[slug]/        public booking by shop slug (service+day+time, then details)
      actions.ts              validated server action: rate limit, honeypot, createBooking
      booking-details-form.tsx single client component (useActionState, field errors, sticky bar)
      booking/[token]/        confirmation summary + cancel page (one danger button)
    [locale]/privacy/         privacy notice fr/ar-TN
    [locale]/not-found.tsx    404 without data leaks
    [locale]/admin/           barber area (email + password login, rate limited 5/15min per IP)
      login/
      (dashboard)/            protected: 401 without a sealed session; bottom tab bar
        page.tsx              Today agenda (tap-to-call, one cancel action)
        add/                  Add appointment reusing the shared slot picker
        shop/                 My shop: links, share link, billing status, QR poster (shop/qr)
        services|hours|settings/  editable shop configuration
        actions.ts            all barber mutations (server actions, shop-scoped)
    [locale]/platform/        super-admin: shops list, paid_until editing, shop creation
    [locale]/unauthorized.tsx 401 boundary
    globals.css               Tailwind 4 theme tokens (light/dark), focus styles, motion utilities
    api/health/route.ts       DB-backed health check, no PII
  components/
    admin-tabs.tsx            Today / Add / My shop bottom tabs
    locale-switcher.tsx       FR | AR segmented toggle (cookie persisted by next-intl)
    ltr.tsx                   <bdi dir="ltr"> for phones/times inside RTL
    slot-picker.tsx           shared service/day/time picker (client flow + barber Add tab)
    ui/                       button, field, icons, sheet, toast, theme-toggle
  db/schema.ts                Drizzle SQLite schema (shops, users, services, hours, blocked_times, bookings, settings)
  domain/
    bookings.ts               slots, create/cancel/move, overlap rules, phone cap, billing gate, agenda queries
    schedule.ts               services/hours/blocked-times CRUD, settings, conflict guards, retention
    shops.ts                  shop resolution, paid gate, shop creation, boot seeding
  i18n/                       next-intl routing (fr, ar-TN), request config, navigation
  lib/
    auth.ts                   sealed session + DB users (barber/super_admin), Argon2id verification
    config.ts                 typed env config (zod), boot validation
    db.ts                     SQLite (WAL, busy_timeout), Drizzle, migrations
    format.ts                 locale-aware dates/times, Western digits in Arabic
    log.ts                    pino async transport, phone masking, error helper
    maintenance.ts            nightly anonymize + online backup + 14-day retention + restore
    password.ts               Argon2id hash/verify
    phone.ts                  E.164 normalization with the shop calling code
    rate-limit.ts             fixed-window in-memory limiter
    request.ts                client IP behind the reverse proxy
    time.ts                   shop-timezone <-> UTC conversion, DST-safe day boundaries
    worker.ts                 non-overlapping interval loop with graceful stop
  instrumentation.ts          runtime split; Edge bundle stays free of Node APIs
  instrumentation-node.ts     Node boot: config, migrations, seed/bootstrap, workers, shutdown
  messages/{fr,ar-TN}.json    translations (key parity enforced by a unit test)
  proxy.ts                    next-intl routing + nonce-based CSP
scripts/qr.ts                 printable SVG + PNG QR for PUBLIC_BASE_URL/b/<slug>
scripts/backup.ts             manual nightly maintenance run
scripts/restore-backup.ts     validated restore into DATABASE_PATH
scripts/load-smoke.ts         concurrent HTTP smoke against a running server
scripts/lighthouse.mjs        mobile Lighthouse gate (perf 90+, a11y 100)
scripts/contrast.ts           token contrast verification (WCAG AA)
deploy/Caddyfile              automatic HTTPS reverse proxy
deploy/barber.service         systemd unit with SIGTERM graceful shutdown
deploy/deploy.sh              build + restart on the VPS
README.md                     setup, env, deploy, backup/restore, barber guide
drizzle/                      SQL migrations (0000 initial, 0001 WhatsApp removal, 0002 multi-tenant)
tests/
  unit/                       vitest domain/unit tests (time, DST, G1, G2, schedule, bookings, shops, migration, rate limit)
  e2e/                        Playwright: booking/cancel, 404, axe, fr+ar-TN, 360px+desktop
  helpers/                    in-memory DB and multi-process booking worker
  setup.ts                    deterministic test env
```

### Schema

Target schema: `shops`, `users`, `services`, `hours`, `blocked_times`, `bookings`, `settings` as
defined in `src/db/schema.ts`. Every tenant row carries `shop_id`. All timestamps are UTC ISO
strings. Operational columns added beyond the brief are listed in [DECISIONS].

### Invariants

- Every query in the domain layer is scoped by `shop_id`; public pages resolve the shop by slug.
- Every active booking is unique on `(shop_id, start_at)` (partial unique index on
  `status = 'confirmed'`), so two concurrent requests for one slot cannot both succeed.
- Overlap checks and the insert happen in one `BEGIN IMMEDIATE` transaction, so two OS processes
  serialize on the write lock before re-reading availability. Verified by a real two-process test.
- Busy intervals include the post-cut buffer: `[start, end + buffer]`. Availability = working
  hours − blocked times − confirmed bookings.
- Shop-local wall times are converted to UTC only at the edges using the shop timezone; day
  boundaries are DST-safe (23/25-hour days tested in Europe/Paris).
- Hours/blocked-time changes that would strand a booking are rejected with the conflicting list;
  nothing is auto-cancelled.
- An expired `paid_until` blocks new client bookings only; the barber still sees existing bookings.
- Secrets come from the environment only; never logged, never committed.


## [ORPHANS & PENDING]

| Feature | Status | Blocking item |
| --- | --- | --- |
| ar-TN derja native-speaker review | pending | owner review of `src/messages/ar-TN.json` |
| Production deployment | pending | production host and domain (external) |
| Real shop data | pending | barber's real working hours, haircut list, prices, phone and name (external input) |

## [OUT OF SCOPE]

Recorded but not built: payments/payment gateway; client accounts; notifications or reminders of
any kind; multi-barber per shop; analytics; reviews; reading external calendars.

## [DECISIONS]

Every default or choice the brief did not state, with the reason.

1. **Node runtime 24.20.0 locally, Node 26 LTS in production.** No version manager is installed on
   the build machine; the app uses only APIs available in both, and `engines` documents the range.
2. **next-intl `localePrefix: 'always'`.** With `as-needed`, an unprefixed default-locale URL is
   resolved from the locale cookie, so the "switch to French" link could stay Arabic. Explicit
   `/fr` and `/ar` URLs make the toggle deterministic; the QR root URL redirects.
3. **Weekday convention `0 = Sunday`** (JavaScript `Date.getDay()`); the UI maps to Monday-first
   labels.
4. **Extra booking columns**: `sync_attempts`, `sync_next_at`, `sync_error` (calendar backoff +
   dashboard failure display), `created_at`, `cancelled_at`.
5. **Removed:** the former reminder columns/table (migration `0001`) after the WhatsApp scope
   change (decision 33).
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
21. **`.ics` download lives at `/[locale]/booking/[token]/calendar`** (route handler), keeping the
    `api` surface to the health check.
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
33. **Scope change (product owner, 2026-12-15): WhatsApp reminders removed.** The barber calls
    clients to confirm instead. The consent checkbox, `reminders` table, webhook, Cloud API config
    and worker were deleted (migration `0001_abnormal_bulldozer.sql`); the dashboard shows
    tomorrow's appointments with `tel:` call buttons. This supersedes the former G5/G6 and the
    template/retry/opt-in decisions (old 34-37 no longer apply).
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
44. **Only the `common` and `book` message namespaces are sent to client components.** The whole
    catalog was serialized by `NextIntlClientProvider` on every page; trimming it cut the HTML
    payload by 17-22% (e.g. `/fr/book` 26.1 KB → 20.8 KB).
45. **`npm run preview` (build + start) is the fast path.** Measured warm totals: production
    16-31 ms TTFB (13-29 ms) vs dev 140-166 ms, and dev pays 1.2-3.2 s on a route's first visit for
    on-demand compilation. `next dev` remains for editing only.
46. **Multi-tenant refactor (2026-12-16): public path is `/[locale]/b/[slug]`** to preserve the
    existing locale routing; the QR encodes `PUBLIC_BASE_URL/b/<slug>` and redirects to the
    localized URL.
47. **Working hours stay in the `hours` table scoped by `shop_id`** (adaptation to current style)
    instead of a JSON `working_hours` column on `shops`.
48. **`price` is integer dinars (nullable)**; `paid_until = null` means unpaid (client bookings blocked).
49. **Seed-on-boot**: the default shop and the first barber/super-admin users are created only when
    absent, from `SHOP_SLUG`/`SHOP_NAME`/`SHOP_TIMEZONE` and `INITIAL_ADMIN_*`/`SUPER_ADMIN_*` env
    vars. Passwords are hashed with Argon2id (`argon2` 0.45.3).
50. **External integrations removed**: Google Calendar code, worker, env vars and unused
    `googleapis` dependency deleted; the database is the single source of truth. The prior
    .ics/calendar UI is removed with it.
51. **Super-admin needs a distinct email** (one role per user row). Local dev uses
    `admin@barber.local`; production should set a real address via `SUPER_ADMIN_EMAIL`.
52. **Migration 0002** was hand-written (Drizzle's interactive rename prompts are unavailable
    non-interactively): services/bookings are altered in place so the populated database migrates
    inside the migrator's transaction, verified by `tests/unit/migration.test.ts`.
53. **Default working week (2026-12-16)**: Tuesday-Saturday 09:00-18:00; Monday and Sunday are
    days off unless the barber opens them in My shop. Shop data is seeded exactly once (marker
    setting) so deleted defaults never reappear.

## [MILESTONES]

Verified in this session (summary lines from the actual runs):

- **M0**: `vitest`: `Test Files 2 passed (2) · Tests 11 passed (11)`; `next build`: `✓ Compiled successfully`; `biome check`: `Checked 26 files ... No fixes applied`.
- **M1**: `vitest run --coverage`: `Tests 55 passed (55)`, domain `100%` lines / `93.6%` branches. G1 is a real two-process race on one SQLite file; G2 is the slot matrix (hours, closure, past, overlap, duration, horizon, notice, DST).
- **M2**: `npx playwright test`: `12 passed (29.9s)` across fr/ar and 360px/desktop, including axe and the cancel-once/404 checks.
- **M3**: `npx playwright test`: `24 passed, 1 skipped (1.7m)` including G7's literal 401, walk-in create/move/cancel and services/closures/settings edits; `vitest`: `58 passed`.
- **M4**: `vitest run --coverage`: `68 passed | 1 skipped` (Google live smoke skipped without credentials), branches `90.74%`; `npx playwright test`: `24 passed, 1 skipped (1.0m)` with the seeded calendar failure visible on the dashboard and axe clean.
- **M5**: `vitest run --coverage`: `83 passed | 1 skipped`, branches `90.38%` (G5 restart/no-duplicate, G6 backoff→failed→dashboard, webhook signature); `npx playwright test`: `24 passed, 1 skipped (57.1s)`. *(Superseded by the 2026-12-15 WhatsApp removal.)*
- **M6**: `npm run verify`: typecheck + `biome check` + `87 passed | 1 skipped` with branches `90.32%` + `✓ Compiled successfully` + `24 passed, 1 skipped (1.2m)`. Load smoke: `requests=100 errors=0 statuses={"200":100} p50=72ms p95=279ms`. Lighthouse mobile: `/fr/book` `performance=100 accessibility=100`, `/ar/book` `performance=99 accessibility=100`. Backup/restore commands exercised end to end.
- **Post-M6 (2026-12-15, WhatsApp removal)**: `vitest run --coverage`: `69 passed | 1 skipped`, branches `90.4%`; `npx playwright test`: `24 passed, 1 skipped (1.5m)`; `next build` clean; migration `0001_abnormal_bulldozer.sql` drops the reminders table and consent column.
- **Multi-tenant standalone (2026-12-16)**: unit `70 passed` with coverage `90.87%` branches / `100%` lines (incl. two-shop isolation, same-slot race, blocked times, billing gate, populated-DB migration); e2e `24 passed, 1 skipped (1.2m)` fr + ar-TN, 360px + desktop, axe clean; Lighthouse mobile `/fr/b/<slug>` and `/ar-TN/b/<slug>`: `performance=100 accessibility=100` both; contrast script `All pairs pass`; real DB migrated in place (shop `faysel-barbershop`, barber + super-admin seeded, existing bookings preserved).
