1
# Cateringzy — Neon PostgreSQL, Backend & Flutter Setup Guide

Follow these exact steps to connect your **Neon PostgreSQL** database and run the **NestJS Backend** + **Flutter App** without any conflicts or errors.

---

## 1. What You Need to Provide from Your Side

### A. Mandatory: Neon PostgreSQL Database
1. Sign in to [Neon Console](https://console.neon.tech) and create/select a project (e.g., `cateringzy`).
2. Copy **both** connection strings from **Connection Details**:
   - **Pooled connection** (ends with `-pooler...neon.tech/neondb?sslmode=require`) -> set as `DATABASE_URL`
   - **Direct connection** (uncheck "Pooled connection", ends with `.neon.tech/neondb?sslmode=require`) -> set as `DIRECT_URL`
   > **Why both?** Neon's pooler (`PgBouncer`) handles high-concurrency API traffic cleanly, while `DIRECT_URL` is required by Prisma (`prisma migrate deploy`) to run schema migrations without transaction pooling conflicts.

### B. Mandatory: JWT Secrets
Generate two random 32+ character strings (for example using PowerShell or `openssl rand -hex 32`):
- `JWT_ACCESS_SECRET`
- `JWT_REFRESH_SECRET`

### C. Optional (App works immediately without these, enable anytime)
| Service | Default Without Keys | When You Are Ready for Production |
|---|---|---|
| **SMS OTP** | `SMS_PROVIDER=console` (logs 6-digit OTP to backend console & returns `devOtpPreview` in non-prod) | Set `SMS_PROVIDER=twilio` (or `msg91`) and add `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` |
| **Push Notifications (FCM)** | In-app notifications stored in PostgreSQL work immediately | Follow Section 5 below (drop `google-services.json` into `frontend/android/app/`, `GoogleService-Info.plist` into `frontend/ios/Runner/`, and add `FIREBASE_*` keys to `backend/.env` — Gradle hooks are already wired!) |
| **Image Storage** | `STORAGE_DRIVER=local` (stores images safely in `backend/uploads/profiles`) | Set `STORAGE_DRIVER=s3` and add Cloudflare R2 / AWS S3 credentials |
| **Redis** | `REDIS_ENABLED=false` (safe in-memory fallback) | Set `REDIS_ENABLED=true` and `REDIS_URL=redis://...` (or use `docker-compose.yml`) |
| **Initial Admin Account** | Not created unless specified | Set `SEED_ADMIN_MOBILE` and `SEED_ADMIN_PASSWORD` before running `npm run prisma:seed` |

---

## 2. Backend Setup (Step-by-Step)

```powershell
cd d:\cateringzy\backend

# 1. Create your .env file from the template
Copy-Item .env.example .env
```

Edit `d:\cateringzy\backend\.env` and paste your Neon `DATABASE_URL`, `DIRECT_URL`, and `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET`.

Then run migrations and seed categories against Neon DB:

```powershell
# 2. Verify Prisma schema & generate client
npx prisma validate
npx prisma generate

# 3. Apply the SQL migration to Neon PostgreSQL
npx prisma migrate deploy

# 4. Seed Event Categories & Worker Categories (and Admin if configured in .env)
npm run prisma:seed

# 5. Start the API server
npm run start:dev
```

Verify the backend is running:
- Health Check: `http://localhost:3000/api/v1/health` (must return `"database": "ok"`)
- Swagger API Docs: `http://localhost:3000/api/docs`

---

## 3. Flutter Frontend Setup & Running

### Development (Android Emulator)
Android Emulator automatically maps `10.0.2.2` to your PC's `localhost:3000`:
```powershell
cd d:\cateringzy\frontend
flutter run
```

### Physical Android / iOS Device on Same Wi-Fi
Pass your PC's local IP address (e.g., `192.168.1.50`) via `--dart-define`:
```powershell
flutter run --dart-define=APP_ENV=development --dart-define=API_BASE_URL=http://192.168.1.50:3000/api/v1
```
Also set `PUBLIC_BASE_URL="http://192.168.1.50:3000"` in `backend/.env` so uploaded profile photos load on your phone.

### Production Release Build (HTTPS Domain)
Never hardcode localhost in production builds. Pass your HTTPS domain:
```powershell
flutter build apk --release --dart-define=APP_ENV=production --dart-define=API_BASE_URL=https://api.cateringzy.com/api/v1
```

---

## 4. Production Deployment (Docker + Nginx + HTTPS + Backups)

1. Point your API domain DNS (e.g., `api.cateringzy.com`) to your VPS/server IP.
2. Copy `backend/.env.production.example` to `backend/.env` and fill in Neon DB, JWT secrets, S3, Twilio, and FCM credentials.
3. Update `server_name` in `deploy/nginx/cateringzy.conf` to your domain.
4. Obtain SSL certificates using Certbot (Let's Encrypt) into `deploy/certbot/conf` and `deploy/certbot/www`.
5. Start the stack:
   ```bash
   docker compose up -d --build
   ```
   The container entrypoint automatically runs `npx prisma migrate deploy` before starting `node dist/main.js`.
6. Automated Neon DB Backups:
   ```bash
   chmod +x deploy/scripts/backup_neon.sh deploy/scripts/restore_neon.sh
   DIRECT_URL="postgresql://..." ./deploy/scripts/backup_neon.sh
   ```

---

## 5. Enabling Real-Device Firebase Push Notifications (FCM) Before Production Release

All code, Gradle plugins, iOS background modes, token storage, and push dispatch are already implemented. You only need to drop in your Firebase project files/keys (never shared/committed publicly):

1. **Create Firebase Project**: Go to [Firebase Console](https://console.firebase.google.com) → **Add project** (e.g., `Cateringzy`).
2. **Android Setup**:
   - Add an Android app with package name **`com.cateringzy.cateringzy`**.
   - Download `google-services.json` and place it at: `d:\cateringzy\frontend\android\app\google-services.json`.
   - *(Already wired: `android/app/build.gradle.kts` automatically applies `com.google.gms.google-services` as soon as that file exists.)*
3. **iOS Setup** (if releasing on iOS):
   - Add an iOS app with bundle ID **`com.cateringzy.cateringzy`**.
   - Download `GoogleService-Info.plist` into `d:\cateringzy\frontend\ios\Runner\GoogleService-Info.plist` (via Xcode).
   - Upload your Apple **APNs Auth Key (.p8)** in Firebase Console → Project Settings → Cloud Messaging, and enable **Push Notifications** + **Background Modes (Remote notifications)** in Xcode.
4. **Backend Service Account**:
   - In Firebase Console → **Project Settings → Service accounts → Generate new private key** (downloads a `.json` file).
   - Copy these 3 fields from that JSON into `d:\cateringzy\backend\.env` (and your production `.env`), then restart the backend:
     ```env
     FIREBASE_PROJECT_ID="your-firebase-project-id"
     FIREBASE_CLIENT_EMAIL="firebase-adminsdk-xxxx@your-project.iam.gserviceaccount.com"
     FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nYOUR_KEY_LINES\n-----END PRIVATE KEY-----\n"
     ```
   - Rebuild the release Flutter app (`flutter build apk --release ...`) and verify backend startup logs show: `Firebase Cloud Messaging initialized`.

