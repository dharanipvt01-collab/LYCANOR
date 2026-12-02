"use client";

import { FormEvent, useEffect, useState } from "react";

interface ReviewerPayload {
  submissions: Array<{
    id: string;
    taskTitle: string;
    taskStatus: string;
    projectTitle: string;
    submitterName: string;
    summary: string;
    artifactFileId: string | null;
  }>;
  pendingSkills: Array<{
    id: string;
    studentName: string;
    skillName: string;
    evidenceNote: string;
  }>;
}

export function ReviewerClient() {
  const [data, setData] = useState<ReviewerPayload | null>(null);
  const [feedbackMap, setFeedbackMap] = useState<Record<string, string>>({});
  const [decisionMap, setDecisionMap] = useState<Record<string, "approved" | "changes_requested">>({});
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadQueue() {
    const res = await fetch("/api/reviewer");
    if (res.ok) {
      setData((await res.json()) as ReviewerPayload);
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/reviewer")
      .then(async (res) => {
        if (!res.ok) return;
        const json = (await res.json()) as ReviewerPayload;
        if (active) setData(json);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  async function submitReview(event: FormEvent<HTMLFormElement>, submissionId: string) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    const res = await fetch(`/api/reviewer/submissions/${encodeURIComponent(submissionId)}/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        decision: decisionMap[submissionId] ?? "approved",
        feedback: feedbackMap[submissionId] ?? ""
      })
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(json.error ?? "Review failed.");
      return;
    }
    setMessage("Review recorded.");
    await loadQueue();
  }

  async function verifySkill(userSkillId: string) {
    setError(null);
    setMessage(null);
    const res = await fetch(`/api/reviewer/skills/${encodeURIComponent(userSkillId)}/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({})
    });
    if (!res.ok) {
      setError("Could not verify skill.");
      return;
    }
    setMessage("Skill marked Verified.");
    await loadQueue();
  }

  if (!data) return <p className="text-[var(--color-text-muted)]">Loading reviewer queue...</p>;

  return (
    <div className="space-y-6">
      {error && (
        <div role="alert" className="ly-alert-error">
          {error}
        </div>
      )}
      {message && (
        <div role="status" className="ly-alert-success">
          {message}
        </div>
      )}

      <section className="ly-card space-y-4">
        <h2 className="text-lg font-semibold m-0">Assigned project submissions</h2>
        {data.submissions.length === 0 ? (
          <p className="text-sm text-[var(--color-text-muted)] m-0">
            No task submissions awaiting review.
          </p>
        ) : (
          <div className="space-y-4">
            {data.submissions.map((sub) => (
              <form
                key={sub.id}
                onSubmit={(e) => submitReview(e, sub.id)}
                className="p-4 rounded-[var(--radius-sm)] border border-[var(--color-border)] space-y-3"
              >
                <div className="flex flex-wrap justify-between gap-2">
                  <strong>
                    {sub.projectTitle}: {sub.taskTitle}
                  </strong>
                  <span className="text-xs text-[var(--color-text-muted)]">
                    Submitted by {sub.submitterName} ({sub.taskStatus})
                  </span>
                </div>
                <p className="text-sm m-0">{sub.summary}</p>
                {sub.artifactFileId && (
                  <p className="text-xs m-0">
                    <a href={`/api/uploads/${sub.artifactFileId}`}>Download artifact</a>
                  </p>
                )}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <select
                    aria-label={`Decision for ${sub.taskTitle}`}
                    className="ly-select"
                    value={decisionMap[sub.id] ?? "approved"}
                    onChange={(e) =>
                      setDecisionMap((prev) => ({
                        ...prev,
                        [sub.id]: e.target.value as "approved" | "changes_requested"
                      }))
                    }
                  >
                    <option value="approved">Approve deliverable</option>
                    <option value="changes_requested">Request changes</option>
                  </select>
                  <input
                    type="text"
                    required
                    minLength={5}
                    maxLength={2000}
                    aria-label={`Feedback for ${sub.taskTitle}`}
                    placeholder="Write concrete feedback"
                    className="ly-input md:col-span-2"
                    value={feedbackMap[sub.id] ?? ""}
                    onChange={(e) =>
                      setFeedbackMap((prev) => ({ ...prev, [sub.id]: e.target.value }))
                    }
                  />
                </div>
                <button type="submit" className="ly-btn ly-btn-primary text-sm">
                  Save review
                </button>
              </form>
            ))}
          </div>
        )}
      </section>

      <section className="ly-card space-y-4">
        <h2 className="text-lg font-semibold m-0">Self-declared skills awaiting verification</h2>
        {data.pendingSkills.length === 0 ? (
          <p className="text-sm text-[var(--color-text-muted)] m-0">
            No pending self-declared skills right now.
          </p>
        ) : (
          <ul className="list-none p-0 m-0 space-y-2">
            {data.pendingSkills.map((sk) => (
              <li
                key={sk.id}
                className="p-3 rounded-[var(--radius-sm)] border border-[var(--color-border)] flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <strong>{sk.studentName}</strong>: {sk.skillName}
                  {sk.evidenceNote && (
                    <p className="text-xs text-[var(--color-text-muted)] mt-1 mb-0">{sk.evidenceNote}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => verifySkill(sk.id)}
                  className="ly-btn ly-btn-secondary text-sm"
                >
                  Mark Verified
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
