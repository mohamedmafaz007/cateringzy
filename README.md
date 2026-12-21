# Cateringzy — Catering Workforce Marketplace

Production-ready Flutter + NestJS + Neon PostgreSQL platform connecting **Catering Owners** and **Catering Workers**, supporting bilingual UI (English / Tamil), event staffing workflows, attendance tracking, Firebase push notifications, and **Inbound-Only WhatsApp Phone Verification** alongside **SMS OTP fallback**.

---

## Inbound-Only WhatsApp Verification (Meta Cloud API)

Instead of relying solely on outbound OTP SMS/templates, Cateringzy lets users verify phone ownership by pressing **Send** on a URL-encoded `wa.me` link containing a single-use cryptographically random **128-bit challenge** (`VERIFY <32-hex>`).

### Security & Architecture Highlights
- **Session & Phone Binding:** `POST /api/v1/auth/whatsapp/start` parses phone numbers strictly via `libphonenumber-js` (paired with `country_picker` + `phone_numbers_parser` in Flutter; never guesses country codes). Stores only SHA-256 hashes of the 128-bit challenge, separate 256-bit status polling token, and separate 256-bit pending signup session token (`expiresAt = +10m`).
- **Authenticated Polling / SSE:** `GET /api/v1/auth/whatsapp/status/:id` and `GET /api/v1/auth/whatsapp/stream/:id` require `Authorization: Bearer <statusToken>` (constant-time comparison; returns `404` otherwise) with `Cache-Control: no-store` and `Referrer-Policy: no-referrer`.
- **Signed Webhook Verification (`GET`/`POST /webhook/whatsapp`):**
  - `GET /webhook/whatsapp` validates `hub.mode=subscribe` and constant-time `hub.verify_token`, returning `hub.challenge` as `text/plain`.
  - `POST /webhook/whatsapp` enforces a 1 MB raw body limit (`413`), validates `X-Hub-Signature-256` over raw request bytes with HMAC-SHA256 + `crypto.timingSafeEqual` **before JSON parsing**, checks expected `WABA_ID` and `phone_number_id`, iterates all `entry/changes/messages`, deduplicates by `messages[].id`, and atomically marks matching unexpired challenges verified **only** when Meta provides an actual phone number (`messages[].from`) matching the intended user.
- **No BSUID / Untrusted Text Spoofing:** `messages[].user_id` (BSUID), contact cards, and numbers pasted in message text are **never** treated as the verified phone. Hidden/missing `from` or mismatched numbers leave the challenge pending and surface a safe fallback prompt to **SMS OTP** (`twilio` / `msg91` / `console`).
- **No Outbound Reply & Atomic Signup Completion:** No outbound WhatsApp reply is sent on verification. Account creation (`registerOwner` / `registerWorker`) and password reset consume the verified challenge atomically inside a PostgreSQL `$transaction` bound to the originating `sessionToken` and unique verified mobile number constraint.
- **Distributed Rate Limits & Retention:** Uses Redis atomic `MULTI/INCR/EXPIRE` (with safe in-process + PostgreSQL fallback) keyed per pending session/account, per E.164 phone, and per trusted IP (`TRUST_PROXY`), plus scheduled expiry/cleanup after `WA_RETENTION_HOURS` (default `24h`) and masked phone logging (`redactPhone`).

---

## Meta Cloud API Setup Instructions

