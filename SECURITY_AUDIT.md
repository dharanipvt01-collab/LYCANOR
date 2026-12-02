# LYCANOR Security Audit and Launch Gate Report

Generated: 2026-12-02
Scope: Full Phase 1-5 codebase (`src/`, `scripts/`, `drizzle/`, `tests/`, `.github/`, legal/compliance docs).
Status definitions:
- `PASS`: Verified directly by executed command, automated test, or live server probe in this workspace.
- `FAIL`: Known failure requiring remediation before launch.
- `N/A`: Explicitly out of scope for v1.
- `NOT VERIFIED`: Requires external production hosting, managed database, S3 bucket, local scanner binary, or legal entity details not yet provisioned.

---

## 1. Secrets and Configuration

| Requirement | Status | Evidence and Notes |
| --- | --- | --- |
| No secrets in code or `.next/static` client bundles | PASS | `npm.cmd run check:bundle-secrets` (`scripts/check-bundle-secrets.ts`) passed across 88 static client assets; verified 0 server secret values, 0 `.map` files, and 0 `/ops/`, `/api/ops/`, or `LYCA_INTERNAL_SYSTEM_GUARD_V1` strings. |
| `.env` kept out of git and `.env.example` provided | PASS | `.gitignore` excludes `.env` and `.env.*` (except `!.env.example`). `git status -s` confirms zero `.env` files tracked. |
| Startup env validation and `NEXT_PUBLIC_` leak guard | PASS | `src/instrumentation.ts` runs `assertNoPublicSecretExposure` and `getEnv()` on boot. `tests/env.test.ts` (5/5 tests passed) verifies rejection of short `AUTH_SECRET`, malformed `MFA_ENCRYPTION_KEY`, wildcard `*` in `ALLOWED_ORIGINS`, `DEBUG=true` in production, and sensitive `NEXT_PUBLIC_*` exposures. |
| Full git history secret scan (`gitleaks` / `trufflehog`) | NOT VERIFIED | `gitleaks` and `trufflehog` CLI binaries are not installed on this Windows machine, and no git commits have been created locally yet. `.gitleaks.toml` and `.github/workflows/ci.yml` (`gitleaks/gitleaks-action@v2`) are configured for CI. `npx.cmd tsx scripts/scan-git-secrets.ts` scanned 142 non-ignored files with 0 secret matches. |
| Debug mode off in production and generic user errors | PASS | `src/lib/env.ts` blocks `DEBUG=true` when `NODE_ENV=production`; `src/app/error.tsx` and `src/app/global-error.tsx` show generic error messages without stack traces. |
| Detailed server logs redact passwords, tokens, and PII | PASS | `src/lib/logger.ts` redacts `password`, `token`, `secret`, `cookie`, `email`, `dob`, and related keys; verified in `tests/security-foundation.test.ts`. |

---

## 2. Authentication, Sessions, and Access Control

| Requirement | Status | Evidence and Notes |
| --- | --- | --- |
| Passwords hashed with `argon2id` | PASS | `src/lib/auth/index.ts` uses `@node-rs/argon2@2.2.2` (`algorithm: 2`, `memoryCost: 19456`, `timeCost: 2`); `tests/auth-foundation.test.ts` verified `$argon2id$` PHC hashes stored in `account`. |
| Email verification and single-use short-expiry password reset tokens | PASS | `src/lib/auth/index.ts` configures `requireEmailVerification: true`, 24h verification tokens, 30-minute (`1800`s) single-use password reset tokens with `revokeSessionsOnPasswordReset: true`; verified in `tests/auth-foundation.test.ts`. |
| No account enumeration and failure throttling | PASS | Better Auth `customSyntheticUser`, `onExistingUserSignUp`, and rate rules verified in `tests/auth-foundation.test.ts` and `tests/phase4-security-audit.test.ts`. Raw `/api/auth/sign-up/email` bypass returns `404`. |
| `HttpOnly`, `Secure` (prod), `SameSite=Lax` cookies + CSRF origin checks | PASS | `src/lib/auth/index.ts`, `src/lib/security/csrf.ts`, `src/proxy.ts`; verified in `tests/auth-foundation.test.ts` and `tests/security-foundation.test.ts` (cross-site mutation blocked with `403`). |
| Server-side authorization and IDOR prevention across all roles | PASS | `src/lib/auth/guards.ts`, `tests/phase2-core.test.ts`, `tests/uploads-security.test.ts`, `tests/lyca-v1.test.ts`, and `tests/phase4-security-audit.test.ts` (22/22 tests passed across anonymous, `student`, `mentor`, `admin` without MFA, and `admin` with MFA). |
| Admin routes: role check + MFA + audit log + non-discoverable in client code | PASS | `/ops` (`src/app/ops/page.tsx`) returns `404` to non-admins, redirects MFA-less admins to `/settings/account`, and uses pure Server Actions (`src/app/ops/actions.ts`) with zero client JS chunks referencing `/ops/` or `/api/ops/`. All `/api/ops/*` handlers enforce `requireAdminWithMfa()` and insert into `admin_audit_logs`. |

