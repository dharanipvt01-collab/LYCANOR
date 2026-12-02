"use client";

import { FormEvent, useEffect, useState } from "react";
import { Bot, Send } from "lucide-react";

type TopicType = "roadmap" | "concept" | "task_breakdown";

interface LycaMessage {
  id: string;
  role: "user" | "assistant";
  topicType: TopicType;
  content: string;
  createdAt?: string;
}

interface AssignedTask {
  id: string;
  title: string;
  status: string;
}

interface QuotaInfo {
  used: number;
  limit: number;
  remaining: number;
}

export function LycaClient() {
  const [topicType, setTopicType] = useState<TopicType>("roadmap");
  const [taskId, setTaskId] = useState("");
  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState<LycaMessage[]>([]);
  const [tasks, setTasks] = useState<AssignedTask[]>([]);
  const [quota, setQuota] = useState<QuotaInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/lyca/chat")
      .then(async (res) => {
        if (!res.ok) throw new Error("Failed");
        return (await res.json()) as {
          quota: QuotaInfo;
          messages: LycaMessage[];
          assignedTasks: AssignedTask[];
        };
      })
      .then((json) => {
        if (!active) return;
        setQuota(json.quota);
        setMessages(json.messages);
        setTasks(json.assignedTasks);
        if (json.assignedTasks[0]) {
          setTaskId(json.assignedTasks[0].id);
        }
      })
      .catch(() => {
        if (active) setError("Could not load Lyca assistant.");
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!message.trim()) return;
    setError(null);
    setSending(true);

    try {
      const res = await fetch("/api/lyca/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topicType,
          message,
          ...(topicType === "task_breakdown" && taskId ? { taskId } : {})
        })
      });
      const json = (await res.json()) as {
        reply?: string;
        quota?: QuotaInfo;
        error?: string;
      };

      if (!res.ok || !json.reply) {
        setError(json.error ?? "Lyca could not respond right now.");
        return;
      }

      const nowIso = new Date().toISOString();
      setMessages((prev) => [
        ...prev,
        {
          id: `u-${nowIso}`,
          role: "user",
          topicType,
          content: message.trim()
        },
        {
          id: `a-${nowIso}`,
          role: "assistant",
          topicType,
          content: json.reply!
        }
      ]);
      if (json.quota) {
        setQuota(json.quota);
      }
      setMessage("");
    } catch {
      setError("Network error while contacting Lyca.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-6 max-w-[820px]">
      <section className="ly-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Bot size={20} color="#0F5E4E" aria-hidden="true" />
            <h2 className="text-lg font-semibold m-0">Lyca v1 Scope</h2>
          </div>
          {quota && (
            <span className="text-xs font-medium px-2.5 py-1 rounded-[var(--radius-sm)] bg-[var(--color-surface-muted)]">
              {quota.remaining} of {quota.limit} requests remaining today
            </span>
          )}
        </div>
        <p className="text-sm text-[var(--color-text-muted)] m-0">
          Lyca provides roadmap help, concept explanations, and task step breakdowns. Lyca cannot edit records. Do not share passwords or confidential client details.
        </p>
      </section>

      {error && (
        <div role="alert" className="ly-alert-error">
          {error}
        </div>
      )}

      <section className="ly-card space-y-4">
        <h2 className="text-base font-semibold m-0">Conversation</h2>
        {messages.length === 0 ? (
          <p className="text-sm text-[var(--color-text-muted)] m-0">
            No messages yet. Pick a topic mode below and ask Lyca about your current roadmap step, a concept, or breaking an assigned task into steps.
          </p>
        ) : (
          <div className="space-y-3">
            {messages.map((item) => (
              <div
                key={item.id}
                className={
                  item.role === "assistant"
                    ? "p-3 rounded-[var(--radius-sm)] bg-[var(--color-surface-muted)] border border-[var(--color-border)]"
                    : "p-3 rounded-[var(--radius-sm)] bg-[var(--color-surface)] border border-[var(--color-border)]"
                }
              >
                <p className="text-xs font-semibold uppercase text-[var(--color-text-muted)] m-0 mb-1">
                  {item.role === "assistant" ? "Lyca" : "You"} ({item.topicType})
                </p>
                <div className="text-sm whitespace-pre-wrap break-words">
                  {item.content.split("\n").map((line, index) => (
                    <p key={index} className="m-0 mb-1 last:mb-0">
                      {line}
                    </p>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3 border-t border-[var(--color-border)] pt-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label htmlFor="lyca-topic" className="ly-label">
                Assistance mode
              </label>
              <select
                id="lyca-topic"
                className="ly-select"
                value={topicType}
                onChange={(e) => setTopicType(e.target.value as TopicType)}
              >
                <option value="roadmap">Roadmap help</option>
                <option value="concept">Concept explanation</option>
                <option value="task_breakdown">Break project task into steps</option>
              </select>
            </div>

            {topicType === "task_breakdown" && (
              <div>
                <label htmlFor="lyca-task" className="ly-label">
                  Assigned task (optional)
                </label>
                <select
                  id="lyca-task"
                  className="ly-select"
                  value={taskId}
                  onChange={(e) => setTaskId(e.target.value)}
                >
                  <option value="">Describe task in question</option>
                  {tasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} ({t.status})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div>
            <label htmlFor="lyca-input" className="ly-label">
              Your question
            </label>
            <textarea
              id="lyca-input"
              rows={3}
              required
              minLength={3}
              maxLength={1000}
              placeholder="Ask about a roadmap step, technical concept, or breaking down a task"
              className="ly-textarea"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </div>

          <button
            type="submit"
            disabled={sending || (quota !== null && quota.remaining <= 0)}
            className="ly-btn ly-btn-primary"
          >
            <Send size={15} aria-hidden="true" />
            {sending ? "Thinking..." : "Ask Lyca"}
          </button>
        </form>
      </section>
    </div>
  );
}
