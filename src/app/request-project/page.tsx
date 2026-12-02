"use client";

import { FormEvent, useState } from "react";

export default function RequestProjectPage() {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [skillsText, setSkillsText] = useState("");
  const [budgetRange, setBudgetRange] = useState("");
  const [deadline, setDeadline] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);

    try {
      const skillsNeeded = skillsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await fetch("/api/intake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description,
          skillsNeeded,
          budgetRange,
          deadline,
          contactName,
          contactEmail,
          honeypot
        })
      });
      const json = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) {
        setError(json.error ?? "Unable to submit request.");
        return;
      }
      setSuccess(
        json.message ?? "Thank you. Lycanor staff will review your request and respond by email."
      );
      setTitle("");
      setDescription("");
      setSkillsText("");
      setBudgetRange("");
      setDeadline("");
      setContactName("");
      setContactEmail("");
    } catch {
      setError("Network error while submitting request.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="ly-container py-12">
      <div className="ly-card max-w-[640px] mx-auto space-y-6">
        <header>
          <h1 className="text-2xl font-semibold m-0">Request a project</h1>
          <p className="text-sm text-[var(--color-text-muted)] mt-2 mb-0">
            Tell Lycanor staff what you want built or produced. Staff scope the work, assign vetted student teams, review every deliverable, and share progress via approved digests.
          </p>
        </header>

        {error && (
          <div role="alert" className="ly-alert-error">
            {error}
          </div>
        )}

        {success ? (
          <div role="status" className="ly-alert-success">
            {success}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="req-title" className="ly-label">
                Project title
              </label>
              <input
                id="req-title"
                type="text"
                required
                minLength={5}
                maxLength={160}
                className="ly-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="req-desc" className="ly-label">
                Project description and deliverables
              </label>
              <textarea
                id="req-desc"
                rows={4}
                required
                minLength={20}
                maxLength={4000}
                className="ly-textarea"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="req-skills" className="ly-label">
                Skills needed (comma separated)
              </label>
              <input
                id="req-skills"
                type="text"
                required
                placeholder="TypeScript, Next.js, PostgreSQL"
                className="ly-input"
                value={skillsText}
                onChange={(e) => setSkillsText(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="req-budget" className="ly-label">
                  Budget range
                </label>
                <input
                  id="req-budget"
                  type="text"
                  required
                  placeholder="INR 50,000 - 1,00,000"
                  maxLength={80}
                  className="ly-input"
                  value={budgetRange}
                  onChange={(e) => setBudgetRange(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="req-deadline" className="ly-label">
                  Target deadline
                </label>
                <input
                  id="req-deadline"
                  type="date"
                  required
                  className="ly-input"
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="req-name" className="ly-label">
                  Contact name
                </label>
                <input
                  id="req-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  className="ly-input"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="req-email" className="ly-label">
                  Work email
                </label>
                <input
                  id="req-email"
                  type="email"
                  required
                  maxLength={254}
                  className="ly-input"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                />
              </div>
            </div>

            <div className="hidden" aria-hidden="true">
              <label htmlFor="req-website">Website</label>
              <input
                id="req-website"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
              />
            </div>

            <button type="submit" disabled={submitting} className="ly-btn ly-btn-primary">
              {submitting ? "Submitting..." : "Submit project request"}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
