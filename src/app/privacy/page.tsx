import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy"
};

export default function PrivacyPolicyPage() {
  return (
    <main className="ly-container py-12">
      <article className="ly-card max-w-[760px] mx-auto space-y-6">
        <header className="border-b border-[var(--color-border)] pb-4">
          <h1 className="text-2xl font-semibold m-0">Privacy Policy</h1>
          <p className="text-sm text-[var(--color-text-muted)] mt-2 mb-0">
            Last updated: December 2, 2026 | Governing Law: India
          </p>
        </header>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold m-0">1. Who Operates This Platform</h2>
          <p className="m-0 text-[var(--color-text-muted)]">
            LYCANOR is operated by [PLACEHOLDER: LEGAL ENTITY NAME], located at [PLACEHOLDER: REGISTERED OFFICE ADDRESS]. For privacy questions or data requests, contact [PLACEHOLDER: PRIVACY CONTACT EMAIL].
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold m-0">2. Minimum Age Requirement (18+)</h2>
          <p className="m-0 text-[var(--color-text-muted)]">
            LYCANOR is strictly for individuals aged 18 or older. Date of birth is checked in memory during sign-up before any record is created. If you are under 18, registration is blocked immediately and neither your date of birth nor your email address is stored. If an existing account is later found to belong to a person under 18, we suspend the account and delete its personal data.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold m-0">3. Data We Collect and Why</h2>
          <ul className="list-disc pl-5 space-y-1 text-[var(--color-text-muted)]">
            <li>Account information: name, email address, password hash (argon2id), role, email verification status, and multi-factor authentication configuration for staff accounts.</li>
            <li>Age and consent verification: timestamp confirming 18+ eligibility and acceptance of this notice.</li>
            <li>Student learning records: profile details, roadmaps, self-declared and verified skills, daily learning logs, challenge submissions, final project summaries, and uploaded explanation videos or deliverables.</li>
            <li>Platform communication and moderation: posts, post reports, notifications, and project messages.</li>
            <li>Company intake inquiries: project scope details, contact name, and business email submitted through the public Request a Project form.</li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold m-0">4. Lyca AI Processing</h2>
          <p className="m-0 text-[var(--color-text-muted)]">
            Lyca is an in-app assistant limited to roadmap help, concept explanations, and breaking project tasks into steps. Prompts and sanitized roadmap or task context are processed server-side under a per-user daily quota. Lyca has no permission to write to the database. Do not enter confidential client secrets, passwords, or sensitive personal data into Lyca prompts.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold m-0">5. Analytics and Cookies</h2>
          <p className="m-0 text-[var(--color-text-muted)]">
            We use strictly necessary HttpOnly session cookies for authentication and security. We do not use behavioural tracking profiles or third-party advertising trackers. Any aggregate analytics are privacy-friendly and do not track individuals across sites.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold m-0">6. Data Export, Retention, and Account Deletion</h2>
          <p className="m-0 text-[var(--color-text-muted)]">
            Authenticated users can export their account data or permanently delete their account from account settings. Upon deletion, active sessions are revoked, user-owned records and uploaded files are removed, and temporary auth tokens expire automatically (24 hours for email verification, 30 minutes for password reset). Rejected client intake requests are purged or anonymized within 12 months.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold m-0">7. Security and Breach Notification</h2>
          <p className="m-0 text-[var(--color-text-muted)]">
            We protect accounts and client deliverables with encrypted connections, least-privilege database controls, private signed object storage, and role-scoped authorization. In the event of a personal data breach, we follow our incident response procedure, including regulatory and user notification assessment within 72 hours.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold m-0">8. Grievance Officer (India)</h2>
          <p className="m-0 text-[var(--color-text-muted)]">
            Grievance Officer: [PLACEHOLDER: GRIEVANCE OFFICER NAME], [PLACEHOLDER: GRIEVANCE EMAIL], [PLACEHOLDER: REGISTERED OFFICE ADDRESS]. This Privacy Policy is governed by the laws of India.
          </p>
        </section>
      </article>
    </main>
  );
}
