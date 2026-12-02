"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { Flag, Trash2 } from "lucide-react";

interface PostItem {
  id: string;
  authorId: string;
  authorName: string;
  serviceId: string | null;
  serviceTitle: string | null;
  title: string;
  body: string;
  skillsSummary: string[];
  projectLabel: string;
  createdAt: string;
  isOwner: boolean;
}

interface ServiceOption {
  id: string;
  title: string;
}

export function PostClient({ services }: { services: ServiceOption[] }) {
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [serviceId, setServiceId] = useState<string>(services[0]?.id ?? "");
  const [projectLabel, setProjectLabel] = useState("");
  const [skillsText, setSkillsText] = useState("");
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function loadPosts() {
    const res = await fetch("/api/posts");
    if (res.ok) {
      const json = (await res.json()) as { posts: PostItem[] };
      setPosts(json.posts);
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/posts")
      .then(async (res) => {
        if (!res.ok) return;
        const json = (await res.json()) as { posts: PostItem[] };
        if (active) setPosts(json.posts);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  async function handleCreatePost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setStatusMessage(null);
    setSubmitting(true);

    try {
      const skillsSummary = skillsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 8);

      const res = await fetch("/api/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          body,
          serviceId: serviceId || null,
          skillsSummary,
          projectLabel
        })
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? "Unable to publish post.");
        return;
      }
      setTitle("");
      setBody("");
      setProjectLabel("");
      setSkillsText("");
      setStatusMessage("Post published.");
      await loadPosts();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(postId: string) {
    const res = await fetch(`/api/posts/${encodeURIComponent(postId)}`, {
      method: "DELETE"
    });
    if (res.ok) {
      await loadPosts();
    }
  }

  async function handleReportSubmit(event: FormEvent<HTMLFormElement>, postId: string) {
    event.preventDefault();
    setError(null);
    setStatusMessage(null);
    const res = await fetch(`/api/posts/${encodeURIComponent(postId)}/report`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: reportReason })
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(json.error ?? "Could not submit report.");
      return;
    }
    setReportingId(null);
    setReportReason("");
    setStatusMessage("Report submitted to Lycanor staff for review.");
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

      <section className="ly-card">
        <h2 className="text-lg font-semibold m-0 mb-4">Share a learning or project update</h2>
        <form onSubmit={handleCreatePost} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="post-service" className="ly-label">
                Enrolled service track
              </label>
              <select
                id="post-service"
                className="ly-select"
                value={serviceId}
                onChange={(e) => setServiceId(e.target.value)}
              >
                <option value="">General learning</option>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="post-project" className="ly-label">
                Project built (optional)
              </label>
              <input
                id="post-project"
                type="text"
                maxLength={120}
                className="ly-input"
                value={projectLabel}
                onChange={(e) => setProjectLabel(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label htmlFor="post-title" className="ly-label">
              Headline
            </label>
            <input
              id="post-title"
              type="text"
              required
              minLength={3}
              maxLength={140}
              className="ly-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div>
            <label htmlFor="post-skills" className="ly-label">
              Skills practiced (comma separated)
            </label>
            <input
              id="post-skills"
              type="text"
              placeholder="TypeScript, PostgreSQL, React"
              className="ly-input"
              value={skillsText}
              onChange={(e) => setSkillsText(e.target.value)}
            />
          </div>

          <div>
            <label htmlFor="post-body" className="ly-label">
              Summary
            </label>
            <textarea
              id="post-body"
              rows={3}
              required
              minLength={10}
              maxLength={2500}
              className="ly-textarea"
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </div>

          <button type="submit" disabled={submitting} className="ly-btn ly-btn-primary">
            {submitting ? "Publishing..." : "Publish post"}
          </button>
        </form>
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold m-0">Recent community posts</h2>
        {posts.length === 0 ? (
          <div className="ly-card">
            <p className="m-0 text-[var(--color-text-muted)]">
              No posts yet. Share your current service track, project build, and skills practiced above.
            </p>
          </div>
        ) : (
          posts.map((post) => (
            <article key={post.id} className="ly-card space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold m-0">{post.title}</h3>
                  <p className="text-xs text-[var(--color-text-muted)] mt-1 mb-0">
                    By <Link href={`/profile/${post.authorId}`}>{post.authorName}</Link>
                    {post.serviceTitle ? ` | ${post.serviceTitle}` : ""}
                    {post.projectLabel ? ` | Project: ${post.projectLabel}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {post.isOwner ? (
                    <button
                      type="button"
                      onClick={() => handleDelete(post.id)}
                      className="ly-btn ly-btn-secondary text-xs min-h-8 px-2.5 py-1"
                    >
                      <Trash2 size={14} aria-hidden="true" />
                      Delete
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setReportingId(reportingId === post.id ? null : post.id)}
                      className="ly-btn ly-btn-secondary text-xs min-h-8 px-2.5 py-1"
                    >
                      <Flag size={14} aria-hidden="true" />
                      Report
                    </button>
                  )}
                </div>
              </div>

              <p className="m-0 text-sm whitespace-pre-wrap">{post.body}</p>

              {post.skillsSummary.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {post.skillsSummary.map((sk) => (
                    <span
                      key={sk}
                      className="text-xs px-2 py-1 rounded-[var(--radius-sm)] bg-[var(--color-surface-muted)] border border-[var(--color-border)]"
                    >
                      {sk}
                    </span>
                  ))}
                </div>
              )}

              {reportingId === post.id && (
                <form
                  onSubmit={(e) => handleReportSubmit(e, post.id)}
                  className="pt-3 border-t border-[var(--color-border)] space-y-2"
                >
                  <label htmlFor={`report-${post.id}`} className="ly-label">
                    Reason for reporting
                  </label>
                  <input
                    id={`report-${post.id}`}
                    type="text"
                    required
                    minLength={5}
                    maxLength={500}
                    className="ly-input"
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value)}
                  />
                  <button type="submit" className="ly-btn ly-btn-secondary text-xs min-h-8">
                    Submit report
                  </button>
                </form>
              )}
            </article>
          ))
        )}
      </section>
    </div>
  );
}
