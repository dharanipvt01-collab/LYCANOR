import { afterEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "@/db/schema";
import { POST as signupPost } from "@/app/api/auth/signup/route";
import { POST as authAllPost } from "@/app/api/auth/[...all]/route";
import { GET as servicesGet } from "@/app/api/services/route";
import { POST as enrollPost } from "@/app/api/services/[slug]/enroll/route";
import { GET as homeGet } from "@/app/api/home/route";
import { POST as logsPost } from "@/app/api/profile/logs/route";
import { POST as skillsPost } from "@/app/api/profile/skills/route";
import { POST as postsPost } from "@/app/api/posts/route";
import { POST as reportPost } from "@/app/api/posts/[id]/report/route";
import { POST as intakePost } from "@/app/api/intake/route";
import { GET as opsOverviewGet } from "@/app/api/ops/overview/route";
import { POST as opsCreateProjectPost } from "@/app/api/ops/projects/route";
import { PATCH as opsUpdateProjectPatch } from "@/app/api/ops/projects/[id]/route";
import { GET as opsRecommendGet } from "@/app/api/ops/projects/[id]/recommendations/route";
import { POST as opsAssignMemberPost } from "@/app/api/ops/projects/[id]/members/route";
import { PATCH as opsPayoutPatch } from "@/app/api/ops/projects/[id]/payouts/route";
import { POST as opsDraftDigestPost } from "@/app/api/ops/projects/[id]/digests/route";
import { POST as opsApproveDigestPost } from "@/app/api/ops/digests/[id]/approve/route";
import { POST as opsRemovePost } from "@/app/api/ops/moderation/posts/[id]/remove/route";
import { GET as projectsGet } from "@/app/api/projects/route";
import { GET as projectDetailGet } from "@/app/api/projects/[id]/route";
import { POST as taskSubmitPost } from "@/app/api/projects/[id]/tasks/[taskId]/submit/route";
import { POST as reviewPost } from "@/app/api/reviewer/submissions/[id]/review/route";
import { POST as verifySkillPost } from "@/app/api/reviewer/skills/[id]/verify/route";
import { GET as exportGet } from "@/app/api/account/export/route";
import { POST as deleteAccountPost } from "@/app/api/account/delete/route";
import { getTestEmailOutbox } from "@/lib/email";
import { createTestDatabase, type TestDbContext } from "./helpers/test-db";

async function createVerifiedUser(
  ctx: TestDbContext,
  opts: { email: string; name: string; role?: schema.UserRole; twoFactorEnabled?: boolean; ip: string }
) {
  const email = opts.email.toLowerCase();
  const signup = await signupPost(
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
        dob: "1999-05-15",
        consentAccepted: true
      })
    })
  );
  expect(signup.status).toBe(201);

  const [row] = await ctx.db.select().from(schema.user).where(eq(schema.user.email, email));
  await ctx.db
    .update(schema.user)
    .set({
      emailVerified: true,
      role: opts.role ?? "student",
      twoFactorEnabled: false
    })
    .where(eq(schema.user.id, row!.id));

  const login = await authAllPost(
    new Request("http://localhost:3000/api/auth/sign-in/email", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
        "x-forwarded-for": opts.ip
      },
      body: JSON.stringify({
        email,
        password: "ValidLongPassword!2026"
      })
    })
  );
  expect(login.status).toBe(200);

  if (opts.twoFactorEnabled) {
    await ctx.db
      .update(schema.user)
      .set({ twoFactorEnabled: true })
      .where(eq(schema.user.id, row!.id));
  }

  const cookie = (login.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
  return { id: row!.id, email, cookie };
}

