# LYCANOR

Tagline: Learn. Prove. Work. Grow.

LYCANOR is an agency-first platform where companies submit projects, Lycanor staff scope and split the work into tasks, assign vetted student teams, review every deliverable, and report progress to clients through staff-approved email digests.

## Legal Review Notice (Required Before Launch)

**IMPORTANT:** A qualified lawyer must review the following before production launch:
1. Privacy Policy (`/privacy`)
2. Terms and Conditions (`/terms`)
3. Student project agreement
4. Client and student IP assignment clauses

Replace every `[PLACEHOLDER]` marker in the legal pages (entity name, registered address, contact email, and India grievance email) with verified company details before going live.

## Local Development Setup

1. Install Node.js 22+ and PostgreSQL 16+ (or use a managed PostgreSQL instance).
2. Copy `.env.example` to `.env` and populate required secrets:
   - Generate `AUTH_SECRET` (`openssl rand -hex 32`)
   - Generate `MFA_ENCRYPTION_KEY` (`openssl rand -hex 32`)
   - Set `DATABASE_URL` (least-privilege `lycanor_app` role) and `DATABASE_ADMIN_URL` (migration role)
3. Initialize PostgreSQL roles and schema migrations:
   - Run `scripts/db-roles.sql` as database admin to create the least-privilege `lycanor_app` role.
   - Apply SQL migrations (`npm run db:migrate`).
4. Install dependencies (`npm ci` or `npm install`) and start the dev server (`npm run dev`).

## Verification Commands

- `npm run lint`: Run ESLint
- `npm run typecheck`: Run TypeScript strict typecheck
- `npm run test`: Run automated unit, security, and integration tests
- `npm run build`: Build production bundle and check for exposed server secrets in client bundles
- `npm run security:check`: Check env exposure, run `npm audit`, and verify git history secrets

## Database Backup and Restore Verification

Automated daily encrypted PostgreSQL backups must be configured on the database host with tested restores prior to launch:

```bash
# Backup (run outside git repo in secure backup storage)
pg_dump "$DATABASE_ADMIN_URL" --format=custom --no-owner --no-acl -f lycanor_backup.dump

# Restore to an isolated verification database
pg_restore --clean --if-exists --no-owner --no-acl -d "$RESTORE_TEST_DATABASE_URL" lycanor_backup.dump
```

Record the latest verified restore date and row-count comparison in `SECURITY_AUDIT.md` before launch.

## Breach Response and Retention

See [docs/BREACH_RESPONSE.md](docs/BREACH_RESPONSE.md) for the 72-hour breach reporting procedure and personal data retention rules.
