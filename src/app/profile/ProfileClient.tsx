"use client";

import { ChangeEvent, FormEvent, useEffect, useState } from "react";
import { Award, CheckCircle2, Trophy, Upload } from "lucide-react";

interface ProfilePayload {
  profile: {
    userId: string;
    displayName: string;
    headline: string;
    bio: string;
    avatarFileId: string | null;
    primaryServiceId: string | null;
    finalProjectTitle: string;
    finalProjectSummary: string;
    finalProjectVideoId: string | null;
  };
  userSkills: Array<{
    id: string;
    skillId: string;
    skillName: string;
    category: string;
    verificationStatus: "self_declared" | "verified";
    evidenceNote: string;
  }>;
  availableSkills: Array<{ id: string; name: string; category: string }>;
  services: Array<{ id: string; title: string }>;
  logs: Array<{
    id: string;
    logDate: string;
    learningInput: string;
    achievementNote: string;
    minutesSpent: number;
  }>;
  roadmap: {
    id: string;
    title: string;
    description: string;
    steps: Array<{
      id: string;
      orderIndex: number;
      title: string;
      description: string;
      estimatedMinutes: number;
      status: string;
    }>;
  } | null;
}

interface ChallengeItem {
  id: string;
  title: string;
  description: string;
  status: string;
  startsAt: string;
  endsAt: string;
  entryCount: number;
  myEntry: { submissionSummary: string; score: number | null } | null;
  standings: Array<{ userId: string; displayName: string; score: number | null }>;
}