describe("Phase 2 core product workflows, authorization, IDOR isolation, intake, ops, export & deletion", () => {
  let ctx: TestDbContext | null = null;

  afterEach(async () => {
    if (ctx) {
      await ctx.cleanup();
      ctx = null;
    }
  });

  it("executes student learning, intake, ops triage/scoping/digests/payouts, reviewer verification, IDOR checks, and export/deletion", async () => {
    ctx = await createTestDatabase();

    const studentA = await createVerifiedUser(ctx, {
      email: "student.a@example.com",
      name: "Student A",
      ip: "10.1.0.1"
    });
    const studentB = await createVerifiedUser(ctx, {
      email: "student.b@example.com",
      name: "Student B",
      ip: "10.1.0.2"
    });
    const mentor = await createVerifiedUser(ctx, {
      email: "mentor@example.com",
      name: "Mentor One",
      role: "mentor",
      ip: "10.1.0.3"
    });
    const admin = await createVerifiedUser(ctx, {
      email: "admin@example.com",
      name: "Staff Admin",
      role: "admin",
      twoFactorEnabled: true,
      ip: "10.1.0.4"
    });

    // 1. Services catalog and student enrollment
    const svcRes = await servicesGet();
    expect(svcRes.status).toBe(200);
    const svcJson = (await svcRes.json()) as { services: Array<{ slug: string; title: string }> };
    expect(svcJson.services.map((s) => s.title)).toEqual(
      expect.arrayContaining(["Full-Stack Web", "MERN", "Video Editing", "Content Creation"])
    );

    const enrollRes = await enrollPost(
      new Request("http://localhost:3000/api/services/full-stack-web/enroll", {
        method: "POST",
        headers: { cookie: studentA.cookie, origin: "http://localhost:3000" }
      }),
      { params: Promise.resolve({ slug: "full-stack-web" }) }
    );
    expect(enrollRes.status).toBe(201);

    // 2. Home dashboard reflects roadmap & tasks; student adds daily log and self-declared skill
    const homeRes = await homeGet(
      new Request("http://localhost:3000/api/home", { headers: { cookie: studentA.cookie } })
    );
    expect(homeRes.status).toBe(200);
    const homeJson = (await homeRes.json()) as { roadmap: { totalSteps: number; todayTask: { title: string } } };
    expect(homeJson.roadmap.totalSteps).toBeGreaterThan(0);
    expect(homeJson.roadmap.todayTask).toBeTruthy();

    const logRes = await logsPost(
      new Request("http://localhost:3000/api/profile/logs", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: studentA.cookie, origin: "http://localhost:3000" },
        body: JSON.stringify({
          logDate: "2026-12-02",
          learningInput: "Practiced PostgreSQL RLS policies and Zod schemas",
          achievementNote: "Completed RLS migration test",
          minutesSpent: 60
        })
      })
    );
    expect(logRes.status).toBe(201);

    const addSkillRes = await skillsPost(
      new Request("http://localhost:3000/api/profile/skills", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: studentA.cookie, origin: "http://localhost:3000" },
        body: JSON.stringify({
          skillId: "sk-typescript",
          evidenceNote: "Built strict TypeScript API validators"
        })
      })
    );
    expect(addSkillRes.status).toBe(201);
    const addSkillJson = (await addSkillRes.json()) as { id: string; verificationStatus: string };
    expect(addSkillJson.verificationStatus).toBe("self_declared");

    // Student cannot verify their own skill or access ops endpoints
    const selfVerifyAttempt = await verifySkillPost(
      new Request(`http://localhost:3000/api/reviewer/skills/${addSkillJson.id}/verify`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: studentA.cookie, origin: "http://localhost:3000" },
        body: JSON.stringify({})
      }),
      { params: Promise.resolve({ id: addSkillJson.id }) }
    );
    expect(selfVerifyAttempt.status).toBe(403);

    const studentOpsAttempt = await opsOverviewGet(
      new Request("http://localhost:3000/api/ops/overview", { headers: { cookie: studentA.cookie } })
    );
    expect(studentOpsAttempt.status).toBe(403);

    // Mentor verifies Student A's skill
    const mentorVerify = await verifySkillPost(
      new Request(`http://localhost:3000/api/reviewer/skills/${addSkillJson.id}/verify`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: mentor.cookie, origin: "http://localhost:3000" },
        body: JSON.stringify({ evidenceNote: "Confirmed in code review" })
      }),
      { params: Promise.resolve({ id: addSkillJson.id }) }
    );
    expect(mentorVerify.status).toBe(200);

    // 3. Posts + reporting + admin removal
    const postRes = await postsPost(
      new Request("http://localhost:3000/api/posts", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: studentA.cookie, origin: "http://localhost:3000" },
        body: JSON.stringify({
          title: "Built TypeScript schema layer",
          body: "Implemented strict Zod validation for all user inputs.",
          serviceId: "svc-fullstack-web",
          skillsSummary: ["TypeScript", "Zod"],
          projectLabel: "Validation Lab"
        })
      })
    );
    expect(postRes.status).toBe(201);
    const { id: postId } = (await postRes.json()) as { id: string };

    const reportRes = await reportPost(
      new Request(`http://localhost:3000/api/posts/${postId}/report`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: studentB.cookie, origin: "http://localhost:3000" },
        body: JSON.stringify({ reason: "Off-topic test report for moderation workflow" })
      }),
      { params: Promise.resolve({ id: postId }) }
    );
    expect(reportRes.status).toBe(201);

    const removeRes = await opsRemovePost(
      new Request(`http://localhost:3000/api/ops/moderation/posts/${postId}/remove`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: admin.cookie, origin: "http://localhost:3000" },
        body: JSON.stringify({ reason: "Removed during staff moderation test" })
      }),
      { params: Promise.resolve({ id: postId }) }
    );
    expect(removeRes.status).toBe(200);

    // 4. Public Client Intake -> Ops Scoping -> Team Recommendations & Assignment -> Deliverable Review -> Digest -> Showcase
    const intakeRes = await intakePost(
      new Request("http://localhost:3000/api/intake", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
          "x-forwarded-for": "10.9.9.9"
        },
        body: JSON.stringify({
          title: "Client Inventory Portal",
          description: "Need an internal web dashboard for managing warehouse stock and supplier orders.",
          skillsNeeded: ["TypeScript", "PostgreSQL"],
          budgetRange: "INR 80,000 - 1,20,000",
          deadline: "2027-02-01",
          contactName: "Priya Client",
          contactEmail: "priya.client@company.example"
        })
      })
    );
    expect(intakeRes.status).toBe(201);

    const overviewRes = await opsOverviewGet(
      new Request("http://localhost:3000/api/ops/overview", { headers: { cookie: admin.cookie } })
    );
    expect(overviewRes.status).toBe(200);
    const overview = (await overviewRes.json()) as {
      requests: Array<{ id: string; contactEmail: string }>;
    };
    const intakeId = overview.requests[0]!.id;

    // Showcase without written permission MUST be rejected
    const badShowcaseCreate = await opsCreateProjectPost(
      new Request("http://localhost:3000/api/ops/projects", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: admin.cookie, origin: "http://localhost:3000" },
        body: JSON.stringify({
          clientRequestId: intakeId,
          title: "Warehouse Portal",
          scopeSummary: "Internal stock management dashboard.",
          requirements: "Role-gated inventory tracking and supplier order export.",
          isShowcasePublic: true,
          clientPermissionWritten: false
        })
      })
    );
    expect(badShowcaseCreate.status).toBe(400);

    const createProjRes = await opsCreateProjectPost(
      new Request("http://localhost:3000/api/ops/projects", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: admin.cookie, origin: "http://localhost:3000" },
        body: JSON.stringify({
          clientRequestId: intakeId,
          title: "Warehouse Portal",
          scopeSummary: "Internal stock management dashboard.",
          requirements: "Role-gated inventory tracking and supplier order export.",
          tasks: [{ title: "Build stock API", description: "Create validated inventory endpoints", assigneeId: studentA.id }]
        })
      })
    );
    expect(createProjRes.status).toBe(201);
    const { id: projectId } = (await createProjRes.json()) as { id: string };

    // Recommendations list Student A (verified TypeScript)
    const recRes = await opsRecommendGet(
      new Request(`http://localhost:3000/api/ops/projects/${projectId}/recommendations`, {
        headers: { cookie: admin.cookie }
      }),
      { params: Promise.resolve({ id: projectId }) }
    );
    expect(recRes.status).toBe(200);
    const recJson = (await recRes.json()) as { humanDecisionRequired: boolean; candidates: Array<{ userId: string }> };
    expect(recJson.humanDecisionRequired).toBe(true);
    expect(recJson.candidates[0]?.userId).toBe(studentA.id);

    // Admin assigns Student A and Mentor One (NOT Student B)
    await opsAssignMemberPost(
      new Request(`http://localhost:3000/api/ops/projects/${projectId}/members`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: admin.cookie, origin: "http://localhost:3000" },
        body: JSON.stringify({ userId: studentA.id, memberRole: "student", aiRecommended: true })
      }),
      { params: Promise.resolve({ id: projectId }) }
    );
    await opsAssignMemberPost(
      new Request(`http://localhost:3000/api/ops/projects/${projectId}/members`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: admin.cookie, origin: "http://localhost:3000" },
        body: JSON.stringify({ userId: mentor.id, memberRole: "reviewer", aiRecommended: false })
      }),
      { params: Promise.resolve({ id: projectId }) }
    );

    // IDOR check: Student B cannot see or open the private project
    const bobProjectsRes = await projectsGet(
      new Request("http://localhost:3000/api/projects", { headers: { cookie: studentB.cookie } })
    );
    const bobProjectsJson = (await bobProjectsRes.json()) as { assignedProjects: unknown[]; showcase: unknown[] };
    expect(bobProjectsJson.assignedProjects).toHaveLength(0);
    expect(bobProjectsJson.showcase).toHaveLength(0);

    const bobIdorDetail = await projectDetailGet(
      new Request(`http://localhost:3000/api/projects/${projectId}`, { headers: { cookie: studentB.cookie } }),
      { params: Promise.resolve({ id: projectId }) }
    );
    expect(bobIdorDetail.status).toBe(404);

    // Student A sees project, submits task, Mentor approves
    const aliceDetailRes = await projectDetailGet(
      new Request(`http://localhost:3000/api/projects/${projectId}`, { headers: { cookie: studentA.cookie } }),
      { params: Promise.resolve({ id: projectId }) }
    );
    expect(aliceDetailRes.status).toBe(200);
    const aliceDetail = (await aliceDetailRes.json()) as { tasks: Array<{ id: string }> };
    const taskId = aliceDetail.tasks[0]!.id;

    const submitTaskRes = await taskSubmitPost(
      new Request(`http://localhost:3000/api/projects/${projectId}/tasks/${taskId}/submit`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: studentA.cookie, origin: "http://localhost:3000" },
        body: JSON.stringify({ summary: "Implemented stock CRUD API and verified tests" })
      }),
      { params: Promise.resolve({ id: projectId, taskId }) }
    );
    expect(submitTaskRes.status).toBe(201);
    const { id: submissionId } = (await submitTaskRes.json()) as { id: string };

    const reviewRes = await reviewPost(
      new Request(`http://localhost:3000/api/reviewer/submissions/${submissionId}/review`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: mentor.cookie, origin: "http://localhost:3000" },
        body: JSON.stringify({ decision: "approved", feedback: "Clean schema validation and tests." })
      }),
      { params: Promise.resolve({ id: submissionId }) }
    );
    expect(reviewRes.status).toBe(201);

    // Admin updates payout status and approves/sends client digest
    const payoutRes = await opsPayoutPatch(
      new Request(`http://localhost:3000/api/ops/projects/${projectId}/payouts`, {
        method: "PATCH",
        headers: { "content-type": "application/json", cookie: admin.cookie, origin: "http://localhost:3000" },
        body: JSON.stringify({ userId: studentA.id, payoutStatus: "approved" })
      }),
      { params: Promise.resolve({ id: projectId }) }
    );
    expect(payoutRes.status).toBe(200);

    const draftRes = await opsDraftDigestPost(
      new Request(`http://localhost:3000/api/ops/projects/${projectId}/digests`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: admin.cookie, origin: "http://localhost:3000" },
        body: JSON.stringify({
          subject: "Weekly Warehouse Portal Milestone Update",
          body: "Stock API deliverable has been reviewed and approved by Lycanor staff."
        })
      }),
      { params: Promise.resolve({ id: projectId }) }
    );
    expect(draftRes.status).toBe(201);
    const { id: digestId } = (await draftRes.json()) as { id: string };

    const approveDigestRes = await opsApproveDigestPost(
      new Request(`http://localhost:3000/api/ops/digests/${digestId}/approve`, {
        method: "POST",
        headers: { cookie: admin.cookie, origin: "http://localhost:3000" }
      }),
      { params: Promise.resolve({ id: digestId }) }
    );
    expect(approveDigestRes.status).toBe(200);
    expect(
      getTestEmailOutbox().some((m) => m.to === "priya.client@company.example" && m.subject.includes("Milestone Update"))
    ).toBe(true);

    // Mark project completed + showcase public WITH written permission -> Student B gets sanitized showcase only
    const completeRes = await opsUpdateProjectPatch(
      new Request(`http://localhost:3000/api/ops/projects/${projectId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json", cookie: admin.cookie, origin: "http://localhost:3000" },
        body: JSON.stringify({
          status: "completed",
          isShowcasePublic: true,
          clientPermissionWritten: true,
          clientPermissionRef: "Signed email consent 2026-12-02",
          publicSummary: "Delivered an internal warehouse inventory management application."
        })
      }),
      { params: Promise.resolve({ id: projectId }) }
    );
    expect(completeRes.status).toBe(200);

    const bobShowcaseDetail = await projectDetailGet(
      new Request(`http://localhost:3000/api/projects/${projectId}`, { headers: { cookie: studentB.cookie } }),
      { params: Promise.resolve({ id: projectId }) }
    );
    expect(bobShowcaseDetail.status).toBe(200);
    const bobShowcaseText = await bobShowcaseDetail.text();
    expect(bobShowcaseText).toContain("showcase");
    expect(bobShowcaseText).not.toContain("Priya Client");
    expect(bobShowcaseText).not.toContain("priya.client@company.example");
    expect(bobShowcaseText).not.toContain("payoutStatus");

    // 5. Account Export & Deletion
    const exportRes = await exportGet(
      new Request("http://localhost:3000/api/account/export", { headers: { cookie: studentB.cookie } })
    );
    expect(exportRes.status).toBe(200);
    const exportText = await exportRes.text();
    expect(exportText).toContain("student.b@example.com");
    expect(exportText).not.toContain("$argon2id$");

    const delRes = await deleteAccountPost(
      new Request("http://localhost:3000/api/account/delete", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: studentB.cookie, origin: "http://localhost:3000" },
        body: JSON.stringify({ password: "ValidLongPassword!2026", confirmText: "DELETE" })
      })
    );
    expect(delRes.status).toBe(200);
    const [deletedUser] = await ctx.db.select().from(schema.user).where(eq(schema.user.id, studentB.id));
    expect(deletedUser).toBeUndefined();
  });
});
