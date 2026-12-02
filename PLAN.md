# LYCANOR Engineering and Security Plan (Phase 0)

Tagline: Learn. Prove. Work. Grow.

## 1. Product Scope and Boundaries

LYCANOR is an agency-first platform. Companies submit project requests to Lycanor. Lycanor staff scope the work, divide it into milestones and tasks, assign vetted student teams, review every deliverable, and deliver progress to the client via staff-approved email digests. Students work under Lycanor, not directly for clients. AI may recommend team matches, while humans always make the final decision.

### Roles
- `student`: follows roadmaps, logs daily learning, publishes posts, participates in challenges, works on assigned Lycanor Projects, uses Lyca within daily quota.
- `mentor` (mentor/reviewer): reviews task submissions, writes reviewer feedback, verifies student skills.
- `admin` (Lycanor staff): triages client requests, scopes and creates Lycanor Projects, selects teams, assigns reviewers, manages services/roadmaps/challenges, moderates posts, approves and sends client email digests, records payout statuses, accesses audit logs.
- Clients: no login in v1. Submit projects via public intake form and receive staff-approved email digests.

### MVP Tabs (Five Tabs)
1. **Home (`/home`)**: notifications, direct/project messages, today's roadmap task, roadmap percent complete, Lycanor activity feed.
2. **Post (`/post`)**: student posts about enrolled services, projects, and skills developed; report button, admin removal, per-user/IP post rate limit.
3. **Services (`/services`, `/services/[slug]`)**: catalog of Lycanor services (initial seed/admin-managed: Full-Stack Web, MERN, Video Editing, Content Creation, plus admin additions), detail view, and student enroll or client project request action.
4. **Profile (`/profile`)**: photo, bio/details, skills labelled `Verified` or `Self-declared`, main roadmap, daily achievements, daily learning input log, final project with explanation video, and study competitions/challenges.
5. **Lycanor Project (`/projects`, `/projects/[id]`)**: students see only projects they are assigned to, plus a read-only showcase of completed projects that have written client permission. Includes requirements, milestones, team, tasks, submissions, reviewer feedback, and status. Never exposes client names or private project details without written client permission.

### Out of Scope for v1
- Client accounts and client portal login
- Open freelancer marketplace
- In-app payments or escrow (only payout status tracking: `pending`, `approved`, `paid`)
- Jobs board
- Sponsored competitions
- Native mobile applications

---

## 2. System Architecture

### Core Stack
- **Framework**: Next.js (App Router) with TypeScript (`strict: true`).
- **Database**: PostgreSQL with parameterized ORM queries (Drizzle ORM + `pg` driver) and PostgreSQL Row-Level Security (RLS) policies on sensitive tables, accessed via a least-privilege application database role.
- **Validation**: `zod` schemas with `.strict()` (reject unknown fields) on all route params, query strings, request bodies, and environment variables.
- **Authentication & Sessions**: Maintained library-backed auth (evaluating `better-auth` vs `auth.js` + `argon2` + `otplib` against the npm registry at Phase 1 start; exact versions pinned in `package.json` and `package-lock.json` after verification). Passwords hashed with `argon2id`. Sessions stored in PostgreSQL and referenced via `HttpOnly`, `Secure`, `SameSite=Lax` cookies.
- **Admin Security**: Server-side role check + mandatory TOTP MFA (`admin` cannot access `/ops` or `/api/ops/*` without verified MFA), non-discoverable admin route path excluded from public client bundles, and immutable `admin_audit_logs`.
- **Sanitization & Output Encoding**: Strict markdown/rich-text allowlist sanitization (e.g., `rehype-sanitize` / `sanitize-html`) on all user-generated text and Lyca AI responses. Zero raw HTML injection.
- **Rate Limiting & CSRF**: Atomic PostgreSQL-backed per-IP and per-account rate limiting on signup, login, password reset, MFA verification, posting, messaging, uploads, client intake, and Lyca endpoints. CSRF mitigation via `SameSite=Lax` cookies plus strict `Origin`/`Referer` verification on state-changing requests.
- **Private Object Storage**: S3-compatible private bucket (e.g., Cloudflare R2 or AWS S3; local private storage adapter in development only, blocked in production) with short-lived signed URLs, magic-byte sniffing, MIME/size allowlists, and randomized UUID object keys.
- **Bot Protection & Email**: Turnstile verification on public client intake and auth endpoints; transactional email adapter (SMTP/Resend) for verification, password resets, admin intake alerts, and staff-approved client digests.
- **Lyca v1**: Server-only route (`/api/lyca/chat`) calling an external LLM API using a server-only key, strict server-side system prompt (never sent to client), read-only sanitized user roadmap/task context, zero DB write capability, per-user daily quota enforced in PostgreSQL.
- **Design System**: Single `tokens.css` file defining warm neutral background (`#FAF8F5`), muted surface (`#F2EFE9`), near-black text (`#161614`), muted text (`#52504B`), single forest-green accent (`#0F5E4E`, hover `#0B473B`), border (`#E2DDD5`), error (`#B42318`), 4px/8px spacing scale, 6px to 8px corner radius, Lucide SVG icons, 150ms to 200ms functional transitions respecting `prefers-reduced-motion`. Zero purple gradients, pill buttons, emoji icons, or em dashes.