export function ProfileClient() {
  const [data, setData] = useState<ProfilePayload | null>(null);
  const [challenges, setChallenges] = useState<ChallengeItem[]>([]);
  const [displayName, setDisplayName] = useState("");
  const [headline, setHeadline] = useState("");
  const [bio, setBio] = useState("");
  const [primaryServiceId, setPrimaryServiceId] = useState("");
  const [finalProjectTitle, setFinalProjectTitle] = useState("");
  const [finalProjectSummary, setFinalProjectSummary] = useState("");
  const [selectedSkillId, setSelectedSkillId] = useState("");
  const [skillEvidence, setSkillEvidence] = useState("");
  const [logDate, setLogDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [learningInput, setLearningInput] = useState("");
  const [achievementNote, setAchievementNote] = useState("");
  const [minutesSpent, setMinutesSpent] = useState(45);
  const [challengeNotes, setChallengeNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  async function loadAll() {
    const [profRes, chRes] = await Promise.all([fetch("/api/profile"), fetch("/api/challenges")]);
    if (profRes.ok) {
      const prof = (await profRes.json()) as ProfilePayload;
      setData(prof);
      setDisplayName(prof.profile.displayName);
      setHeadline(prof.profile.headline);
      setBio(prof.profile.bio);
      setPrimaryServiceId(prof.profile.primaryServiceId ?? "");
      setFinalProjectTitle(prof.profile.finalProjectTitle);
      setFinalProjectSummary(prof.profile.finalProjectSummary);
      if (!selectedSkillId && prof.availableSkills[0]) {
        setSelectedSkillId(prof.availableSkills[0].id);
      }
    }
    if (chRes.ok) {
      const chJson = (await chRes.json()) as { challenges: ChallengeItem[] };
      setChallenges(chJson.challenges);
    }
  }

  useEffect(() => {
    let active = true;
    Promise.all([fetch("/api/profile"), fetch("/api/challenges")])
      .then(async ([profRes, chRes]) => {
        if (!active) return;
        if (profRes.ok) {
          const prof = (await profRes.json()) as ProfilePayload;
          if (!active) return;
          setData(prof);
          setDisplayName(prof.profile.displayName);
          setHeadline(prof.profile.headline);
          setBio(prof.profile.bio);
          setPrimaryServiceId(prof.profile.primaryServiceId ?? "");
          setFinalProjectTitle(prof.profile.finalProjectTitle);
          setFinalProjectSummary(prof.profile.finalProjectSummary);
          setSelectedSkillId((prev) => prev || prof.availableSkills[0]?.id || "");
        }
        if (chRes.ok) {
          const chJson = (await chRes.json()) as { challenges: ChallengeItem[] };
          if (active) setChallenges(chJson.challenges);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  async function uploadFile(event: ChangeEvent<HTMLInputElement>, purpose: "avatar" | "final_video") {
    const file = event.target.files?.[0];
    if (!file || !data) return;
    setError(null);
    setStatusMessage(null);

    const formData = new FormData();
    formData.append("purpose", purpose);
    formData.append("file", file);

    const uploadRes = await fetch("/api/uploads", { method: "POST", body: formData });
    const uploadJson = (await uploadRes.json()) as { id?: string; error?: string };
    if (!uploadRes.ok || !uploadJson.id) {
      setError(uploadJson.error ?? "Upload failed.");
      return;
    }

    const patchRes = await fetch("/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        displayName,
        headline,
        bio,
        primaryServiceId: primaryServiceId || null,
        finalProjectTitle,
        finalProjectSummary,
        ...(purpose === "avatar"
          ? { avatarFileId: uploadJson.id }
          : { finalProjectVideoId: uploadJson.id })
      })
    });
    if (!patchRes.ok) {
      setError("File uploaded, but failed to attach to profile.");
      return;
    }
    setStatusMessage(purpose === "avatar" ? "Profile photo updated." : "Explanation video uploaded.");
    await loadAll();
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setStatusMessage(null);

    const res = await fetch("/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        displayName,
        headline,
        bio,
        primaryServiceId: primaryServiceId || null,
        finalProjectTitle,
        finalProjectSummary
      })
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(json.error ?? "Failed to update profile.");
      return;
    }
    setStatusMessage("Profile saved.");
    await loadAll();
  }

  async function addSkill(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const res = await fetch("/api/profile/skills", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ skillId: selectedSkillId, evidenceNote: skillEvidence })
    });
    if (!res.ok) {
      const json = (await res.json()) as { error?: string };
      setError(json.error ?? "Unable to save skill.");
      return;
    }
    setSkillEvidence("");
    setStatusMessage("Skill added as Self-declared.");
    await loadAll();
  }

  async function updateRoadmapStep(stepId: string, status: "pending" | "in_progress" | "completed") {
    await fetch("/api/profile/roadmap", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stepId, status })
    });
    await loadAll();
  }

  async function addDailyLog(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const res = await fetch("/api/profile/logs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        logDate,
        learningInput,
        achievementNote,
        minutesSpent: Number(minutesSpent)
      })
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(json.error ?? "Unable to record learning log.");
      return;
    }
    setLearningInput("");
    setAchievementNote("");
    setStatusMessage("Daily learning log saved.");
    await loadAll();
  }

  async function submitChallenge(event: FormEvent<HTMLFormElement>, challengeId: string) {
    event.preventDefault();
    const summary = challengeNotes[challengeId] ?? "";
    const res = await fetch(`/api/challenges/${encodeURIComponent(challengeId)}/submit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ submissionSummary: summary })
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(json.error ?? "Unable to submit challenge entry.");
      return;
    }
    setStatusMessage("Challenge entry submitted.");
    await loadAll();
  }

  if (!data) {
    return <p className="text-[var(--color-text-muted)]">Loading profile...</p>;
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

      <section className="ly-card space-y-4">
        <div className="flex flex-wrap items-center gap-4">
          {data.profile.avatarFileId ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`/api/uploads/${data.profile.avatarFileId}`}
              alt={`${data.profile.displayName} profile photo`}
              className="w-16 h-16 object-cover rounded-[var(--radius-md)] border border-[var(--color-border)]"
            />
          ) : (
            <div className="w-16 h-16 rounded-[var(--radius-md)] bg-[var(--color-surface-muted)] border border-[var(--color-border)] flex items-center justify-center text-lg font-semibold">
              {data.profile.displayName.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div>
            <label htmlFor="avatar-upload" className="ly-btn ly-btn-secondary text-sm cursor-pointer">
              <Upload size={15} aria-hidden="true" />
              Upload photo (JPEG/PNG/WebP)
            </label>
            <input
              id="avatar-upload"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(e) => uploadFile(e, "avatar")}
            />
          </div>
        </div>

        <form onSubmit={saveProfile} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prof-name" className="ly-label">
                Display name
              </label>
              <input
                id="prof-name"
                type="text"
                required
                minLength={2}
                maxLength={100}
                className="ly-input"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="prof-service" className="ly-label">
                Main track
              </label>
              <select
                id="prof-service"
                className="ly-select"
                value={primaryServiceId}
                onChange={(e) => setPrimaryServiceId(e.target.value)}
              >
                <option value="">Select a track</option>
                {data.services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="prof-headline" className="ly-label">
              Headline
            </label>
            <input
              id="prof-headline"
              type="text"
              maxLength={160}
              className="ly-input"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
            />
          </div>

          <div>
            <label htmlFor="prof-bio" className="ly-label">
              About
            </label>
            <textarea
              id="prof-bio"
              rows={3}
              maxLength={1200}
              className="ly-textarea"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
            />
          </div>

          <div className="border-t border-[var(--color-border)] pt-4 space-y-4">
            <h2 className="text-lg font-semibold m-0">Final project and explanation video</h2>
            <div>
              <label htmlFor="final-title" className="ly-label">
                Final project title
              </label>
              <input
                id="final-title"
                type="text"
                maxLength={140}
                className="ly-input"
                value={finalProjectTitle}
                onChange={(e) => setFinalProjectTitle(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="final-summary" className="ly-label">
                Project summary
              </label>
              <textarea
                id="final-summary"
                rows={3}
                maxLength={1500}
                className="ly-textarea"
                value={finalProjectSummary}
                onChange={(e) => setFinalProjectSummary(e.target.value)}
              />
            </div>
            <div className="space-y-3">
              <div>
                <label htmlFor="video-upload" className="ly-btn ly-btn-secondary text-sm cursor-pointer">
                  <Upload size={15} aria-hidden="true" />
                  Upload explanation video (MP4/WebM)
                </label>
                <input
                  id="video-upload"
                  type="file"
                  accept="video/mp4,video/webm"
                  className="sr-only"
                  onChange={(e) => uploadFile(e, "final_video")}
                />
              </div>
              {data.profile.finalProjectVideoId && (
                <video
                  controls
                  className="w-full max-w-[520px] rounded-[var(--radius-md)] border border-[var(--color-border)]"
                  src={`/api/uploads/${data.profile.finalProjectVideoId}`}
                />
              )}
            </div>
          </div>

          <button type="submit" className="ly-btn ly-btn-primary">
            Save profile
          </button>
        </form>
      </section>

      <section className="ly-card space-y-4">
        <div className="flex items-center gap-2">
          <Award size={18} color="#0F5E4E" aria-hidden="true" />
          <h2 className="text-lg font-semibold m-0">Skills (Verified and Self-declared)</h2>
        </div>

        {data.userSkills.length === 0 ? (
          <p className="text-sm text-[var(--color-text-muted)] m-0">
            No skills added yet. Add skills below; mentors verify them during deliverable reviews.
          </p>
        ) : (
          <ul className="list-none p-0 m-0 space-y-2">
            {data.userSkills.map((sk) => (
              <li
                key={sk.id}
                className="p-3 rounded-[var(--radius-sm)] border border-[var(--color-border)] flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <strong>{sk.skillName}</strong>{" "}
                  <span className="text-xs text-[var(--color-text-muted)]">({sk.category})</span>
                  {sk.evidenceNote && (
                    <p className="text-xs text-[var(--color-text-muted)] mt-1 mb-0">{sk.evidenceNote}</p>
                  )}
                </div>
                <span
                  className={
                    sk.verificationStatus === "verified"
                      ? "text-xs font-semibold px-2 py-1 rounded-[var(--radius-sm)] bg-[var(--color-accent-tint)] text-[var(--color-accent)]"
                      : "text-xs font-medium px-2 py-1 rounded-[var(--radius-sm)] bg-[var(--color-surface-muted)] text-[var(--color-text-muted)]"
                  }
                >
                  {sk.verificationStatus === "verified" ? "Verified" : "Self-declared"}
                </span>
              </li>
            ))}
          </ul>
        )}

        <form onSubmit={addSkill} className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
          <select
            aria-label="Choose skill"
            className="ly-select"
            value={selectedSkillId}
            onChange={(e) => setSelectedSkillId(e.target.value)}
          >
            {data.availableSkills.map((sk) => (
              <option key={sk.id} value={sk.id}>
                {sk.name}
              </option>
            ))}
          </select>
          <input
            type="text"
            aria-label="Skill evidence note"
            placeholder="Project or evidence note"
            maxLength={400}
            className="ly-input"
            value={skillEvidence}
            onChange={(e) => setSkillEvidence(e.target.value)}
          />
          <button type="submit" className="ly-btn ly-btn-secondary">
            Add self-declared skill
          </button>
        </form>
      </section>

      {data.roadmap && (
        <section className="ly-card space-y-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={18} color="#0F5E4E" aria-hidden="true" />
            <h2 className="text-lg font-semibold m-0">Main roadmap: {data.roadmap.title}</h2>
          </div>
          <ul className="list-none p-0 m-0 space-y-2">
            {data.roadmap.steps.map((step) => (
              <li
                key={step.id}
                className="p-3 rounded-[var(--radius-sm)] border border-[var(--color-border)] flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <p className="text-sm font-medium m-0">
                    {step.orderIndex}. {step.title}
                  </p>
                  <p className="text-xs text-[var(--color-text-muted)] mt-1 mb-0">{step.description}</p>
                </div>
                <select
                  aria-label={`Status for ${step.title}`}
                  className="ly-select w-auto min-w-[140px]"
                  value={step.status}
                  onChange={(e) =>
                    updateRoadmapStep(
                      step.id,
                      e.target.value as "pending" | "in_progress" | "completed"
                    )
                  }
                >
                  <option value="pending">Pending</option>
                  <option value="in_progress">In progress</option>
                  <option value="completed">Completed</option>
                </select>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="ly-card space-y-4">
        <h2 className="text-lg font-semibold m-0">Daily achievements and learning input log</h2>
        <form onSubmit={addDailyLog} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="log-date" className="ly-label">
                Date
              </label>
              <input
                id="log-date"
                type="date"
                required
                className="ly-input"
                value={logDate}
                onChange={(e) => setLogDate(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="log-minutes" className="ly-label">
                Minutes studied
              </label>
              <input
                id="log-minutes"
                type="number"
                min={5}
                max={720}
                required
                className="ly-input"
                value={minutesSpent}
                onChange={(e) => setMinutesSpent(Number(e.target.value))}
              />
            </div>
          </div>
          <div>
            <label htmlFor="log-input" className="ly-label">
              Daily learning input
            </label>
            <textarea
              id="log-input"
              rows={2}
              required
              minLength={5}
              maxLength={1200}
              className="ly-textarea"
              value={learningInput}
              onChange={(e) => setLearningInput(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="log-achievement" className="ly-label">
              Daily achievement (optional)
            </label>
            <input
              id="log-achievement"
              type="text"
              maxLength={400}
              className="ly-input"
              value={achievementNote}
              onChange={(e) => setAchievementNote(e.target.value)}
            />
          </div>
          <button type="submit" className="ly-btn ly-btn-primary">
            Save daily log
          </button>
        </form>

        {data.logs.length > 0 && (
          <ul className="list-none p-0 m-0 space-y-2 border-t border-[var(--color-border)] pt-3">
            {data.logs.map((log) => (
              <li key={log.id} className="text-sm">
                <strong>{log.logDate}</strong> ({log.minutesSpent} min): {log.learningInput}
                {log.achievementNote && (
                  <span className="block text-xs text-[var(--color-accent)]">
                    Achievement: {log.achievementNote}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="ly-card space-y-4">
        <div className="flex items-center gap-2">
          <Trophy size={18} color="#0F5E4E" aria-hidden="true" />
          <h2 className="text-lg font-semibold m-0">Challenges and study competitions</h2>
        </div>

        {challenges.length === 0 ? (
          <p className="text-sm text-[var(--color-text-muted)] m-0">
            No challenges are scheduled right now. Staff publish practice competitions here.
          </p>
        ) : (
          <div className="space-y-4">
            {challenges.map((ch) => (
              <div key={ch.id} className="p-4 rounded-[var(--radius-sm)] border border-[var(--color-border)] space-y-3">
                <div className="flex justify-between gap-2">
                  <h3 className="text-base font-semibold m-0">{ch.title}</h3>
                  <span className="text-xs text-[var(--color-text-muted)] uppercase">{ch.status}</span>
                </div>
                <p className="text-sm text-[var(--color-text-muted)] m-0">{ch.description}</p>

                {ch.myEntry && (
                  <p className="text-xs text-[var(--color-accent)] m-0">
                    Your submission: {ch.myEntry.submissionSummary}
                    {ch.myEntry.score !== null ? ` (Score: ${ch.myEntry.score})` : ""}
                  </p>
                )}

                {ch.status === "active" && (
                  <form onSubmit={(e) => submitChallenge(e, ch.id)} className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      required
                      minLength={10}
                      maxLength={1500}
                      aria-label={`Submission for ${ch.title}`}
                      placeholder="Summarize your solution or outcome"
                      className="ly-input flex-1 min-w-[220px]"
                      value={challengeNotes[ch.id] ?? ""}
                      onChange={(e) =>
                        setChallengeNotes((prev) => ({ ...prev, [ch.id]: e.target.value }))
                      }
                    />
                    <button type="submit" className="ly-btn ly-btn-secondary">
                      Submit entry
                    </button>
                  </form>
                )}

                {ch.standings.length > 0 && (
                  <div className="text-xs text-[var(--color-text-muted)]">
                    Participants: {ch.standings.map((s) => `${s.displayName}${s.score !== null ? ` (${s.score})` : ""}`).join(", ")}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
