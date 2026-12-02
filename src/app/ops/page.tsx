import { notFound, redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { AppNav } from "@/components/AppNav";
import { getDb, withRlsContext } from "@/db";
import * as schema from "@/db/schema";
import { getServerSession } from "@/lib/auth/guards";
import {
  approveSendDigestAction,
  assignMemberAction,
  createProjectAction,
  createServiceAction,
  draftDigestAction,
  removeReportedPostAction,
  suspendUnderageUserAction,
  triageRequestAction,
  updatePayoutAction
} from "./actions";

export default async function StaffOperationsPage() {
  const session = await getServerSession();
  if (!session || session.user.role !== "admin") {
    notFound();
  }

  if (!session.user.twoFactorEnabled) {
    redirect("/settings/account?mfa=required");
  }

  const db = getDb();
  const rlsData = await withRlsContext(
    { userId: session.user.id, role: session.user.role },
    async (tx) => {
      const requests = await tx
        .select()
        .from(schema.clientRequests)
        .orderBy(desc(schema.clientRequests.createdAt))
        .limit(50);

      const projects = await tx
        .select()
        .from(schema.lycanorProjects)
        .orderBy(desc(schema.lycanorProjects.createdAt))
        .limit(50);

      const members = await tx.select().from(schema.projectMembers);
      const digests = await tx
        .select()
        .from(schema.clientDigests)
        .orderBy(desc(schema.clientDigests.createdAt))
        .limit(50);

      const auditLogs = await tx
        .select()
        .from(schema.adminAuditLogs)
        .orderBy(desc(schema.adminAuditLogs.createdAt))
        .limit(40);

      return { requests, projects, members, digests, auditLogs };
    }
  );

  const users = await db
    .select({
      id: schema.user.id,
      name: schema.user.name,
      email: schema.user.email,
      role: schema.user.role
    })
    .from(schema.user)
    .where(eq(schema.user.status, "active"))
    .limit(100);

  const verifiedSkills = await db
    .select({
      userId: schema.userSkills.userId,
      skillName: schema.skills.name
    })
    .from(schema.userSkills)
    .innerJoin(schema.skills, eq(schema.skills.id, schema.userSkills.skillId))
    .where(eq(schema.userSkills.verificationStatus, "verified"));

  const reports = await db
    .select({
      id: schema.postReports.id,
      postId: schema.postReports.postId,
      reason: schema.postReports.reason,
      status: schema.postReports.status,
      postTitle: schema.posts.title,
      postStatus: schema.posts.status
    })
    .from(schema.postReports)
    .innerJoin(schema.posts, eq(schema.posts.id, schema.postReports.postId))
    .orderBy(desc(schema.postReports.createdAt))
    .limit(40);

  return (
    <>
      <AppNav activeTab="account" userRole={session.user.role} userName={session.user.name} />
      <main className="ly-container py-8 space-y-8">
        <header>
          <h1 className="text-2xl font-semibold m-0">Staff Operations Console</h1>
          <p className="text-sm text-[var(--color-text-muted)] mt-1 mb-0">
            Triage requests, scope projects, select student teams and reviewers, approve client digests, and review audit logs.
          </p>
        </header>

        <section className="ly-card space-y-4">
          <h2 className="text-lg font-semibold m-0">Client project requests</h2>
          {rlsData.requests.length === 0 ? (
            <p className="text-sm text-[var(--color-text-muted)] m-0">No client intake requests yet.</p>
          ) : (
            <div className="space-y-3">
              {rlsData.requests.map((req) => (
                <div key={req.id} className="p-4 rounded-[var(--radius-sm)] border border-[var(--color-border)] space-y-2">
                  <div className="flex flex-wrap justify-between gap-2">
                    <strong>{req.title}</strong>
                    <span className="text-xs uppercase">{req.status}</span>
                  </div>
                  <p className="text-sm text-[var(--color-text-muted)] m-0">{req.description}</p>
                  <p className="text-xs text-[var(--color-text-muted)] m-0">
                    Contact: {req.contactName} ({req.contactEmail}) | Budget: {req.budgetRange} | Deadline: {req.deadline}
                  </p>
                  <form action={triageRequestAction} className="flex flex-wrap gap-2 pt-1">
                    <input type="hidden" name="requestId" value={req.id} />
                    <input type="hidden" name="triageNotes" value="Staff reviewed" />
                    <button type="submit" name="status" value="accepted" className="ly-btn ly-btn-primary text-xs min-h-8">
                      Accept
                    </button>
                    <button type="submit" name="status" value="needs_details" className="ly-btn ly-btn-secondary text-xs min-h-8">
                      Ask for details
                    </button>
                    <button type="submit" name="status" value="rejected" className="ly-btn ly-btn-secondary text-xs min-h-8">
                      Reject
                    </button>
                  </form>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="ly-card space-y-4">
          <h2 className="text-lg font-semibold m-0">Scope and create Lycanor project</h2>
          <form action={createProjectAction} className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <select aria-label="Linked client request" name="clientRequestId" className="ly-select">
                <option value="">Standalone internal project</option>
                {rlsData.requests.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title}
                  </option>
                ))}
              </select>
              <input type="text" name="title" required minLength={4} placeholder="Project title" className="ly-input" />
            </div>
            <input type="text" name="scopeSummary" required minLength={10} placeholder="Scope summary" className="ly-input" />
            <textarea name="requirements" rows={3} required minLength={10} placeholder="Detailed requirements" className="ly-textarea" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <input type="text" name="taskTitle" placeholder="Initial task title (optional)" className="ly-input" />
              <input type="text" name="taskDescription" placeholder="Initial task description" className="ly-input" />
            </div>
            <button type="submit" className="ly-btn ly-btn-primary">
              Create Lycanor project
            </button>
          </form>
        </section>

        <section className="ly-card space-y-4">
          <h2 className="text-lg font-semibold m-0">Team selection, verified-skill match, payouts, and digests</h2>

          <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--color-surface-muted)] text-xs space-y-1">
            <strong>Verified skill recommendations (human decision required):</strong>
            {users
              .filter((u) => u.role === "student")
              .map((student) => {
                const skills = verifiedSkills
                  .filter((s) => s.userId === student.id)
                  .map((s) => s.skillName);
                return (
                  <div key={student.id}>
                    {student.name}: {skills.length > 0 ? skills.join(", ") : "No verified skills yet"}
                  </div>
                );
              })}
          </div>

          {rlsData.projects.length > 0 && (
            <>
              <form action={assignMemberAction} className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <select name="projectId" aria-label="Project" className="ly-select">
                  {rlsData.projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
                <select name="userId" aria-label="User" className="ly-select">
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.role})
                    </option>
                  ))}
                </select>
                <select name="memberRole" aria-label="Member role" className="ly-select">
                  <option value="student">Student</option>
                  <option value="reviewer">Reviewer</option>
                </select>
                <button type="submit" className="ly-btn ly-btn-primary">
                  Assign to project
                </button>
              </form>

              {rlsData.members.length > 0 && (
                <div className="space-y-2 border-t border-[var(--color-border)] pt-3">
                  <h3 className="text-sm font-semibold m-0">Payout status records</h3>
                  {rlsData.members.map((m) => {
                    const memberUser = users.find((u) => u.id === m.userId);
                    const memberProj = rlsData.projects.find((p) => p.id === m.projectId);
                    return (
                      <form key={m.id} action={updatePayoutAction} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                        <input type="hidden" name="projectId" value={m.projectId} />
                        <input type="hidden" name="userId" value={m.userId} />
                        <span>
                          {memberProj?.title ?? m.projectId}: {memberUser?.name ?? m.userId} ({m.memberRole}) - {m.payoutStatus}
                        </span>
                        <div className="flex items-center gap-2">
                          <select name="payoutStatus" aria-label="Payout status" defaultValue={m.payoutStatus} className="ly-select w-auto min-w-[120px]">
                            <option value="pending">pending</option>
                            <option value="approved">approved</option>
                            <option value="paid">paid</option>
                          </select>
                          <button type="submit" className="ly-btn ly-btn-secondary text-xs min-h-8">
                            Update
                          </button>
                        </div>
                      </form>
                    );
                  })}
                </div>
              )}

              <form action={draftDigestAction} className="space-y-3 border-t border-[var(--color-border)] pt-4">
                <h3 className="text-sm font-semibold m-0">Draft client email digest</h3>
                <select name="projectId" aria-label="Digest project" className="ly-select max-w-[360px]">
                  {rlsData.projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
                <input type="text" name="subject" required minLength={5} placeholder="Digest subject" className="ly-input" />
                <textarea name="body" rows={3} required minLength={20} placeholder="Progress summary for client" className="ly-textarea" />
                <button type="submit" className="ly-btn ly-btn-secondary">
                  Save draft digest
                </button>
              </form>

              {rlsData.digests.length > 0 && (
                <div className="space-y-2">
                  {rlsData.digests.map((d) => (
                    <form key={d.id} action={approveSendDigestAction} className="p-3 rounded-[var(--radius-sm)] border border-[var(--color-border)] flex flex-wrap items-center justify-between gap-3 text-sm">
                      <input type="hidden" name="digestId" value={d.id} />
                      <span>
                        <strong>{d.subject}</strong> ({d.status})
                      </span>
                      {d.status !== "sent" && (
                        <button type="submit" className="ly-btn ly-btn-primary text-xs min-h-8">
                          Approve and send to client
                        </button>
                      )}
                    </form>
                  ))}
                </div>
              )}
            </>
          )}
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="ly-card space-y-3">
            <h2 className="text-lg font-semibold m-0">Add catalog service</h2>
            <form action={createServiceAction} className="space-y-2">
              <input type="text" name="slug" required placeholder="Slug (e.g. ui-design)" className="ly-input" />
              <input type="text" name="title" required placeholder="Title" className="ly-input" />
              <input type="text" name="summary" required placeholder="Short summary" className="ly-input" />
              <textarea name="description" rows={2} required placeholder="Full description" className="ly-textarea" />
              <input type="text" name="deliverables" required placeholder="Deliverables" className="ly-input" />
              <button type="submit" className="ly-btn ly-btn-primary text-sm">
                Add service
              </button>
            </form>
          </section>

          <section className="ly-card space-y-3">
            <h2 className="text-lg font-semibold m-0">Moderation and underage compliance</h2>
            {reports.length === 0 ? (
              <p className="text-sm text-[var(--color-text-muted)] m-0">No post reports.</p>
            ) : (
              reports.map((rep) => (
                <form key={rep.id} action={removeReportedPostAction} className="p-3 rounded-[var(--radius-sm)] border border-[var(--color-border)] space-y-1 text-sm">
                  <input type="hidden" name="postId" value={rep.postId} />
                  <strong>{rep.postTitle}</strong> ({rep.postStatus})
                  <p className="text-xs text-[var(--color-text-muted)] m-0">Reason: {rep.reason}</p>
                  {rep.postStatus === "published" && (
                    <button type="submit" className="ly-btn ly-btn-secondary text-xs min-h-8 mt-1">
                      Remove post
                    </button>
                  )}
                </form>
              ))
            )}

            <form action={suspendUnderageUserAction} className="space-y-2 border-t border-[var(--color-border)] pt-3">
              <h3 className="text-sm font-semibold m-0">Suspend discovered underage account</h3>
              <select name="userId" aria-label="Account to suspend" className="ly-select">
                {users
                  .filter((u) => u.id !== session.user.id)
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.email})
                    </option>
                  ))}
              </select>
              <button type="submit" className="ly-btn ly-btn-secondary text-xs text-[var(--color-danger)]">
                Suspend underage and purge PII
              </button>
            </form>
          </section>
        </div>

        <section className="ly-card space-y-2">
          <h2 className="text-lg font-semibold m-0">Recent admin audit log</h2>
          {rlsData.auditLogs.length === 0 ? (
            <p className="text-sm text-[var(--color-text-muted)] m-0">No audit entries recorded yet.</p>
          ) : (
            <ul className="list-none p-0 m-0 space-y-1 text-xs font-mono">
              {rlsData.auditLogs.map((log) => (
                <li key={log.id}>
                  {new Date(log.createdAt).toISOString()} | {log.action} | {log.targetType}:{log.targetId}
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </>
  );
}
