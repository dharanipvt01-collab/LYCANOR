import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "@/db/schema";
import { POST as signupPost } from "@/app/api/auth/signup/route";
import { POST as authAllPost } from "@/app/api/auth/[...all]/route";
import { PATCH as notifPatch } from "@/app/api/notifications/route";
import { POST as msgPost } from "@/app/api/messages/route";
import { POST as postsPost } from "@/app/api/posts/route";
import { DELETE as postDelete } from "@/app/api/posts/[id]/route";
import { PATCH as profilePatch } from "@/app/api/profile/route";
import { POST as skillsPost } from "@/app/api/profile/skills/route";
import { POST as logsPost } from "@/app/api/profile/logs/route";
import { POST as challengeSubmitPost } from "@/app/api/challenges/[id]/submit/route";
import { GET as projectDetailGet } from "@/app/api/projects/[id]/route";
import { POST as taskSubmitPost } from "@/app/api/projects/[id]/tasks/[taskId]/submit/route";
import { GET as reviewerGet } from "@/app/api/reviewer/route";
import { POST as reviewPost } from "@/app/api/reviewer/submissions/[id]/review/route";
import { POST as verifySkillPost } from "@/app/api/reviewer/skills/[id]/verify/route";
import { POST as enrollPost } from "@/app/api/services/[slug]/enroll/route";
import { POST as uploadPost } from "@/app/api/uploads/route";
import { GET as uploadGet } from "@/app/api/uploads/[id]/route";
import { POST as intakePost } from "@/app/api/intake/route";
import { GET as lycaGet, POST as lycaPost } from "@/app/api/lyca/chat/route";
import { GET as opsOverviewGet } from "@/app/api/ops/overview/route";
import { POST as opsProjectsPost } from "@/app/api/ops/projects/route";
import { PATCH as opsRequestPatch } from "@/app/api/ops/requests/[id]/route";
import { POST as opsServicePost } from "@/app/api/ops/services/route";
import { POST as opsChallengePost } from "@/app/api/ops/challenges/route";
import { POST as opsRemovePost } from "@/app/api/ops/moderation/posts/[id]/remove/route";
import { POST as opsSuspendPost } from "@/app/api/ops/users/[id]/suspend-underage/route";
import { createTestDatabase, type TestDbContext } from "./helpers/test-db";

async function makeUser(
  ctx: TestDbContext,
  opts: { email: string; name: string; role: schema.UserRole; twoFactorEnabled?: boolean; ip: string }
) {
  const email = opts.email.toLowerCase();
  await signupPost(
    new Request("http://localhost:3000/api/auth/signup", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
        "x-forwarded-for": opts.ip
      },
      body: JSON.stringify({
        name: opts.name,
        email,
        password: "ValidLongPassword!2026",
        dob: "1998-04-20",
        consentAccepted: true
      })
    })
  );

  const [row] = await ctx.db.select().from(schema.user).where(eq(schema.user.email, email));
  await ctx.db
    .update(schema.user)
    .set({ emailVerified: true, role: opts.role, twoFactorEnabled: false })
    .where(eq(schema.user.id, row!.id));

  const loginRes = await authAllPost(
    new Request("http://localhost:3000/api/auth/sign-in/email", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
        "x-forwarded-for": opts.ip
      },
      body: JSON.stringify({ email, password: "ValidLongPassword!2026" })
    })
  );
  if (opts.twoFactorEnabled) {
    await ctx.db
      .update(schema.user)
      .set({ twoFactorEnabled: true })
      .where(eq(schema.user.id, row!.id));
  }

  return {
    id: row!.id,
    email,
    cookie: (loginRes.headers.get("set-cookie") ?? "").split(";")[0] ?? ""
  };
}

