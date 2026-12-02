"use client";

import { ChangeEvent, FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";

interface MemberProjectDetail {
  accessMode: "member";
  project: {
    id: string;
    title: string;
    scopeSummary: string;
    requirements: string;
    status: string;
  };
  myRole: string;
  myPayoutStatus: string | null;
  milestones: Array<{
    id: string;
    title: string;
    description: string;
    dueDate: string | null;
    status: string;
  }>;
  tasks: Array<{
    id: string;
    title: string;
    description: string;
    status: string;
    assigneeId: string | null;
  }>;
  members: Array<{
    userId: string;
    displayName: string;
    memberRole: string;
    payoutStatus?: string;
  }>;
  submissions: Array<{
    id: string;
    taskId: string;
    summary: string;
    artifactFileId: string | null;
    createdAt: string;
  }>;
  reviews: Array<{
    id: string;
    submissionId: string;
    decision: string;
    feedback: string;
    createdAt: string;
  }>;
}

interface ShowcaseProjectDetail {
  accessMode: "showcase";
  project: {
    id: string;
    title: string;
    publicSummary: string;
    status: string;
  };
}

type DetailPayload = MemberProjectDetail | ShowcaseProjectDetail;

export function ProjectDetailClient({ projectId }: { projectId: string }) {
  const [detail, setDetail] = useState<DetailPayload | null>(null);
  const [summaries, setSummaries] = useState<Record<string, string>>({});
  const [artifactIds, setArtifactIds] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}`);
    if (!res.ok) {
      setError("Project not found or you do not have access.");
      return;
    }
    const json = (await res.json()) as DetailPayload;
    setDetail(json);
  }, [projectId]);

  useEffect(() => {
    let active = true;
    fetch(`/api/projects/${encodeURIComponent(projectId)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error("Denied");
        return (await res.json()) as DetailPayload;
      })
      .then((json) => {
        if (active) setDetail(json);
      })
      .catch(() => {
        if (active) setError("Project not found or you do not have access.");
      });
    return () => {
      active = false;
    };
  }, [projectId]);

  async function uploadArtifact(event: ChangeEvent<HTMLInputElement>, taskId: string) {
    const file = event.target.files?.[0];
    if (!file) return;
    setError(null);
    const formData = new FormData();
    formData.append("purpose", "task_submission");
    formData.append("file", file);

    const res = await fetch("/api/uploads", { method: "POST", body: formData });
    const json = (await res.json()) as { id?: string; error?: string };
    if (!res.ok || !json.id) {
      setError(json.error ?? "Artifact upload failed.");
      return;
    }
    setArtifactIds((prev) => ({ ...prev, [taskId]: json.id! }));
    setStatusMessage("Submission file attached.");
  }

  async function submitTask(event: FormEvent<HTMLFormElement>, taskId: string) {
    event.preventDefault();
    setError(null);
    setStatusMessage(null);
    const res = await fetch(
      `/api/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/submit`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          summary: summaries[taskId] ?? "",
          artifactFileId: artifactIds[taskId] ?? null
        })
      }
    );
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(json.error ?? "Unable to submit task.");
      return;
    }
    setSummaries((prev) => ({ ...prev, [taskId]: "" }));
    setStatusMessage("Deliverable submitted for reviewer feedback.");
    await loadDetail();
  }

  if (error && !detail) {
    return (
      <div className="ly-alert-error space-y-3">
        <p className="m-0">{error}</p>
        <Link href="/projects" className="ly-btn ly-btn-secondary">
          Back to projects
        </Link>
      </div>
    );
  }

  if (!detail) return <p className="text-[var(--color-text-muted)]">Loading project...</p>;

  if (detail.accessMode === "showcase") {
    return (
      <article className="ly-card space-y-3 max-w-[760px]">
        <p className="text-xs uppercase text-[var(--color-accent)] m-0">Completed showcase</p>
        <h1 className="text-2xl font-semibold m-0">{detail.project.title}</h1>
        <p className="text-[var(--color-text-muted)] m-0">{detail.project.publicSummary}</p>
      </article>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div role="alert" className="ly-alert-error">
          {error}
        </div>
      )}
      {statusMessage && (
        <div role="status" className="ly-alert-success">
          {statusMessage}
        </div>
      )}

      <section className="ly-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-semibold m-0">{detail.project.title}</h1>
          <span className="text-xs px-2.5 py-1 rounded-[var(--radius-sm)] bg-[var(--color-accent-tint)] text-[var(--color-accent)] uppercase">
            {detail.project.status}
          </span>
        </div>
        <p className="m-0 text-sm text-[var(--color-text-muted)]">{detail.project.scopeSummary}</p>
        <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--color-surface-muted)] border border-[var(--color-border)]">
          <h2 className="text-sm font-semibold m-0 mb-1">Requirements</h2>
          <p className="text-sm m-0 whitespace-pre-wrap">{detail.project.requirements}</p>
        </div>
        {detail.myPayoutStatus && (
          <p className="text-sm m-0">
            Your payout record status: <strong>{detail.myPayoutStatus}</strong> (managed offline by Lycanor staff)
          </p>
        )}
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="ly-card space-y-3">
          <h2 className="text-lg font-semibold m-0">Milestones</h2>
          {detail.milestones.length === 0 ? (
            <p className="text-sm text-[var(--color-text-muted)] m-0">No milestones created yet.</p>
          ) : (
            <ul className="list-none p-0 m-0 space-y-2">
              {detail.milestones.map((m) => (
                <li key={m.id} className="p-3 rounded-[var(--radius-sm)] border border-[var(--color-border)]">
                  <div className="flex justify-between gap-2 text-sm font-medium">
                    <span>{m.title}</span>
                    <span className="text-xs text-[var(--color-text-muted)]">{m.status}</span>
                  </div>
                  <p className="text-xs text-[var(--color-text-muted)] mt-1 mb-0">{m.description}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="ly-card space-y-3">
          <h2 className="text-lg font-semibold m-0">Assigned team</h2>
          <ul className="list-none p-0 m-0 space-y-2">
            {detail.members.map((m) => (
              <li key={m.userId} className="text-sm flex justify-between gap-2">
                <Link href={`/profile/${m.userId}`}>{m.displayName}</Link>
                <span className="text-xs text-[var(--color-text-muted)]">{m.memberRole}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="ly-card space-y-4">
        <h2 className="text-lg font-semibold m-0">Tasks, submissions, and reviewer feedback</h2>
        {detail.tasks.length === 0 ? (
          <p className="text-sm text-[var(--color-text-muted)] m-0">No tasks assigned yet.</p>
        ) : (
          <div className="space-y-4">
            {detail.tasks.map((task) => {
              const taskSubs = detail.submissions.filter((s) => s.taskId === task.id);
              return (
                <article
                  key={task.id}
                  className="p-4 rounded-[var(--radius-sm)] border border-[var(--color-border)] space-y-3"
                >
                  <div className="flex flex-wrap justify-between gap-2">
                    <h3 className="text-base font-semibold m-0">{task.title}</h3>
                    <span className="text-xs px-2 py-0.5 rounded-[var(--radius-sm)] bg-[var(--color-surface-muted)]">
                      {task.status}
                    </span>
                  </div>
                  <p className="text-sm text-[var(--color-text-muted)] m-0">{task.description}</p>

                  {taskSubs.map((sub) => {
                    const subReviews = detail.reviews.filter((r) => r.submissionId === sub.id);
                    return (
                      <div
                        key={sub.id}
                        className="p-3 rounded-[var(--radius-sm)] bg-[var(--color-surface-muted)] text-sm space-y-1"
                      >
                        <p className="m-0">
                          <strong>Submission:</strong> {sub.summary}
                        </p>
                        {sub.artifactFileId && (
                          <p className="m-0 text-xs">
                            <a href={`/api/uploads/${sub.artifactFileId}`}>Download attached artifact</a>
                          </p>
                        )}
                        {subReviews.map((rev) => (
                          <p key={rev.id} className="m-0 text-xs text-[var(--color-accent)]">
                            Reviewer ({rev.decision}): {rev.feedback}
                          </p>
                        ))}
                      </div>
                    );
                  })}

                  <form onSubmit={(e) => submitTask(e, task.id)} className="space-y-2 pt-2">
                    <textarea
                      rows={2}
                      required
                      minLength={10}
                      maxLength={2000}
                      aria-label={`Submission summary for ${task.title}`}
                      placeholder="Summarize what you completed and verified"
                      className="ly-textarea"
                      value={summaries[task.id] ?? ""}
                      onChange={(e) =>
                        setSummaries((prev) => ({ ...prev, [task.id]: e.target.value }))
                      }
                    />
                    <div className="flex flex-wrap items-center gap-3">
                      <input
                        type="file"
                        aria-label={`Upload deliverable file for ${task.title}`}
                        accept=".pdf,.png,.jpg,.jpeg,.webp,.zip"
                        onChange={(e) => uploadArtifact(e, task.id)}
                        className="text-xs"
                      />
                      <button type="submit" className="ly-btn ly-btn-primary text-sm">
                        Submit deliverable
                      </button>
                    </div>
                  </form>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
