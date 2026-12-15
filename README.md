# Barber Booking

A one-chair barber booking app. Clients scan a QR code, book a haircut in French or Arabic
(RTL), and receive a confirmation with a cancel link and an `.ics` download. The barber manages the
agenda, walk-ins, services, opening hours and days off from a protected mobile dashboard. Bookings
are mirrored into the barber's Google Calendar and clients can get a WhatsApp reminder 24 hours
before the appointment.

## Stack

- Node.js 26 LTS target (`engines` also allows Node 24 for local development), Next.js 16 App
  Router, React 19, TypeScript 7
- SQLite via `better-sqlite3` + Drizzle ORM, Tailwind CSS 4, `next-intl` (fr/ar)
- `iron-session` sealed cookie, scrypt password hashing (`node:crypto`)
- Google Calendar v3 and WhatsApp Cloud API through plain `fetch` (no vendor SDKs)
- Vitest, Playwright + axe, Biome, Lighthouse

Pinned versions and the architecture are in [PROJECT_MAP.md](./PROJECT_MAP.md).

## Setup

```bash
npm ci
cp .env.example .env.local   # then fill the values below
npm run hash-password -- "a-strong-password"   # put the output in ADMIN_PASSWORD_HASH
npm run dev
```

The database is created and migrated on boot (`src/instrumentation-node.ts`), with demo services,
Monday-Saturday 09:00-19:00 hours and default business settings seeded only when empty. The home
page is at `http://localhost:3000` and the dashboard at `/fr/admin` or `/ar/admin`.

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
| `SHOP_NAME` | yes | Shop name in the UI and WhatsApp message |
| `ADMIN_PASSWORD_HASH` | yes | `scrypt:<salt>:<hash>` from `npm run hash-password` |
| `SESSION_SECRET` | yes | 32+ random characters for the sealed cookie |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | for Calendar | Service-account JSON as one line |
| `GOOGLE_CALENDAR_ID` | for Calendar | Calendar shared with the service account |
| `WHATSAPP_TOKEN` | for WhatsApp | Cloud API access token |
| `WHATSAPP_PHONE_NUMBER_ID` | for WhatsApp | Sender phone number id |
| `WHATSAPP_TEMPLATE_NAME` | for WhatsApp | Approved utility template (default `appointment_reminder`) |
| `WHATSAPP_TEMPLATE_LANG` | for WhatsApp | Template language code (default `fr`) |
| `WHATSAPP_APP_SECRET` | for webhook | Meta app secret used to verify signatures |
| `WHATSAPP_VERIFY_TOKEN` | for webhook | Random token configured in the Meta webhook |
| `LOG_LEVEL` | no | `error`, `warn` or `info` |

Secrets are read from the environment only. `.env*` files except `.env.example` are gitignored.

## Google Calendar

1. In Google Cloud, create a project, enable the **Google Calendar API**, create a **service
   account** and download a JSON key.
2. Put the JSON (one line) in `GOOGLE_SERVICE_ACCOUNT_JSON` and keep the key file offline.
3. In Google Calendar, open the barber calendar → **Settings and sharing** → **Share with specific
   people** → add the service account email (`client_email` in the JSON) with **Make changes to
   events**.
4. Set `GOOGLE_CALENDAR_ID` (the calendar's ID from its settings; the barber's email works for the
   primary calendar).

Without these variables, bookings still work and the calendar column shows "non configuré".
Calendar failures are retried with exponential backoff and listed on the dashboard.

## WhatsApp

1. Create a Meta app with the WhatsApp product and a business phone number.
2. Create a **utility** template with five body parameters, in this order:
   `{{1}}` client name, `{{2}}` service, `{{3}}` date, `{{4}}` time, `{{5}}` shop name.
   Wait for approval.
3. Set `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE_NAME`,
   `WHATSAPP_TEMPLATE_LANG`, `WHATSAPP_APP_SECRET` and `WHATSAPP_VERIFY_TOKEN`.
4. In the Meta webhook settings use `https://<your-domain>/api/whatsapp/webhook`, subscribe to the
   `messages` field and enter the same verify token. Unsigned calls are rejected.

Without `WHATSAPP_TOKEN`, the app runs in **manual mode**: the dashboard lists tomorrow's
appointments with prefilled `wa.me` links.

## Barber usage

- Log in at `/fr/admin` (or `/ar/admin`) with the password whose hash is in `ADMIN_PASSWORD_HASH`.
- **Agenda**: today's bookings, a large "add client" form for walk-ins, move and cancel with a
  confirmation step, calendar/reminder failures, and the manual WhatsApp list.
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
6. Generate the QR code with `npm run qr` (writes `public/qr/booking.svg` and `.png` from
   `PUBLIC_BASE_URL`).

`GET /api/health` returns 200 when the database is reachable, without any personal data.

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

Only name and phone are stored, plus the appointment. They are used to manage the booking and,
with explicit consent, to send a WhatsApp reminder. The privacy notice is at `/{fr|ar}/privacy`.
Rows older than 12 months are anonymized automatically while keeping counts.

## Tests and quality

- `npm run test` / `npm run test:coverage`: domain rules, DST days, G1 two-process race, reminders,
  calendar mocks, webhook signatures, backup/restore.
- `npm run test:e2e`: Playwright on 360px and desktop viewports, fr and ar, with axe checks.
- Live Google Calendar smoke test runs only when `GOOGLE_SERVICE_ACCOUNT_JSON` and
  `GOOGLE_CALENDAR_ID` are present.
- `npm run load-smoke -- http://localhost:3000 100 10`: concurrent smoke against a running server.
- `npm run lighthouse -- http://localhost:3000/fr/book`: mobile Lighthouse, fails below
  performance 90 or accessibility 100.