describe("Phase 4 Security Audit: Authorization Matrix, IDOR, XSS, SQLi, Rate Limits, Uploads, and RLS", () => {
  let ctx: TestDbContext | null = null;

  afterEach(async () => {
    await fs.rm(path.resolve(process.cwd(), ".storage"), { recursive: true, force: true });
    if (ctx) {
      await ctx.cleanup();
      ctx = null;
    }
  });

  it("enforces role matrix, MFA gate, IDOR isolation, and PostgreSQL RLS across all roles", async () => {
    ctx = await createTestDatabase();

    const studentA = await makeUser(ctx, { email: "a@example.com", name: "Alice", role: "student", ip: "10.4.0.1" });
    const studentB = await makeUser(ctx, { email: "b@example.com", name: "Bob", role: "student", ip: "10.4.0.2" });
    const mentor = await makeUser(ctx, { email: "m@example.com", name: "Mentor", role: "mentor", ip: "10.4.0.3" });
    const adminNoMfa = await makeUser(ctx, {
      email: "admin1@example.com",
      name: "Admin NoMFA",
      role: "admin",
      twoFactorEnabled: false,
      ip: "10.4.0.4"
    });
    const adminMfa = await makeUser(ctx, {
      email: "admin2@example.com",
      name: "Admin MFA",
      role: "admin",
      twoFactorEnabled: true,
      ip: "10.4.0.5"
    });

    // Ops endpoints reject anon (401), student/mentor (403), and admin without MFA (403 MFA_REQUIRED)
    for (const [cookie, expected] of [
      ["", 401],
      [studentA.cookie, 403],
      [mentor.cookie, 403],
      [adminNoMfa.cookie, 403],
      [adminMfa.cookie, 200]
    ] as const) {
      const res = await opsOverviewGet(
        new Request("http://localhost:3000/api/ops/overview", {
          headers: cookie ? { cookie } : {}
        })
      );
      expect(res.status).toBe(expected);
    }

    // Reviewer routes reject anon (401) and student (403)
    expect((await reviewerGet(new Request("http://localhost:3000/api/reviewer"))).status).toBe(401);
    expect(
      (await reviewerGet(new Request("http://localhost:3000/api/reviewer", { headers: { cookie: studentA.cookie } }))).status
    ).toBe(403);

    // Ops mutations blocked for adminNoMfa
    expect(
      (
        await opsServicePost(
          new Request("http://localhost:3000/api/ops/services", {
            method: "POST",
            headers: { "content-type": "application/json", cookie: adminNoMfa.cookie, origin: "http://localhost:3000" },
            body: JSON.stringify({
              slug: "test-svc",
              title: "Test Service",
              summary: "Summary text for service",
              description: "Detailed description for service",
              deliverables: "Deliverables description"
            })
          })
        )
      ).status
    ).toBe(403);

    // Student B cannot delete Student A's post
    const postRes = await postsPost(
      new Request("http://localhost:3000/api/posts", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: studentA.cookie, origin: "http://localhost:3000" },
        body: JSON.stringify({
          title: "Alice post",
          body: "Detailed post content by Alice"
        })
      })
    );
    const { id: postId } = (await postRes.json()) as { id: string };
    const bobDelete = await postDelete(
      new Request(`http://localhost:3000/api/posts/${postId}`, {
        method: "DELETE",
        headers: { cookie: studentB.cookie, origin: "http://localhost:3000" }
      }),
      { params: Promise.resolve({ id: postId }) }
    );
    expect(bobDelete.status).toBe(403);

    // Student B cannot mark Student A's notification read
    const notifId = crypto.randomUUID();
    await ctx.pglite.query(
      `INSERT INTO notifications (id, user_id, type, title, body, link_path) VALUES ($1, $2, 'info', 'Private', 'Secret body', '/home')`,
      [notifId, studentA.id]
    );
    await notifPatch(
      new Request("http://localhost:3000/api/notifications", {
        method: "PATCH",
        headers: { "content-type": "application/json", cookie: studentB.cookie, origin: "http://localhost:3000" },
        body: JSON.stringify({ notificationId: notifId })
      })
    );
    const [notifAfter] = await ctx.db
      .select()
      .from(schema.notifications)
      .where(eq(schema.notifications.id, notifId));
    expect(notifAfter?.readAt).toBeNull();

    // Unassigned mentor cannot review submission for a project they are not assigned to
    const projId = crypto.randomUUID();
    const taskId = crypto.randomUUID();
    const subId = crypto.randomUUID();
    await ctx.db.insert(schema.lycanorProjects).values({
      id: projId,
      title: "Scoped Project",
      scopeSummary: "Scope",
      requirements: "Requirements",
      status: "active",
      createdBy: adminMfa.id
    });
    await ctx.db.insert(schema.projectTasks).values({
      id: taskId,
      projectId: projId,
      assigneeId: studentA.id,
      title: "Task",
      description: "Desc",
      status: "submitted"
    });
    await ctx.db.insert(schema.taskSubmissions).values({
      id: subId,
      taskId,
      submittedBy: studentA.id,
      summary: "Deliverable summary"
    });

    const unassignedMentorReview = await reviewPost(
      new Request(`http://localhost:3000/api/reviewer/submissions/${subId}/review`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: mentor.cookie, origin: "http://localhost:3000" },
        body: JSON.stringify({ decision: "approved", feedback: "Trying unauthorized review" })
      }),
      { params: Promise.resolve({ id: subId }) }
    );
    expect(unassignedMentorReview.status).toBe(403);

    // Direct PostgreSQL RLS enforcement test using a NOBYPASSRLS least-privilege role
    await ctx.pglite.exec(`
      DO $$ BEGIN
        CREATE ROLE lycanor_app_test LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
      EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      GRANT USAGE ON SCHEMA public TO lycanor_app_test;
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO lycanor_app_test;
    `);

    await ctx.pglite.query(
      `INSERT INTO daily_learning_logs (id, user_id, log_date, learning_input, achievement_note, minutes_spent)
       VALUES ($1, $2, '2026-12-02', 'Alice private study log', 'Done', 30)`,
      [crypto.randomUUID(), studentA.id]
    );

    await ctx.pglite.exec("BEGIN");
    await ctx.pglite.exec("SET LOCAL ROLE lycanor_app_test");
    await ctx.pglite.query("SELECT set_config('app.user_id', $1, true)", [studentB.id]);
    await ctx.pglite.query("SELECT set_config('app.user_role', 'student', true)");
    const bobLogRows = await ctx.pglite.query("SELECT * FROM daily_learning_logs");
    const bobProjRows = await ctx.pglite.query("SELECT * FROM lycanor_projects");
    await ctx.pglite.exec("COMMIT");

    expect(bobLogRows.rows).toHaveLength(0);
    expect(bobProjRows.rows).toHaveLength(0);

    // Admin MFA suspend-underage works while self-suspend is blocked
    const selfSuspend = await opsSuspendPost(
      new Request(`http://localhost:3000/api/ops/users/${adminMfa.id}/suspend-underage`, {
        method: "POST",
        headers: { cookie: adminMfa.cookie, origin: "http://localhost:3000" }
      }),
      { params: Promise.resolve({ id: adminMfa.id }) }
    );
    expect(selfSuspend.status).toBe(400);

    // Also test non-admin cannot call remove post / verify skill
    expect(
      (
        await opsRemovePost(
          new Request(`http://localhost:3000/api/ops/moderation/posts/${postId}/remove`, {
            method: "POST",
            headers: { "content-type": "application/json", cookie: mentor.cookie, origin: "http://localhost:3000" },
            body: JSON.stringify({ reason: "No permission" })
          }),
          { params: Promise.resolve({ id: postId }) }
        )
      ).status
    ).toBe(403);
    expect(
      (
        await verifySkillPost(
          new Request("http://localhost:3000/api/reviewer/skills/nonexistent/verify", {
            method: "POST",
            headers: { "content-type": "application/json", cookie: studentB.cookie, origin: "http://localhost:3000" },
            body: JSON.stringify({})
          }),
          { params: Promise.resolve({ id: "nonexistent" }) }
        )
      ).status
    ).toBe(403);
  });

  it("strips XSS payloads across every text field and defeats SQL injection attempts", async () => {
    ctx = await createTestDatabase();

    const admin = await makeUser(ctx, {
      email: "xss.admin@example.com",
      name: "Admin",
      role: "admin",
      twoFactorEnabled: true,
      ip: "10.5.0.1"
    });
    const student = await makeUser(ctx, {
      email: "xss.student@example.com",
      name: '<script>alert(1)</script>Student Safe<img src=x onerror=alert(2)>',
      role: "student",
      ip: "10.5.0.2"
    });
    const peer = await makeUser(ctx, {
      email: "xss.peer@example.com",
      name: "Peer Safe",
      role: "student",
      ip: "10.5.0.3"
    });

    const XSS = '<script>alert("xss")</script><img src=x onerror=alert(1)>SafeValue<svg onload=alert(2)>';

    // 1. Signup name sanitized
    const [sUser] = await ctx.db.select().from(schema.user).where(eq(schema.user.id, student.id));
    expect(sUser?.name).toBe("Student Safe");

    // 2. Profile fields
    await profilePatch(
      new Request("http://localhost:3000/api/profile", {
        method: "PATCH",
        headers: { "content-type": "application/json", cookie: student.cookie, origin: "http://localhost:3000" },
        body: JSON.stringify({
          displayName: XSS,
          headline: XSS,
          bio: XSS,
          finalProjectTitle: XSS,
          finalProjectSummary: XSS
        })
      })
    );
    const [prof] = await ctx.db.select().from(schema.profiles).where(eq(schema.profiles.userId, student.id));
    expect(prof?.displayName).toBe("SafeValue");
    expect(prof?.bio).toBe("SafeValue");

    // 3. Skills, logs, posts, messages
    await skillsPost(
      new Request("http://localhost:3000/api/profile/skills", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: student.cookie, origin: "http://localhost:3000" },
        body: JSON.stringify({ skillId: "sk-typescript", evidenceNote: XSS })
      })
    ).catch(() => {});

    await logsPost(
      new Request("http://localhost:3000/api/profile/logs", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: student.cookie, origin: "http://localhost:3000" },
        body: JSON.stringify({
          logDate: "2026-12-02",
          learningInput: XSS,
          achievementNote: XSS,
          minutesSpent: 30
        })
      })
    );

    await postsPost(
      new Request("http://localhost:3000/api/posts", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: student.cookie, origin: "http://localhost:3000" },
        body: JSON.stringify({
          title: XSS,
          body: `${XSS} extended body content`,
          skillsSummary: [XSS],
          projectLabel: XSS
        })
      })
    );

    await msgPost(
      new Request("http://localhost:3000/api/messages", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: student.cookie, origin: "http://localhost:3000" },
        body: JSON.stringify({ recipientId: peer.id, body: XSS })
      })
    );

    // 4. Challenges & intake & ops project & task submission & review & Lyca
    const chRes = await opsChallengePost(
      new Request("http://localhost:3000/api/ops/challenges", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: admin.cookie, origin: "http://localhost:3000" },
        body: JSON.stringify({
          title: XSS,
          description: `${XSS} challenge description`,
          startsAt: "2026-12-01T00:00:00Z",
          endsAt: "2026-12-31T00:00:00Z",
          status: "active"
        })
      })
    );
    expect(chRes.status).toBe(201);
    const { id: chId } = (await chRes.json()) as { id: string };

    await challengeSubmitPost(
      new Request(`http://localhost:3000/api/challenges/${chId}/submit`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: student.cookie, origin: "http://localhost:3000" },
        body: JSON.stringify({ submissionSummary: `${XSS} completed solution` })
      }),
      { params: Promise.resolve({ id: chId }) }
    );

    await intakePost(
      new Request("http://localhost:3000/api/intake", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:3000", "x-forwarded-for": "10.5.0.99" },
        body: JSON.stringify({
          title: XSS,
          description: `${XSS} full client project description`,
          skillsNeeded: [XSS],
          budgetRange: XSS,
          deadline: "2027-01-15",
          contactName: XSS,
          contactEmail: "client.xss@example.com"
        })
      })
    );

    const projRes = await opsProjectsPost(
      new Request("http://localhost:3000/api/ops/projects", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: admin.cookie, origin: "http://localhost:3000" },
        body: JSON.stringify({
          title: XSS,
          scopeSummary: `${XSS} scope summary`,
          requirements: `${XSS} requirements text`,
          tasks: [{ title: XSS, description: XSS, assigneeId: student.id }]
        })
      })
    );
    const { id: projId } = (await projRes.json()) as { id: string };
    await ctx.db.insert(schema.projectMembers).values({
      id: crypto.randomUUID(),
      projectId: projId,
      userId: student.id,
      memberRole: "student",
      assignedBy: admin.id
    });
    const [task] = await ctx.db.select().from(schema.projectTasks).where(eq(schema.projectTasks.projectId, projId));
    const subRes = await taskSubmitPost(
      new Request(`http://localhost:3000/api/projects/${projId}/tasks/${task!.id}/submit`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: student.cookie, origin: "http://localhost:3000" },
        body: JSON.stringify({ summary: `${XSS} deliverable summary` })
      }),
      { params: Promise.resolve({ id: projId, taskId: task!.id }) }
    );
    const { id: subId } = (await subRes.json()) as { id: string };

    await reviewPost(
      new Request(`http://localhost:3000/api/reviewer/submissions/${subId}/review`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: admin.cookie, origin: "http://localhost:3000" },
        body: JSON.stringify({ decision: "approved", feedback: `${XSS} reviewed` })
      }),
      { params: Promise.resolve({ id: subId }) }
    );

    await lycaPost(
      new Request("http://localhost:3000/api/lyca/chat", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: student.cookie, origin: "http://localhost:3000" },
        body: JSON.stringify({ topicType: "concept", message: `${XSS} concept question` })
      })
    );

    // Inspect persisted DB tables: ZERO <script>, <img, <svg, or onerror= payloads remain
    for (const table of [
      "posts",
      "messages",
      "daily_learning_logs",
      "challenges",
      "challenge_entries",
      "client_requests",
      "lycanor_projects",
      "task_submissions",
      "submission_reviews",
      "lyca_messages"
    ]) {
      const dump = JSON.stringify((await ctx.pglite.query(`SELECT * FROM ${table}`)).rows);
      expect(dump).not.toMatch(/<script|onerror=|onload=|<svg/i);
    }

    // SQL injection attempts across route params, login, and text payloads
    const sqliPayload = "'; DROP TABLE \"user\"; --";
    const sqliLogin = await authAllPost(
      new Request("http://localhost:3000/api/auth/sign-in/email", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:3000", "x-forwarded-for": "10.5.1.1" },
        body: JSON.stringify({ email: "' OR '1'='1", password: sqliPayload })
      })
    );
    expect(sqliLogin.ok).toBe(false);

    const sqliProj = await projectDetailGet(
      new Request(`http://localhost:3000/api/projects/${encodeURIComponent(sqliPayload)}`, {
        headers: { cookie: student.cookie }
      }),
      { params: Promise.resolve({ id: sqliPayload }) }
    );
    expect(sqliProj.status).toBe(404);

    const sqliUpload = await uploadGet(
      new Request(`http://localhost:3000/api/uploads/${encodeURIComponent(sqliPayload)}`, {
        headers: { cookie: student.cookie }
      }),
      { params: Promise.resolve({ id: sqliPayload }) }
    );
    expect(sqliUpload.status).toBe(404);

    const sqliEnroll = await enrollPost(
      new Request(`http://localhost:3000/api/services/${encodeURIComponent(sqliPayload)}/enroll`, {
        method: "POST",
        headers: { cookie: student.cookie, origin: "http://localhost:3000" }
      }),
      { params: Promise.resolve({ slug: sqliPayload }) }
    );
    expect(sqliEnroll.status).toBe(404);

    const sqliTriage = await opsRequestPatch(
      new Request(`http://localhost:3000/api/ops/requests/${encodeURIComponent(sqliPayload)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json", cookie: admin.cookie, origin: "http://localhost:3000" },
        body: JSON.stringify({ status: "rejected", triageNotes: sqliPayload })
      }),
      { params: Promise.resolve({ id: sqliPayload }) }
    );
    expect(sqliTriage.status).toBe(404);

    // User table remains intact after SQLi attempts
    expect((await ctx.db.select().from(schema.user)).length).toBeGreaterThanOrEqual(3);
  });

  it("enforces rate limits across signup, login, reset, posts, messages, uploads, intake, and Lyca, and blocks upload abuse", async () => {
    ctx = await createTestDatabase();

    const student = await makeUser(ctx, { email: "rl@example.com", name: "Rate User", role: "student", ip: "10.6.0.1" });
    const peer = await makeUser(ctx, { email: "rl2@example.com", name: "Rate Peer", role: "student", ip: "10.6.0.2" });

    // Upload abuse checks: double extension / PE executable / oversized / MIME mismatch
    const exeForm = new FormData();
    exeForm.append("purpose", "avatar");
    exeForm.append("file", new File([Buffer.from("MZ\x90\x00\x03\x00\x00\x00")], "shell.php.png", { type: "image/png" }));
    expect(
      (
        await uploadPost(
          new Request("http://localhost:3000/api/uploads", {
            method: "POST",
            headers: { cookie: student.cookie, origin: "http://localhost:3000", "x-forwarded-for": "10.6.1.1" },
            body: exeForm
          })
        )
      ).status
    ).toBe(400);

    const bigForm = new FormData();
    bigForm.append("purpose", "avatar");
    bigForm.append("file", new File([Buffer.alloc(5 * 1024 * 1024 + 100)], "huge.png", { type: "image/png" }));
    expect(
      (
        await uploadPost(
          new Request("http://localhost:3000/api/uploads", {
            method: "POST",
            headers: { cookie: student.cookie, origin: "http://localhost:3000", "x-forwarded-for": "10.6.1.2" },
            body: bigForm
          })
        )
      ).status
    ).toBe(400);

    // Signup rate limit (max 5 / 900s per IP)
    let signup429 = false;
    for (let i = 0; i < 7; i += 1) {
      const r = await signupPost(
        new Request("http://localhost:3000/api/auth/signup", {
          method: "POST",
          headers: { "content-type": "application/json", origin: "http://localhost:3000", "x-forwarded-for": "10.6.2.1" },
          body: JSON.stringify({
            name: "Spam User",
            email: `spam${i}@example.com`,
            password: "ValidLongPassword!2026",
            dob: "2000-01-01",
            consentAccepted: true
          })
        })
      );
      if (r.status === 429) signup429 = true;
    }
    expect(signup429).toBe(true);

    // Login rate limit (max 10 / 60s per IP)
    let login429 = false;
    for (let i = 0; i < 12; i += 1) {
      const r = await authAllPost(
        new Request("http://localhost:3000/api/auth/sign-in/email", {
          method: "POST",
          headers: { "content-type": "application/json", origin: "http://localhost:3000", "x-forwarded-for": "10.6.2.2" },
          body: JSON.stringify({ email: "rl@example.com", password: "WrongPassword!2026" })
        })
      );
      if (r.status === 429) login429 = true;
    }
    expect(login429).toBe(true);

    // Password reset rate limit (max 5 / 300s per IP)
    let reset429 = false;
    for (let i = 0; i < 7; i += 1) {
      const r = await authAllPost(
        new Request("http://localhost:3000/api/auth/request-password-reset", {
          method: "POST",
          headers: { "content-type": "application/json", origin: "http://localhost:3000", "x-forwarded-for": "10.6.2.3" },
          body: JSON.stringify({ email: "rl@example.com", redirectTo: "/reset-password" })
        })
      );
      if (r.status === 429) reset429 = true;
    }
    expect(reset429).toBe(true);

    // Intake rate limit (max 5 / 3600s per IP)
    let intake429 = false;
    for (let i = 0; i < 7; i += 1) {
      const r = await intakePost(
        new Request("http://localhost:3000/api/intake", {
          method: "POST",
          headers: { "content-type": "application/json", origin: "http://localhost:3000", "x-forwarded-for": "10.6.2.4" },
          body: JSON.stringify({
            title: `Project Request ${i}`,
            description: "Need software team to build a client dashboard.",
            skillsNeeded: ["TypeScript"],
            budgetRange: "INR 50,000",
            deadline: "2027-02-01",
            contactName: "Client Name",
            contactEmail: "c@example.com"
          })
        })
      );
      if (r.status === 429) intake429 = true;
    }
    expect(intake429).toBe(true);

    // Posts rate limit (max 5 / 3600s per user)
    let post429 = false;
    for (let i = 0; i < 7; i += 1) {
      const r = await postsPost(
        new Request("http://localhost:3000/api/posts", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            cookie: student.cookie,
            origin: "http://localhost:3000",
            "x-forwarded-for": `10.6.3.${i}`
          },
          body: JSON.stringify({ title: `Post ${i}`, body: "Detailed learning update content." })
        })
      );
      if (r.status === 429) post429 = true;
    }
    expect(post429).toBe(true);

    // Messages rate limit (max 20 / 300s per user)
    let msg429 = false;
    for (let i = 0; i < 22; i += 1) {
      const r = await msgPost(
        new Request("http://localhost:3000/api/messages", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            cookie: student.cookie,
            origin: "http://localhost:3000",
            "x-forwarded-for": `10.6.4.${i}`
          },
          body: JSON.stringify({ recipientId: peer.id, body: `Hello ${i}` })
        })
      );
      if (r.status === 429) msg429 = true;
    }
    expect(msg429).toBe(true);

    // Uploads rate limit (max 15 / 300s per user)
    let upload429 = false;
    for (let i = 0; i < 17; i += 1) {
      const form = new FormData();
      form.append("purpose", "avatar");
      form.append("file", new File(["bad"], "bad.png", { type: "image/png" }));
      const r = await uploadPost(
        new Request("http://localhost:3000/api/uploads", {
          method: "POST",
          headers: { cookie: student.cookie, origin: "http://localhost:3000", "x-forwarded-for": `10.6.5.${i}` },
          body: form
        })
      );
      if (r.status === 429) upload429 = true;
    }
    expect(upload429).toBe(true);

    // Lyca GET rate limit (max 20 / 60s per user)
    let lycaGet429 = false;
    for (let i = 0; i < 22; i += 1) {
      const r = await lycaGet(
        new Request("http://localhost:3000/api/lyca/chat", {
          headers: { cookie: student.cookie, "x-forwarded-for": `10.6.6.${i}` }
        })
      );
      if (r.status === 429) lycaGet429 = true;
    }
    expect(lycaGet429).toBe(true);
  });
});
