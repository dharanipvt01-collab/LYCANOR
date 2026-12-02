import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms and Conditions"
};

export default function TermsPage() {
  return (
    <main className="ly-container py-12">
      <article className="ly-card max-w-[760px] mx-auto space-y-6">
        <header className="border-b border-[var(--color-border)] pb-4">
          <h1 className="text-2xl font-semibold m-0">Terms and Conditions</h1>
          <p className="text-sm text-[var(--color-text-muted)] mt-2 mb-0">
            Last updated: December 2, 2026 | Governing Law: India
          </p>
        </header>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold m-0">1. Platform Operator and Eligibility</h2>
          <p className="m-0 text-[var(--color-text-muted)]">
            These Terms govern your access to LYCANOR, operated by [PLACEHOLDER: LEGAL ENTITY NAME], [PLACEHOLDER: REGISTERED OFFICE ADDRESS] (contact: [PLACEHOLDER: SUPPORT EMAIL]). You must be at least 18 years old and provide accurate registration details.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold m-0">2. Agency-First Delivery Model</h2>
          <p className="m-0 text-[var(--color-text-muted)]">
            LYCANOR operates as an agency-first platform. Companies engage LYCANOR, and LYCANOR staff scope projects, select vetted student teams, review deliverables, and share staff-approved progress digests with clients. Students work under LYCANOR supervision and must not represent themselves as independent direct contractors to LYCANOR clients or bypass LYCANOR delivery channels.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold m-0">3. User Content Licence</h2>
          <p className="m-0 text-[var(--color-text-muted)]">
            You retain ownership of original learning posts, profile descriptions, challenge solutions, and final project explanation videos you submit for learning purposes. By posting or submitting them on LYCANOR, you grant [PLACEHOLDER: LEGAL ENTITY NAME] a non-exclusive, worldwide, royalty-free licence to host, display within permitted platform views, and review that content to operate and evaluate platform services.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold m-0">4. Project Intellectual Property Ownership</h2>
          <p className="m-0 text-[var(--color-text-muted)]">
            All deliverables, source code, designs, media, and documentation created by students or reviewers as part of an assigned LYCANOR Project are governed by the applicable Student Project Agreement and IP Assignment executed with [PLACEHOLDER: LEGAL ENTITY NAME]. Unless stated otherwise in writing, project deliverables assign to [PLACEHOLDER: LEGAL ENTITY NAME] for delivery to the commissioning client.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold m-0">5. Client Confidentiality</h2>
          <p className="m-0 text-[var(--color-text-muted)]">
            Student team members and reviewers must treat all client project requirements, datasets, specifications, deliverables, and client identities as strictly confidential. Client names or project details may never be published publicly or in the completed project showcase without explicit written client permission recorded by LYCANOR staff.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold m-0">6. Acceptable Conduct and Payout Records</h2>
          <p className="m-0 text-[var(--color-text-muted)]">
            Users must not upload malicious files, attempt unauthorized access, harass others, fabricate skill evidence, or abuse rate-limited endpoints including Lyca. LYCANOR v1 records project payout statuses (pending, approved, paid) for administrative tracking only and does not process payments or escrow within the application.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold m-0">7. Suspension and Termination</h2>
          <p className="m-0 text-[var(--color-text-muted)]">
            LYCANOR staff may remove violating posts, revoke project assignments, or suspend or terminate accounts for breaches of these Terms, client confidentiality violations, or discovery that an account holder is under 18 years of age.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold m-0">8. Governing Law and Grievances</h2>
          <p className="m-0 text-[var(--color-text-muted)]">
            These Terms are governed by the laws of India. Disputes are subject to the competent courts at [PLACEHOLDER: CITY AND STATE, INDIA]. Grievance contact: [PLACEHOLDER: GRIEVANCE EMAIL].
          </p>
        </section>
      </article>
    </main>
  );
}
