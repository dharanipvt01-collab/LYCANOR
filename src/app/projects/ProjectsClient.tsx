"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Briefcase, Eye } from "lucide-react";

interface ProjectsPayload {
  assignedProjects: Array<{
    id: string;
    title: string;
    scopeSummary: string;
    status: string;
    myRole: string;
    myPayoutStatus: string | null;
  }>;
  showcase: Array<{
    id: string;
    title: string;
    publicSummary: string;
    status: string;
  }>;
}

export function ProjectsClient() {
  const [data, setData] = useState<ProjectsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/projects")
      .then(async (res) => {
        if (!res.ok) throw new Error("Failed");
        return (await res.json()) as ProjectsPayload;
      })
      .then(setData)
      .catch(() => setError("Unable to load projects."));
  }, []);

  if (error) return <div className="ly-alert-error">{error}</div>;
  if (!data) return <p className="text-[var(--color-text-muted)]">Loading projects...</p>;

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Briefcase size={18} color="#0F5E4E" aria-hidden="true" />
          <h2 className="text-lg font-semibold m-0">Your assigned Lycanor projects</h2>
        </div>

        {data.assignedProjects.length === 0 ? (
          <div className="ly-card space-y-3">
            <p className="m-0 text-[var(--color-text-muted)]">
              You are not assigned to an active client project yet. Complete roadmap steps and verify skills so staff can match you to upcoming scoped projects.
            </p>
            <Link href="/profile" className="ly-btn ly-btn-secondary">
              Update skills and roadmap
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data.assignedProjects.map((project) => (
              <article key={project.id} className="ly-card flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-lg font-semibold m-0">{project.title}</h3>
                    <span className="text-xs px-2 py-1 rounded-[var(--radius-sm)] bg-[var(--color-accent-tint)] text-[var(--color-accent)] uppercase">
                      {project.status}
                    </span>
                  </div>
                  <p className="text-sm text-[var(--color-text-muted)] mt-2 mb-0">
                    {project.scopeSummary}
                  </p>
                  <p className="text-xs text-[var(--color-text-muted)] mt-2 mb-0">
                    Role: {project.myRole}
                    {project.myPayoutStatus ? ` | Payout status: ${project.myPayoutStatus}` : ""}
                  </p>
                </div>
                <div>
                  <Link href={`/projects/${project.id}`} className="ly-btn ly-btn-primary">
                    Open project workspace
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Eye size={18} color="#0F5E4E" aria-hidden="true" />
          <h2 className="text-lg font-semibold m-0">Completed project showcase</h2>
        </div>
        <p className="text-xs text-[var(--color-text-muted)] m-0">
          Read-only summaries published only when explicit written client permission has been recorded.
        </p>

        {data.showcase.length === 0 ? (
          <div className="ly-card">
            <p className="m-0 text-sm text-[var(--color-text-muted)]">
              No completed projects are cleared for public showcase yet.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data.showcase.map((item) => (
              <article key={item.id} className="ly-card space-y-2">
                <h3 className="text-base font-semibold m-0">{item.title}</h3>
                <p className="text-sm text-[var(--color-text-muted)] m-0">{item.publicSummary}</p>
                <Link href={`/projects/${item.id}`} className="text-sm font-medium inline-block">
                  View summary
                </Link>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
