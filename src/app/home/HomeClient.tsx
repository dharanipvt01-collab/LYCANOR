"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { Bell, CheckSquare, MessageSquare, Activity } from "lucide-react";

interface HomePayload {
  notifications: Array<{
    id: string;
    title: string;
    body: string;
    linkPath: string;
    readAt: string | null;
    createdAt: string;
  }>;
  unreadCount: number;
  messages: Array<{
    id: string;
    senderId: string;
    senderName: string;
    recipientName: string;
    body: string;
    createdAt: string;
  }>;
  peers: Array<{ userId: string; displayName: string; role: string }>;
  roadmap: {
    id: string;
    title: string;
    percentComplete: number;
    completedSteps: number;
    totalSteps: number;
    todayTask: {
      stepId: string;
      title: string;
      description: string;
      estimatedMinutes: number;
      status: string;
    } | null;
  } | null;
  activityFeed: Array<{ id: string; summary: string; createdAt: string }>;
}

export function HomeClient() {
  const [data, setData] = useState<HomePayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recipientId, setRecipientId] = useState("");
  const [messageBody, setMessageBody] = useState("");
  const [sending, setSending] = useState(false);

  async function loadHome() {
    const res = await fetch("/api/home");
    if (!res.ok) {
      setError("Could not load your home dashboard.");
      return;
    }
    const json = (await res.json()) as HomePayload;
    setData(json);
    if (!recipientId && json.peers[0]) {
      setRecipientId(json.peers[0].userId);
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/home")
      .then(async (res) => {
        if (!res.ok) throw new Error("Failed");
        return (await res.json()) as HomePayload;
      })
      .then((json) => {
        if (!active) return;
        setData(json);
        setRecipientId((prev) => prev || json.peers[0]?.userId || "");
      })
      .catch(() => {
        if (active) setError("Could not load your home dashboard.");
      });
    return () => {
      active = false;
    };
  }, []);

  async function markNotificationRead(id: string) {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notificationId: id })
    });
    await loadHome();
  }

  async function markTodayTaskDone(stepId: string) {
    await fetch("/api/profile/roadmap", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stepId, status: "completed" })
    });
    await loadHome();
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!recipientId || !messageBody.trim()) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recipientId, body: messageBody })
      });
      if (!res.ok) {
        const errData = (await res.json()) as { error?: string };
        setError(errData.error ?? "Unable to send message.");
        return;
      }
      setMessageBody("");
      await loadHome();
    } finally {
      setSending(false);
    }
  }

  if (error && !data) {
    return <div className="ly-alert-error">{error}</div>;
  }

  if (!data) {
    return <p className="text-[var(--color-text-muted)]">Loading workspace...</p>;
  }

  return (
    <div className="space-y-6">
      {error && (
        <div role="alert" className="ly-alert-error">
          {error}
        </div>
      )}

      <section className="ly-card">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <CheckSquare size={20} color="#0F5E4E" aria-hidden="true" />
            <h2 className="text-xl font-semibold m-0">Today&apos;s roadmap task</h2>
          </div>
          {data.roadmap && data.roadmap.totalSteps > 0 && (
            <span className="text-sm font-medium text-[var(--color-accent)]">
              {data.roadmap.percentComplete}% complete ({data.roadmap.completedSteps}/{data.roadmap.totalSteps})
            </span>
          )}
        </div>

        {data.roadmap ? (
          <div className="mt-4 space-y-3">
            <p className="text-sm text-[var(--color-text-muted)] m-0">{data.roadmap.title}</p>
            <progress
              aria-label="Roadmap progress"
              value={data.roadmap.percentComplete}
              max={100}
              className="ly-progress"
            />

            {data.roadmap.todayTask ? (
              <div className="p-4 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface-muted)] flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="text-base font-semibold m-0">{data.roadmap.todayTask.title}</h3>
                  <p className="text-sm text-[var(--color-text-muted)] mt-1 mb-0">
                    {data.roadmap.todayTask.description} ({data.roadmap.todayTask.estimatedMinutes} min)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => markTodayTaskDone(data.roadmap!.todayTask!.stepId)}
                  className="ly-btn ly-btn-primary"
                >
                  Mark complete
                </button>
              </div>
            ) : (
              <div className="p-4 rounded-[var(--radius-sm)] bg-[var(--color-success-bg)] text-sm">
                You completed every step in this roadmap. Open <Link href="/profile">Profile</Link> to upload your final project explanation video.
              </div>
            )}
          </div>
        ) : (
          <div className="mt-4">
            <p className="text-[var(--color-text-muted)] mb-3">
              Enroll in a Lycanor service track to start your roadmap.
            </p>
            <Link href="/services" className="ly-btn ly-btn-primary">
              Browse services
            </Link>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="ly-card space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bell size={18} color="#0F5E4E" aria-hidden="true" />
              <h2 className="text-lg font-semibold m-0">Notifications</h2>
            </div>
            {data.unreadCount > 0 && (
              <span className="text-xs font-semibold px-2 py-1 rounded-[var(--radius-sm)] bg-[var(--color-accent-tint)] text-[var(--color-accent)]">
                {data.unreadCount} unread
              </span>
            )}
          </div>

          {data.notifications.length === 0 ? (
            <p className="text-sm text-[var(--color-text-muted)] m-0">
              No notifications yet. Activity on your projects and messages appears here.
            </p>
          ) : (
            <ul className="list-none p-0 m-0 space-y-2">
              {data.notifications.map((n) => (
                <li
                  key={n.id}
                  className="p-3 rounded-[var(--radius-sm)] border border-[var(--color-border)] flex items-start justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-medium m-0">{n.title}</p>
                    <p className="text-xs text-[var(--color-text-muted)] mt-1 mb-0">{n.body}</p>
                  </div>
                  {!n.readAt && (
                    <button
                      type="button"
                      onClick={() => markNotificationRead(n.id)}
                      className="ly-btn ly-btn-secondary text-xs min-h-8 px-2.5 py-1"
                    >
                      Mark read
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="ly-card space-y-4">
          <div className="flex items-center gap-2">
            <MessageSquare size={18} color="#0F5E4E" aria-hidden="true" />
            <h2 className="text-lg font-semibold m-0">Messages</h2>
          </div>

          {data.peers.length > 0 ? (
            <form onSubmit={sendMessage} className="space-y-3">
              <div>
                <label htmlFor="msg-recipient" className="ly-label">
                  Recipient
                </label>
                <select
                  id="msg-recipient"
                  className="ly-select"
                  value={recipientId}
                  onChange={(e) => setRecipientId(e.target.value)}
                >
                  {data.peers.map((peer) => (
                    <option key={peer.userId} value={peer.userId}>
                      {peer.displayName} ({peer.role})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="msg-body" className="ly-label">
                  Message
                </label>
                <textarea
                  id="msg-body"
                  rows={2}
                  required
                  maxLength={1500}
                  className="ly-textarea"
                  value={messageBody}
                  onChange={(e) => setMessageBody(e.target.value)}
                />
              </div>
              <button type="submit" disabled={sending} className="ly-btn ly-btn-primary">
                {sending ? "Sending..." : "Send message"}
              </button>
            </form>
          ) : (
            <p className="text-sm text-[var(--color-text-muted)] m-0">
              No active peers available to message yet.
            </p>
          )}

          {data.messages.length > 0 && (
            <ul className="list-none p-0 m-0 space-y-2 border-t border-[var(--color-border)] pt-3">
              {data.messages.slice(0, 6).map((m) => (
                <li key={m.id} className="text-sm">
                  <strong>{m.senderName}</strong> to <strong>{m.recipientName}</strong>:{" "}
                  <span className="text-[var(--color-text-muted)]">{m.body}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="ly-card space-y-3">
        <div className="flex items-center gap-2">
          <Activity size={18} color="#0F5E4E" aria-hidden="true" />
          <h2 className="text-lg font-semibold m-0">Lycanor activity feed</h2>
        </div>
        {data.activityFeed.length === 0 ? (
          <p className="text-sm text-[var(--color-text-muted)] m-0">
            No activity recorded yet. Share a post or complete a roadmap step to get started.
          </p>
        ) : (
          <ul className="list-none p-0 m-0 space-y-2">
            {data.activityFeed.map((ev) => (
              <li
                key={ev.id}
                className="text-sm py-2 border-b last:border-b-0 border-[var(--color-border)] flex justify-between gap-4"
              >
                <span>{ev.summary}</span>
                <span className="text-xs text-[var(--color-text-muted)] whitespace-nowrap">
                  {new Date(ev.createdAt).toLocaleDateString()}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
