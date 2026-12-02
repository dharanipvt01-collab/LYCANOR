import { notFound, redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { AppNav } from "@/components/AppNav";
import { getDb } from "@/db";
import * as schema from "@/db/schema";
import { getServerSession } from "@/lib/auth/guards";

export default async function PeerProfilePage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
  }

  const { id } = await params;
  const db = getDb();

  const [targetUser] = await db
    .select({
      id: schema.user.id,
      status: schema.user.status,
      displayName: schema.profiles.displayName,
      headline: schema.profiles.headline,
      bio: schema.profiles.bio,
      avatarFileId: schema.profiles.avatarFileId,
      finalProjectTitle: schema.profiles.finalProjectTitle,
      finalProjectSummary: schema.profiles.finalProjectSummary,
      finalProjectVideoId: schema.profiles.finalProjectVideoId
    })
    .from(schema.user)
    .innerJoin(schema.profiles, eq(schema.profiles.userId, schema.user.id))
    .where(and(eq(schema.user.id, id), eq(schema.user.status, "active")))
    .limit(1);

  if (!targetUser) {
    notFound();
  }

  const skills = await db
    .select({
      id: schema.userSkills.id,
      skillName: schema.skills.name,
      verificationStatus: schema.userSkills.verificationStatus
    })
    .from(schema.userSkills)
    .innerJoin(schema.skills, eq(schema.skills.id, schema.userSkills.skillId))
    .where(eq(schema.userSkills.userId, id));

  return (
    <>
      <AppNav activeTab="profile" userRole={session.user.role} userName={session.user.name} />
      <main className="ly-container py-8 space-y-6">
        <article className="ly-card space-y-4 max-w-[760px]">
          <div className="flex items-center gap-4">
            {targetUser.avatarFileId ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`/api/uploads/${targetUser.avatarFileId}`}
                alt={`${targetUser.displayName} photo`}
                className="w-16 h-16 object-cover rounded-[var(--radius-md)] border border-[var(--color-border)]"
              />
            ) : (
              <div className="w-16 h-16 rounded-[var(--radius-md)] bg-[var(--color-surface-muted)] border border-[var(--color-border)] flex items-center justify-center font-semibold">
                {targetUser.displayName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div>
              <h1 className="text-2xl font-semibold m-0">{targetUser.displayName}</h1>
              {targetUser.headline && (
                <p className="text-sm text-[var(--color-text-muted)] mt-1 mb-0">{targetUser.headline}</p>
              )}
            </div>
          </div>

          {targetUser.bio && <p className="m-0 text-sm">{targetUser.bio}</p>}

          <div className="space-y-2 pt-2 border-t border-[var(--color-border)]">
            <h2 className="text-base font-semibold m-0">Skills</h2>
            {skills.length === 0 ? (
              <p className="text-sm text-[var(--color-text-muted)] m-0">No skills listed yet.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {skills.map((sk) => (
                  <span
                    key={sk.id}
                    className={
                      sk.verificationStatus === "verified"
                        ? "text-xs font-semibold px-2.5 py-1 rounded-[var(--radius-sm)] bg-[var(--color-accent-tint)] text-[var(--color-accent)]"
                        : "text-xs px-2.5 py-1 rounded-[var(--radius-sm)] bg-[var(--color-surface-muted)] text-[var(--color-text-muted)]"
                    }
                  >
                    {sk.skillName} ({sk.verificationStatus === "verified" ? "Verified" : "Self-declared"})
                  </span>
                ))}
              </div>
            )}
          </div>

          {(targetUser.finalProjectTitle || targetUser.finalProjectVideoId) && (
            <div className="space-y-2 pt-2 border-t border-[var(--color-border)]">
              <h2 className="text-base font-semibold m-0">
                Final project{targetUser.finalProjectTitle ? `: ${targetUser.finalProjectTitle}` : ""}
              </h2>
              {targetUser.finalProjectSummary && (
                <p className="text-sm text-[var(--color-text-muted)] m-0">
                  {targetUser.finalProjectSummary}
                </p>
              )}
              {targetUser.finalProjectVideoId && (
                <video
                  controls
                  className="w-full max-w-[520px] rounded-[var(--radius-md)] border border-[var(--color-border)]"
                  src={`/api/uploads/${targetUser.finalProjectVideoId}`}
                />
              )}
            </div>
          )}
        </article>
      </main>
    </>
  );
}