---

## 3. Input Validation, Output Sanitization, and APIs

| Requirement | Status | Evidence and Notes |
| --- | --- | --- |
| Strict schema validation (`zod` `.strict()`) rejecting unknown fields | PASS | `src/lib/security/http.ts` (`parseStrictJson`), `src/app/api/auth/signup/route.ts`, `src/app/api/intake/route.ts`, `src/app/api/lyca/chat/route.ts`, and `/api/ops/*`; unknown-field rejection tested in `tests/auth-foundation.test.ts` and `tests/lyca-v1.test.ts`. |
| Parameterized queries and SQL injection resistance | PASS | Drizzle ORM parameterized queries and bound `executeRawSql` parameters; tested with SQLi payloads across login, project detail, upload download, service enroll, and ops triage in `tests/phase4-security-audit.test.ts`. |
| XSS sanitization across every text field and no unsanitized HTML | PASS | `src/lib/security/sanitize.ts`; zero `dangerouslySetInnerHTML` in `src/`; XSS payloads stripped across signup, profile, skills, logs, posts, messages, challenges, intake, ops projects, submissions, reviews, and Lyca in `tests/phase4-security-audit.test.ts`. |
| Per-IP and per-account rate limiting across all sensitive endpoints | PASS | `src/lib/security/rate-limit.ts` atomic PostgreSQL `rate_limits` table; `429` + `Retry-After` verified for signup, login, password reset, posts, messages, uploads, intake, and Lyca (`GET` and `POST`) in `tests/phase4-security-audit.test.ts` and `tests/lyca-v1.test.ts`. |
| Explicit CORS allowlist (no wildcard `*` with credentials) | PASS | `src/lib/security/cors.ts`, `src/proxy.ts`; verified by `tests/security-foundation.test.ts` and live `scripts/probe-prod-server.ts` (`Origin: https://evil.example` -> `403`, no `Access-Control-Allow-Origin`). |
| Security headers (CSP without `unsafe-inline` in prod, HSTS, nosniff, Referrer-Policy, Permissions-Policy, `frame-ancestors 'none'`) | PASS | `next.config.ts` and `src/proxy.ts`; verified on live `next start` server by `scripts/probe-prod-server.ts`. |
| Upload allowlists, magic-byte sniffing, random keys, SSRF blocks | PASS | `src/lib/storage/index.ts` uses `file-type@22.3.0`; rejects disguised SVG/HTML/PE executables, size overflows, and private/loopback URLs (`isSafePublicHttpsUrl`), and enforces project membership on `task_submission` downloads (`tests/uploads-security.test.ts`, `tests/phase4-security-audit.test.ts`). |
| Live S3/R2 private object storage signed URLs | NOT VERIFIED | Implemented with `@aws-sdk/client-s3@3.1183.0` and `@aws-sdk/s3-request-presigner@3.1183.0` in `src/lib/storage/index.ts`; remote bucket credentials are not provisioned locally. |

---

## 4. Lyca v1 AI Security

| Requirement | Status | Evidence and Notes |
| --- | --- | --- |
| Scoped to roadmap help, concepts, and task breakdown; server-side only | PASS | `src/lib/lyca/service.ts` and `src/app/api/lyca/chat/route.ts`. |
| Per-user daily quota | PASS | Atomic PostgreSQL `lyca_daily_usage` upsert enforced before provider calls; `429` verified in `tests/lyca-v1.test.ts`. |
| Zero DB write capability by AI and system prompt never sent to client | PASS | No write tools exposed to LLM; `LYCA_INTERNAL_PROMPT_SENTINEL` absent from `.next/static` (`check:bundle-secrets`) and stripped from replies (`tests/lyca-v1.test.ts`). |
| Untrusted AI output rendered safely without raw HTML | PASS | `sanitizePlainText` strips HTML tags on server; `src/app/lyca/LycaClient.tsx` renders plain text paragraphs. |
| Live external LLM API calls (`gemini` / `openai` / `anthropic`) | NOT VERIFIED | Verified with `mock` provider and mocked OpenAI response in `tests/lyca-v1.test.ts`; live `LYCA_API_KEY` not provisioned locally. |

