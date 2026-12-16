# Barber Booking

A multi-shop barber booking app. Clients scan a shop's QR code, book a haircut in French or
Tunisian Arabic, and receive a confirmation with a cancel link. The barber manages the agenda,
walk-ins, services and opening hours from a protected mobile dashboard and calls clients from the
day's list. The database is the single source of truth; there are no external notifications.

## Stack

- Node.js 26 LTS target (`engines` also allows Node 24 for local development), Next.js 16 App
  Router, React 19, TypeScript 7
- SQLite via `better-sqlite3` + Drizzle ORM, Tailwind CSS 4, `next-intl` (fr/ar)
- `iron-session` sealed cookie, Argon2id password hashing (`argon2`)
- Vitest, Playwright + axe, Biome, Lighthouse

Pinned versions and the architecture are in [PROJECT_MAP.md](./PROJECT_MAP.md).

## Setup

```bash
npm ci
cp .env.example .env.local   # then fill the values below
npm run dev
# or a fast production-like preview (recommended once you are done editing):
npm run preview
```

The database is created and migrated on boot (`src/instrumentation-node.ts`). A new shop is seeded
once with demo services, Tuesday-Saturday 09:00-18:00 hours (Monday and Sunday off) and default
business settings; the barber then adjusts everything in My shop. The home page is at
`http://localhost:3000` and the dashboard at `/fr/admin` or `/ar-TN/admin`.

Run everything the CI runs:

```bash
npm run verify   # typecheck, lint, coverage, build, e2e
npx playwright install chromium   # once, unless a system Chrome is present
```

## Environment variables

| Name | Required | Meaning |
| --- | --- | --- |
| `DATABASE_PATH` | no | SQLite file (default `.data/barber.db`) |
| `BACKUP_DIR` | no | Backup folder (default `backups`) |
| `PUBLIC_BASE_URL` | yes | Public origin encoded in the QR code |
| `SHOP_TIMEZONE` | yes | IANA zone, e.g. `Africa/Tunis` |
| `SHOP_COUNTRY_CALLING_CODE` | yes | Default country code for phone input, e.g. `+216` |
| `SHOP_PHONE` | recommended | Barber's phone, shown when online cancellation is too late |
| `SHOP_NAME` | seed | Default shop name used when the shop is first created |
| `SHOP_SLUG` | seed | Default shop slug (derived from `SHOP_NAME` when empty) |
| `INITIAL_ADMIN_EMAIL` / `INITIAL_ADMIN_PASSWORD` | seed | First barber login, created only when no users exist |
| `SUPER_ADMIN_EMAIL` / `SUPER_ADMIN_PASSWORD` | optional | Platform account that edits `paid_until` |
| `SESSION_SECRET` | yes | 32+ random characters for the sealed cookie |
| `LOG_LEVEL` | no | `error`, `warn` or `info` |

Secrets are read from the environment only. `.env*` files except `.env.example` are gitignored.

## Barber usage

- Log in at `/fr/admin` (or `/ar-TN/admin`) with the seeded barber email and password.
- **Agenda**: today's bookings, walk-ins from the Add tab, and tomorrow's call list (tap to call).
- **Prestations**: add, edit, activate or delete haircut types.
- **Horaires**: opening hours per weekday, days off. A change that would strand bookings is
  refused and the conflicting bookings are listed; nothing is cancelled automatically.
- **Réglages**: buffer, minimum notice, horizon, cancel cutoff, phone cap and slot grid.

## Deploy (VPS with persistent disk)

1. Install Node.js 26 LTS, Caddy, and create a `barber` user with `/opt/barber`.
2. Put the app in `/opt/barber`, `npm ci`, and create `/etc/barber/barber.env` with the variables
   above (mode `0600`, owned by root).
3. Copy `deploy/barber.service` to `/etc/systemd/system/`, adjust the node path, then
   `systemctl daemon-reload && systemctl enable --now barber`.
4. Copy `deploy/Caddyfile` to `/etc/caddy/Caddyfile`, set `DOMAIN`, then
   `systemctl reload caddy`. Caddy handles HTTPS automatically.
5. Deploy updates with `deploy/deploy.sh` (build + restart). `SIGTERM` stops workers gracefully.
6. Generate the QR code with `npm run qr` (writes `public/qr/booking.svg` and `.png` for
   `PUBLIC_BASE_URL/b/<SHOP_SLUG>`).

`GET /api/health` returns 200 when the database is reachable, without any personal data.

Billing is manual: a super-admin sets each shop's `paid_until` date at `/<locale>/platform`.
When it expires, clients can no longer create bookings for that shop (a neutral unavailable
message is shown); the barber keeps seeing existing bookings and can still add walk-ins.

## Backup and restore

- The in-process maintenance worker runs nightly at 03:00 shop time: it anonymizes client name and
  phone on bookings older than 12 months, then takes an **online backup** (safe while serving) and
  keeps the **14 newest** files in `BACKUP_DIR`.
- Manual backup: `npm run backup`
- Restore (tested by the unit suite):

  ```bash
  sudo systemctl stop barber
  npm run backup:restore -- backups/barber-2026-12-15T03-00-00-000Z.db
  sudo systemctl start barber
  ```

  The restore command validates SQLite integrity and the expected tables before copying, and
  removes stale `-wal`/`-shm` files.

## Privacy

Only name and phone are stored, plus the appointment. They are used to manage the booking and to
contact the client by phone. The privacy notice is at `/{fr|ar}/privacy`. Rows older than 12
months are anonymized automatically while keeping counts.

## Tests and quality

- `npm run test` / `npm run test:coverage`: domain rules, DST days, G1 two-process race,
  backup/restore.
- `npm run test:e2e`: Playwright on 360px and desktop viewports, fr and ar-TN, with axe checks.
- `npm run load-smoke -- http://localhost:3000 100 10`: concurrent smoke against a running server.
- `npm run lighthouse -- http://localhost:3000/fr/b/<slug>`: mobile Lighthouse, fails below
  performance 90 or accessibility 100.
