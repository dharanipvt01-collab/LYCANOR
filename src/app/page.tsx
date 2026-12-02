import Link from "next/link";
import { ArrowRight, CheckCircle2, ClipboardList, ShieldCheck } from "lucide-react";

export default function HomePage() {
  return (
    <main>
      <section className="ly-container pt-16 pb-12">
        <div className="max-w-[700px]">
          <p className="m-0 text-sm font-semibold tracking-wider text-[var(--color-accent)] uppercase">
            Learn. Prove. Work. Grow.
          </p>
          <h1 className="mt-3 mb-4 text-[clamp(2rem,4vw,2.75rem)] leading-[1.15] tracking-tight font-semibold">
            Staff-scoped client delivery led by verified student teams.
          </h1>
          <p className="mt-0 mb-6 text-lg text-[var(--color-text-muted)]">
            Lycanor helps students prove practical skills on structured roadmaps and delivers scoped software and media projects for companies under staff review.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/signup" className="ly-btn ly-btn-primary">
              Create student account
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <Link href="/request-project" className="font-medium">
              Request a project for your company
            </Link>
          </div>
        </div>
      </section>

      <section className="ly-container pb-12 grid grid-cols-1 md:grid-cols-3 gap-4">
        <article className="ly-card">
          <CheckCircle2 size={20} color="#0F5E4E" aria-hidden="true" />
          <h2 className="text-lg font-semibold mt-3 mb-2">
            1. Follow a skill roadmap
          </h2>
          <p className="m-0 text-[var(--color-text-muted)] text-[0.9375rem]">
            Log daily learning, complete roadmap milestones, and submit final projects with explanation videos for mentor review.
          </p>
        </article>

        <article className="ly-card">
          <ClipboardList size={20} color="#0F5E4E" aria-hidden="true" />
          <h2 className="text-lg font-semibold mt-3 mb-2">
            2. Staff-scoped projects
          </h2>
          <p className="m-0 text-[var(--color-text-muted)] text-[0.9375rem]">
            Lycanor staff scope client requests into clear milestones and tasks, then select student teams based on verified skills.
          </p>
        </article>

        <article className="ly-card">
          <ShieldCheck size={20} color="#0F5E4E" aria-hidden="true" />
          <h2 className="text-lg font-semibold mt-3 mb-2">
            3. Reviewed delivery
          </h2>
          <p className="m-0 text-[var(--color-text-muted)] text-[0.9375rem]">
            Reviewers inspect every deliverable before staff-approved digests reach the client. Client confidentiality is protected by default.
          </p>
        </article>
      </section>
    </main>
  );
}