---

## 5. Data, Dependencies, and Infrastructure

| Requirement | Status | Evidence and Notes |
| --- | --- | --- |
| Least-privilege DB role (`scripts/db-roles.sql`), RLS (`scripts/rls.sql`), TLS config (`src/db/index.ts`) | PASS (PGlite) / NOT VERIFIED (remote PG) | RLS policies and `NOBYPASSRLS` role isolation verified on PGlite PostgreSQL 19.0 in `tests/phase4-security-audit.test.ts`. Execution against an external PostgreSQL server is not verified locally (`psql`/Docker absent). |
| Dependency audit and lockfile + Dependabot | PASS (with documented exception) | `package-lock.json` committed; `.github/dependabot.yml` configured; `npm.cmd audit --audit-level=high` exited `0` (0 high, 0 critical, 0 low; 4 moderate advisories solely in dev-only `drizzle-kit` -> `@esbuild-kit/esm-loader` -> `esbuild <=0.24.2`, not shipped in production). |
| Exposed-file check on built server | PASS | `scripts/probe-prod-server.ts` verified `404` on `/.env`, `/.env.example`, `/.git/HEAD`, `/.git/config`, `/package.json`, `/tsconfig.json`, `/next.config.ts`, `/scripts/db-roles.sql`, `/_next/static/chunks/main.js.map`, `/admin`, `/wp-admin`, `/debug`, `/ops`, and `/nonexistent-route-404`. |
| Automated backups with tested restore | NOT VERIFIED | Procedure documented in `README.md`; requires provisioned production PostgreSQL host. |

---

## 6. Privacy, Legal, Design, and Launch Gate

| Requirement | Status | Evidence and Notes |
| --- | --- | --- |
| Minimum age 18 zero-storage gate & underage purge | PASS | `src/lib/age-gate.ts`, `src/lib/auth/underage-cleanup.ts`; `tests/age-gate.test.ts` and `tests/auth-foundation.test.ts` prove 0 DB rows and 0 emails stored when under 18. |
| No behavioural tracking, consent notice, export, deletion, 72h breach runbook | PASS | Better Auth telemetry disabled (`telemetry: { enabled: false }`); `docs/BREACH_RESPONSE.md`; export/deletion verified in `tests/phase2-core.test.ts`. |
| Privacy Policy (`/privacy`), Terms (`/terms`), India governing law, README lawyer notice | PASS | `src/app/privacy/page.tsx`, `src/app/terms/page.tsx`, `README.md`. `[PLACEHOLDER]` fields require legal entity values and lawyer review prior to launch. |
| Design rules (tokens, warm neutral + `#0F5E4E`, 6-8px radius, no pill buttons/purple gradients/emojis/em dashes/banned words) | PASS | `src/styles/tokens.css`; codebase scan confirmed 0 em dashes across all `.ts`, `.tsx`, `.css`, `.md`, `.sql` files. |
| Favicon/app icons, clean metadata, custom 404/500, `robots.txt`, `sitemap.xml`, OG tags, footer & signup legal links | PASS | Verified across 7 public routes on live `next start` server by `scripts/probe-prod-server.ts` (`200` on `/favicon.ico`, `/icon.svg`, `/apple-icon.png`, `/manifest.webmanifest`, `/robots.txt`, `/sitemap.xml`; custom `404`; zero `generator` tag, zero `Made with AI`, zero `Create Next App`). Run `npm run launch:check -- --strict` with `TARGET_URL` on production deployment. |
| Custom domain with HTTPS & redirects | NOT VERIFIED | Requires DNS and hosting platform deployment. |
| Production env vars set only in host | NOT VERIFIED | Requires hosting platform configuration. |
| Hosted error monitoring without PII | NOT VERIFIED | Local redacting structured logger (`src/lib/logger.ts`) verified; external log sink/error monitor not yet connected. |
| Published live contact address for privacy questions | NOT VERIFIED | `[PLACEHOLDER: PRIVACY CONTACT EMAIL]` and `[PLACEHOLDER: GRIEVANCE EMAIL]` in `src/app/privacy/page.tsx` must be replaced prior to launch. |