1. Go to [Meta for Developers](https://developers.facebook.com/apps) -> **Create App** -> choose **Connect with customers through WhatsApp** -> link/create a Business Portfolio.
2. Under **WhatsApp -> Quickstart / API Setup**:
   - Note your **WhatsApp Business Account ID (`WA_WABA_ID`)**.
   - Note your business phone digits without `+` (`WA_BUSINESS_NUMBER`, e.g. `15550001111` for sandbox or your onboarded E.164 business number in production) and its **Phone Number ID (`WA_PHONE_NUMBER_ID`)**.
   - Under **App Settings -> Basic**, copy your **App Secret (`META_APP_SECRET`)** (never commit or embed in Flutter).
3. Generate a random 64-char hex webhook token for `WA_VERIFY_TOKEN`:
   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
4. Set the backend variables in Render / `backend/.env` (see [backend/.env.example](backend/.env.example)):
   ```env
   TRUST_PROXY=1
   WHATSAPP_VERIFICATION_ENABLED=true
   WA_BUSINESS_NUMBER=15550001111
   WA_WABA_ID=YOUR_WABA_ID
   WA_PHONE_NUMBER_ID=YOUR_PHONE_NUMBER_ID
   META_APP_SECRET=YOUR_META_APP_SECRET
   WA_VERIFY_TOKEN=YOUR_GENERATED_VERIFY_TOKEN
   ```
5. In **WhatsApp -> Configuration -> Webhooks**:
   - **Callback URL:** `https://YOUR-BACKEND-DOMAIN/webhook/whatsapp` (e.g. `https://cateringzy-api.onrender.com/webhook/whatsapp`, or a temporary `cloudflared tunnel --url http://localhost:3000` for local dev).
   - **Verify Token:** the exact `WA_VERIFY_TOKEN` value.
   - Click **Verify and Save**, then **Subscribe** to the **`messages`** webhook field on your **WABA**.
6. Ensure TLS (`https://`) is enforced in production and keep `SMS_PROVIDER=twilio` or `msg91` configured as your fallback channel.

---

## Cost Scope & Verification Limitations (Important)

- **Pricing & Cost Scope:** Under Meta's current WhatsApp Business Platform pricing, **user-initiated inbound messages to your business are not billed by Meta** when your server sends **no outbound reply or authentication template** (as implemented here). However, this flow is **not universally free**: you still bear hosting, Redis, Neon PostgreSQL, business phone number fees, third-party BSP fees (if any), and **fallback SMS OTP (`twilio`/`msg91`) charges** whenever users have hidden numbers or lack WhatsApp. Check Meta's live pricing/policies before production launch.
- **Privacy & BSUID Limitations:** Under WhatsApp's username / BSUID privacy model, some users' webhooks omit `messages[].from` and supply only a Business-Scoped User ID (`user_id`). Cateringzy strictly keeps such attempts `pending` and falls back to SMS OTP rather than guessing identity.
- **Security Boundaries:** Phone verification proves control of a SIM/WhatsApp account at verification time; it does **not** eliminate all fake signups, SIM farms, recycled numbers, or social-engineering fraud on its own.

---

## Running Locally & Tests

```powershell
# Backend build, Prisma migrate, & unit tests
cd d:\cateringzy\backend
npm install
npx prisma generate
npx prisma migrate deploy
npm run build
npm test

# Flutter analyze & tests
cd d:\cateringzy\frontend
flutter pub get
flutter analyze
flutter test
```

---

## Super Admin Web Portal (`admin/`)

Cateringzy includes a dedicated **single-tier `ADMIN`** Next.js (App Router) + TypeScript + Tailwind CSS web portal at `d:\cateringzy\admin`, strictly isolated from the Owner/Worker mobile APK.

### Features
- **Executive Dashboard:** Live KPIs, period growth deltas, Recharts signup/application trends, category supply vs demand balance, verification channel split, wage insights (`PER_DAY` / `PER_SHIFT` / `PER_HOUR` — stats only, no payment gateway), top cities, and attention banners.
- **Marketplace Management:** Searchable/filterable tables and deep inspectors for **Owners**, **Workers**, **Events**, **Applications**, **Attendance** (incl. overdue unmarked past events), and **Master Categories CRUD**.
- **Privacy & Auditability:** Phone numbers are masked by default in list tables; revealing full contact info calls an audited endpoint (`POST /api/v1/admin/users/:id/reveal-contact`). All destructive actions require a mandatory audit reason (`>= 3` chars).
- **Trust & Operations:** Safety Reports resolution (with optional atomic user suspension / event cancellation), redacted WhatsApp/Webhook/OTP monitoring, Notification history + targeted broadcasts with dry-run preview + 1-hour reminder sweep trigger, FCM token pruning, active Sessions & locked accounts, immutable Audit Log JSON explorer, System Health, and formula-safe CSV exports.
- **Bilingual Shell:** Optional English / Tamil (`EN / தமிழ்`) toggle in the top header.

### Bootstrapping an Admin Account
Set these environment variables when running `npx prisma db seed` (never commit real passwords):
```env
SEED_ADMIN_MOBILE=+91XXXXXXXXXX
SEED_ADMIN_PASSWORD=your-strong-password
SEED_ADMIN_EMAIL=admin@cateringzy.com
```

### Running Locally
```powershell
cd d:\cateringzy\admin
copy .env.example .env.local
# Edit .env.local -> NEXT_PUBLIC_API_BASE_URL=https://cateringzy-api.onrender.com/api/v1 (or http://localhost:3000/api/v1)
npm install
npm run dev
# Opens on http://localhost:3001
```

### Production Deployment & CORS
1. Push the repository changes so Render redeploys the backend with the expanded `/api/v1/admin/*` endpoints.
2. Deploy `admin/` on **Vercel** or **Render** (Docker using [admin/Dockerfile](admin/Dockerfile)), setting `NEXT_PUBLIC_API_BASE_URL=https://cateringzy-api.onrender.com/api/v1`.
3. Add the deployed Admin Portal origin (and `http://localhost:3001` for local dev) to **`CORS_ORIGINS`** in Render's backend environment variables.
4. For Docker Compose locally, run `docker compose --profile admin up --build -d`.
