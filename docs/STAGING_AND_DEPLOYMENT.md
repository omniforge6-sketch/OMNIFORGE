# Staging, CI/CD & Production Promotion Workflow

OMNIFORGE uses Vercel Preview/Branch Deployments paired with GitHub Actions (`.github/workflows/ci-cd.yml`) to isolate staging from production without duplicating application code.

## 1. Environment Separation Rules
1. Create a dedicated Firebase project (e.g., `omniforge-staging`) for Staging with its own Authentication & Firestore database.
2. Never reuse production `FIREBASE_PRIVATE_KEY`, `OTP_HMAC_SECRET`, `SETUP_TOKEN`, or production client collections in Staging.
3. Configure Cloudinary uploads to target a separate cloud or isolated `CLOUDINARY_FOLDER=omniforge-staging`.
4. Bind all staging variables in Vercel ONLY to **Preview / Branch (`staging`)**, and bind production variables ONLY to **Production (`main`)**.

## 2. Automated Promotion Pipeline
1. Developer pushes feature changes to a branch / PR targeting `staging`.
2. `.github/workflows/ci-cd.yml` runs:
   - Strict TypeScript verification (`tsc --noEmit --noUnusedLocals --noUnusedParameters`)
   - Unit security & validation tests (`tests/security-validation.test.ts`)
   - Clean production build (`npm run build`)
   - High/Critical vulnerability audit (`npm audit --omit=dev --audit-level=high`)
3. Vercel automatically deploys the `staging` branch to a separate staging URL (`staging.<domain>` or Preview URL).
4. Post-deploy health & integration checks verify `/api/health/live`, `/api/health/ready`, and `tests/api-integration.test.ts` (when `STAGING_BASE_URL` GitHub repo variable is set).
5. Admin reviews workflows interactively on Staging.
6. Pull request merges `staging` -> `main`; Vercel deploys Production and runs `/api/health/ready` verification.

## 3. Health Check Endpoints
- `GET /api/health/live`: Zero-DB lightweight process liveness check (`200 OK`).
- `GET /api/health/ready`: Checks Firestore connectivity within 3s (`200 OK` / `503 Service Unavailable`).
- `GET /api/health/ready?deep=1`: Admin-only deep check inspecting optional SMTP & Cloudinary readiness.

## 4. Rollback & Data Safety
- Instant code rollback: Use Vercel's deployment rollback to promote the last known healthy deployment.
- Firestore schema changes are additive; deploy `firestore.rules` and `firestore.indexes.json` safely before flipping new client queries (`firebase deploy --only firestore:rules,firestore:indexes`).
- Run `npm run backup:export` and `npm run backup:verify <file>` prior to major data backfills.