### Security Architecture Controls
- **Environment Validation**: Startup validation module (`src/lib/env.ts`) fails fast if required secrets are missing and runs a build-time check verifying no server secret is prefixed with `NEXT_PUBLIC_`.
- **Headers & CORS**: Configured in `next.config` and `middleware.ts` (`Content-Security-Policy` without script `unsafe-inline`, `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `frame-ancestors 'none'`). Explicit origin allowlist, never wildcard `*` with credentials.
- **Error Handling & Logging**: Generic error messages returned to clients (`debug` off in production). Server logs emit structured JSON with automatic redaction of passwords, tokens, emails, and personal data.
- **SSRF Prevention**: No arbitrary server-side URL fetching from user-supplied URLs. Any allowed outbound integration uses hardcoded provider endpoints.

---

## 3. Data Model (PostgreSQL)

### Identity, Auth, and Compliance
- `users`: `id (uuid PK)`, `email (text unique)`, `email_verified_at (timestamptz)`, `password_hash (text)`, `role (enum: student | mentor | admin)`, `status (enum: active | suspended_underage | suspended | deleted)`, `mfa_enabled (boolean)`, `mfa_secret_encrypted (text)`, `age_verified_at (timestamptz)`, `consent_accepted_at (timestamptz)`, `consent_version (text)`, `created_at`, `updated_at`, `deleted_at`.
  - Under-18 gate: Date of birth is validated in memory prior to any database write. If age < 18, signup is rejected immediately and neither DOB nor email is stored.
- `sessions`: `id (uuid PK)`, `user_id (FK -> users.id ON DELETE CASCADE)`, `token_hash (text unique)`, `mfa_verified_at (timestamptz)`, `expires_at`, `ip_hash`, `created_at`.
- `email_verification_tokens`: `id`, `user_id (FK)`, `token_hash (unique)`, `expires_at`, `used_at`, `created_at`.
- `password_reset_tokens`: `id`, `user_id (FK)`, `token_hash (unique)`, `expires_at`, `used_at`, `created_at`.
- `mfa_recovery_codes`: `id`, `user_id (FK)`, `code_hash`, `used_at`.

### Profiles, Skills, Roadmaps, and Challenges
- `profiles`: `user_id (PK, FK -> users.id ON DELETE CASCADE)`, `display_name`, `headline`, `bio`, `avatar_file_id (FK -> uploaded_files.id nullable)`, `primary_service_id (FK -> services.id nullable)`, `final_project_title`, `final_project_summary`, `final_project_video_id (FK -> uploaded_files.id nullable)`, `updated_at`.
- `skills`: `id (uuid PK)`, `slug (unique)`, `name`, `category`.
- `user_skills`: `id`, `user_id (FK)`, `skill_id (FK)`, `verification_status (enum: self_declared | verified)`, `verified_by (FK -> users.id nullable)`, `verified_at`, `evidence_note`, unique `(user_id, skill_id)`.
- `roadmaps`: `id (uuid PK)`, `slug (unique)`, `title`, `description`, `service_id (FK nullable)`, `is_published (boolean)`, `created_at`.
- `roadmap_steps`: `id (uuid PK)`, `roadmap_id (FK)`, `order_index (int)`, `title`, `description`, `estimated_minutes (int)`.
- `user_roadmap_progress`: `id`, `user_id (FK)`, `roadmap_id (FK)`, `step_id (FK)`, `status (enum: pending | in_progress | completed)`, `completed_at`, unique `(user_id, step_id)`.
- `daily_learning_logs`: `id`, `user_id (FK)`, `log_date (date)`, `learning_input`, `achievement_note`, `minutes_spent (int)`, `created_at`.
- `challenges`: `id (uuid PK)`, `title`, `description`, `skill_id (FK nullable)`, `starts_at`, `ends_at`, `status (enum: upcoming | active | completed)`, `created_by (FK)`.
- `challenge_entries`: `id`, `challenge_id (FK)`, `user_id (FK)`, `submission_summary`, `score (int nullable)`, `reviewed_by (FK nullable)`, `submitted_at`, unique `(challenge_id, user_id)`.

### Services and Posts
- `services`: `id (uuid PK)`, `slug (unique)`, `title`, `summary`, `description`, `deliverables`, `is_active (boolean)`, `created_by (FK)`, `created_at`, `updated_at`.
- `service_enrollments`: `id`, `service_id (FK)`, `user_id (FK)`, `status (enum: enrolled | completed | withdrawn)`, `created_at`, unique `(service_id, user_id)`.
- `posts`: `id (uuid PK)`, `author_id (FK)`, `service_id (FK nullable)`, `title`, `body`, `skills_summary (text[])`, `project_label`, `status (enum: published | removed_by_admin | deleted_by_author)`, `removed_reason`, `removed_by (FK nullable)`, `created_at`, `updated_at`.
- `post_reports`: `id`, `post_id (FK)`, `reporter_id (FK)`, `reason`, `status (enum: open | reviewed | dismissed)`, `reviewed_by (FK nullable)`, `created_at`, unique `(post_id, reporter_id)`.

### Client Intake, Lycanor Projects, Deliverables, Digests, and Payouts
- `client_requests`: `id (uuid PK)`, `title`, `description`, `skills_needed (text[])`, `budget_range`, `deadline (date)`, `contact_name`, `contact_email`, `status (enum: new | needs_details | accepted | rejected)`, `triage_notes`, `triaged_by (FK nullable)`, `triaged_at`, `created_at`.
- `lycanor_projects`: `id (uuid PK)`, `client_request_id (FK nullable)`, `title`, `scope_summary`, `requirements`, `status (enum: scoping | active | in_review | completed | archived)`, `is_showcase_public (boolean default false)`, `client_permission_written (boolean default false)`, `client_permission_ref`, `public_summary`, `created_by (FK)`, `created_at`, `updated_at`.
- `project_members`: `id`, `project_id (FK)`, `user_id (FK)`, `member_role (enum: student | reviewer)`, `ai_recommended (boolean default false)`, `payout_status (enum: pending | approved | paid)`, `payout_updated_by (FK nullable)`, `payout_updated_at`, `assigned_by (FK)`, `assigned_at`, unique `(project_id, user_id)`.
- `project_milestones`: `id`, `project_id (FK)`, `title`, `description`, `due_date`, `status (enum: pending | in_progress | completed)`, `order_index`.
- `project_tasks`: `id`, `project_id (FK)`, `milestone_id (FK nullable)`, `assignee_id (FK nullable)`, `title`, `description`, `status (enum: todo | in_progress | submitted | approved | changes_requested)`, `created_at`, `updated_at`.
- `task_submissions`: `id`, `task_id (FK)`, `submitted_by (FK)`, `summary`, `artifact_file_id (FK -> uploaded_files.id nullable)`, `created_at`.
- `submission_reviews`: `id`, `submission_id (FK)`, `reviewer_id (FK)`, `decision (enum: approved | changes_requested)`, `feedback`, `created_at`.
- `client_digests`: `id`, `project_id (FK)`, `subject`, `body`, `status (enum: draft | approved | sent)`, `drafted_by (FK)`, `approved_by (FK nullable)`, `approved_at`, `sent_at`, `created_at`.

### Messaging, Notifications, Activity, Lyca, Uploads, and Audit
- `notifications`: `id`, `user_id (FK)`, `type`, `title`, `body`, `link_path`, `read_at`, `created_at`.
- `messages`: `id`, `sender_id (FK)`, `recipient_id (FK)`, `project_id (FK nullable)`, `body`, `read_at`, `created_at`.
- `activity_events`: `id`, `actor_id (FK nullable)`, `event_type`, `summary`, `visibility (enum: global | project)`, `project_id (FK nullable)`, `created_at`.
- `lyca_messages`: `id`, `user_id (FK)`, `role (enum: user | assistant)`, `topic_type (enum: roadmap | concept | task_breakdown)`, `content`, `created_at`.
- `lyca_daily_usage`: `user_id (FK)`, `usage_date (date)`, `request_count (int)`, primary key `(user_id, usage_date)`.
- `uploaded_files`: `id (uuid PK)`, `owner_id (FK)`, `storage_key (unique)`, `mime_type`, `size_bytes`, `purpose (enum: avatar | final_video | task_submission)`, `created_at`.
- `rate_limits`: `key (text PK)`, `window_start (timestamptz)`, `count (int)`.
- `admin_audit_logs`: `id (uuid PK)`, `actor_id (FK)`, `action`, `target_type`, `target_id`, `metadata (jsonb)`, `ip_hash`, `created_at`.

---

## 4. Route Map

### Public Web Pages
- `/` : Landing page (one-sentence hero, primary CTA, active services summary, permitted completed project showcase if any, link to request a project)
- `/services` : Lycanor services catalog
- `/services/[slug]` : Service detail page (enroll for students, request project link for companies)
- `/request-project` : Public client project intake form
- `/login` : Sign-in page
- `/signup` : Sign-up page with 18+ DOB gate and plain-language consent notice
- `/verify-email` : Email verification landing page
- `/forgot-password` and `/reset-password` : Password recovery flow
- `/privacy` : Privacy Policy (India governing law, `[PLACEHOLDER]` entity/address/grievance email)
- `/terms` : Terms and Conditions (India governing law, IP ownership, client confidentiality, user content licence)
- `/robots.txt`, `/sitemap.xml`, custom `not-found.tsx` (404), custom `error.tsx` / `global-error.tsx` (500)

### Authenticated App Pages (Five MVP Tabs + Account)
- `/home` : Tab 1 (notifications, messages, today's roadmap task, roadmap % complete, activity feed)
- `/post` : Tab 2 (enrolled services, student projects/skills posts, create post, report post)
- `/services` and `/services/[slug]` : Tab 3 (catalog, detail, enroll action)
- `/profile` and `/profile/[id]` : Tab 4 (profile photo, verified/self-declared skills, main roadmap, daily achievements & learning log, final project + explanation video, challenges)
- `/projects` and `/projects/[id]` : Tab 5 (only projects the user is assigned to, plus read-only permitted completed showcase)
- `/lyca` : Lyca v1 assistant view (roadmap help, concept explanation, task breakdown)
- `/settings/account` : MFA enrollment/management, data export download, account deletion

### Restricted Staff / Reviewer Routes
- `/reviewer` : Mentor/Reviewer dashboard (assigned projects, submission review queue, skill verification)
- `/ops` (server-gated; not linked in student/public client navigation) : Admin console (client request triage, project scoping & creation, team selection with optional AI match suggestions, reviewer assignment, digest approval/send, payout status tracking, services/roadmaps/challenges management, post moderation, audit log view)

### API Endpoints (`/api/*`)
- `/api/health` : DB connectivity check
- `/api/auth/*` : `signup`, `login`, `logout`, `verify-email`, `forgot-password`, `reset-password`, `mfa/setup`, `mfa/verify`
- `/api/account/export`, `/api/account/delete`
- `/api/home`, `/api/notifications`, `/api/messages`
- `/api/posts`, `/api/posts/[id]/report`
- `/api/services`, `/api/services/[slug]/enroll`
- `/api/profile`, `/api/profile/skills`, `/api/profile/logs`, `/api/profile/roadmap`
- `/api/challenges`, `/api/challenges/[id]/submit`
- `/api/projects`, `/api/projects/[id]`, `/api/projects/[id]/tasks/[taskId]/submit`
- `/api/reviewer/submissions/[id]/review`, `/api/reviewer/skills/[id]/verify`
- `/api/intake` : Public client project request submission
- `/api/uploads` and `/api/uploads/[id]/url` : Upload validation and signed URL issuance
- `/api/ops/*` : Admin-only + MFA-verified endpoints (requests, projects, team-recommendations, team, digests, payouts, services, roadmaps, challenges, moderation, audit-logs)
- `/api/lyca/chat` : Server-side Lyca v1 endpoint

---

## 5. Phased Delivery Plan

- **Phase 0**: `PLAN.md`, architecture, schema, route map, risks, assumptions.
- **Phase 1 (Foundation)**: Next.js + TypeScript scaffold, design tokens, env validation & client-leak check, PostgreSQL + Drizzle schema + least-privilege user + RLS migrations, auth (`argon2id`, sessions, email verification, password reset, MFA), 18+ age gate, security headers, CORS, rate limiting, CI workflow (lint, typecheck, test, build, `npm audit`, `gitleaks` git history scan), `docs/BREACH_RESPONSE.md`, `README.md` legal review notice.
- **Phase 2 (Core Product)**: Profile & Roadmap, Home, Services, Post (+ reporting/moderation), Lycanor Project (+ showcase rules & reviewer workflow), Public Client Intake form, Admin Console (+ AI recommendation preview with human decision, digests, payout status), Privacy & Terms pages, Account export & deletion.
- **Phase 3 (Lyca v1)**: Server-side Lyca chat endpoint, strict prompt isolation, per-user daily quota, read-only context injection, sanitized markdown output, dedicated tests.
- **Phase 4 (Security Audit & Fix Pass)**: Full git history secret scan (`gitleaks`), `npm audit`, exposed-file scan on production build, automated cross-role authorization & IDOR suite, under-18 zero-storage test, CORS disallowed-origin test, header scan, rate-limit tests, XSS & SQLi tests, upload abuse tests. Produce `SECURITY_AUDIT.md` with evidence for every item.
- **Phase 5 (Launch Gate)**: Custom domain/HTTPS check, favicon/app icons, metadata cleanup (`robots.txt`, `sitemap.xml`, Open Graph), custom 404/500, production env/debug verification, backup restore verification, error monitoring check, final launch readiness checklist.

---

## 6. Risks and Mitigations

1. **Local Toolchain Gaps Observed**: `node v26.13.0`, `npm.cmd 11.20.0`, and `git 2.56.0` are installed, while `psql`, `docker`, `gitleaks`, and `trufflehog` are not currently on `PATH`, and PowerShell blocks `.ps1` npm scripts.
   - *Mitigation*: Run `npm.cmd`/`npx.cmd`, establish PostgreSQL connectivity (local install or managed Postgres), install `gitleaks` locally and in CI, and verify native module compatibility (e.g., `argon2`) on Node v26 before locking dependencies.
2. **IDOR and Privilege Escalation Across Roles**: Students or unauthorized users accessing non-assigned projects, private client details, or admin endpoints.
   - *Mitigation*: Enforce authorization in every server data-access helper and API handler (never only in UI), enable PostgreSQL RLS, isolate admin routes/modules from client bundles, and verify with automated cross-role IDOR tests in Phase 4.
3. **Under-18 Data Leakage**: Storing blocked minor's DOB or email in logs, analytics, or DB tables.
   - *Mitigation*: Perform DOB validation in memory before DB writes or structured logging; explicitly omit DOB/email from error logs; test zero-row persistence in Phase 1 and Phase 4.
4. **AI Prompt Injection / XSS / Quota Bypass in Lyca**: Untrusted LLM output or user prompt causing HTML injection or DB mutation.
   - *Mitigation*: Zero DB write tools in Lyca, server-side-only system prompt, atomic PostgreSQL daily quota check, strict markdown sanitization without raw HTML.
5. **File Upload & SSRF Abuse**: Malicious file uploads (HTML/SVG/executable payloads) or SSRF via project/video links.
   - *Mitigation*: Allowlist non-executable MIME types (`image/jpeg`, `image/png`, `image/webp`, `video/mp4`, `video/webm`, `application/pdf`), verify magic bytes, store in private bucket with randomized keys and signed download URLs, and perform zero server-side fetches of user-provided URLs.

---

## 7. Assumptions and Clarifying Questions

### Assumptions
1. **Stack & Package Manager**: We will use Next.js (App Router), TypeScript, PostgreSQL, Drizzle ORM, and `npm.cmd` with a committed `package-lock.json` and pinned dependency versions verified against the npm registry at Phase 1 start.
2. **Infrastructure Adapters**: Development and automated tests will support local/test-safe adapters (PostgreSQL connection via `DATABASE_URL`, local or S3-compatible private file storage, console/test-sink email transport, mockable LLM transport for CI tests) configured strictly via environment variables so production uses managed Postgres, S3/R2 private storage, transactional email, Turnstile, and a live LLM provider.
3. **Admin Path & MFA**: Admin console lives at `/ops` (and `/api/ops/*`), omitted from public navigation and client code, protected by server-side `admin` role + mandatory TOTP MFA.
4. **Minimal Data on Age Gate**: At sign-up, date of birth is validated to confirm age >= 18; blocked minors are rejected with a plain message and zero persistence. For verified 18+ users, we store `age_verified_at` (and do not retain raw DOB unless you explicitly require storing it for re-checks).
5. **Legal Placeholders**: Privacy Policy and Terms & Conditions will use `[PLACEHOLDER]` markers for legal entity name, registered address, contact email, and India grievance officer email, with a prominent README reminder for lawyer review prior to launch.

### Non-Blocking Questions (Optional before saying "go")
1. Do you already have a PostgreSQL database (local install or managed provider such as Neon/Supabase/RDS) ready for Phase 1, or should Phase 1 target a local PostgreSQL setup?
2. Which LLM provider do you plan to use for Lyca v1 (e.g., Gemini API, OpenAI, Anthropic), and which transactional email provider (e.g., Resend, Postmark, SMTP)?
3. Which hosting platform will be used for Phase 5 Launch Gate (e.g., Vercel, Railway, Fly.io, VPS)?
