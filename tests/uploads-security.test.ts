import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { POST as uploadPost } from "@/app/api/uploads/route";
import { GET as uploadGet } from "@/app/api/uploads/[id]/route";
import { POST as signupPost } from "@/app/api/auth/signup/route";
import { POST as authAllPost } from "@/app/api/auth/[...all]/route";
import { isSafePublicHttpsUrl } from "@/lib/security/http";
import { eq } from "drizzle-orm";
import { createTestDatabase, type TestDbContext } from "./helpers/test-db";

const PNG_HEADER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89
]);

const PDF_BYTES = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n");

async function registerAndLogin(ctx: TestDbContext, email: string, name: string) {
  await signupPost(
    new Request("http://localhost:3000/api/auth/signup", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
        "x-forwarded-for": `10.0.1.${Math.floor(Math.random() * 200) + 1}`
      },
      body: JSON.stringify({
        name,
        email,
        password: "ValidLongPassword!2026",
        dob: "2000-03-10",
        consentAccepted: true
      })
    })
  );

  await ctx.db
    .update(schema.user)
    .set({ emailVerified: true })
    .where(eq(schema.user.email, email.toLowerCase()));

  const signIn = await authAllPost(
    new Request("http://localhost:3000/api/auth/sign-in/email", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
        "x-forwarded-for": `10.0.2.${Math.floor(Math.random() * 200) + 1}`
      },
      body: JSON.stringify({
        email: email.toLowerCase(),
        password: "ValidLongPassword!2026"
      })
    })
  );
  const cookie = (signIn.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
  const [userRow] = await ctx.db
    .select()
    .from(schema.user)
    .where(eq(schema.user.email, email.toLowerCase()));
  return { cookie, user: userRow! };
}

describe("Upload abuse, magic-byte sniffing, SSRF, and IDOR access controls", () => {
  let ctx: TestDbContext | null = null;

  afterEach(async () => {
    await fs.rm(path.resolve(process.cwd(), ".storage"), { recursive: true, force: true });
    if (ctx) {
      await ctx.cleanup();
      ctx = null;
    }
  });

  it("blocks SSRF private/loopback URLs and non-HTTPS schemes", () => {
    expect(isSafePublicHttpsUrl("https://example.com/resource")).toBe(true);
    expect(isSafePublicHttpsUrl("http://example.com")).toBe(false);
    expect(isSafePublicHttpsUrl("javascript:alert(1)")).toBe(false);
    expect(isSafePublicHttpsUrl("https://127.0.0.1/admin")).toBe(false);
    expect(isSafePublicHttpsUrl("https://169.254.169.254/latest/meta-data")).toBe(false);
    expect(isSafePublicHttpsUrl("https://10.0.0.5/internal")).toBe(false);
    expect(isSafePublicHttpsUrl("https://localhost:3000")).toBe(false);
  });

  it("rejects disguised SVG/HTML payloads and enforces project membership on task submission artifacts", async () => {
    ctx = await createTestDatabase();
    const alice = await registerAndLogin(ctx, "alice.up@example.com", "Alice");
    const bob = await registerAndLogin(ctx, "bob.up@example.com", "Bob");

    // 1. Disguised SVG uploaded as avatar image/png must fail
    const evilForm = new FormData();
    evilForm.append("purpose", "avatar");
    evilForm.append(
      "file",
      new File(['<svg onload="alert(1)"></svg>'], "evil.png", { type: "image/png" })
    );
    const evilRes = await uploadPost(
      new Request("http://localhost:3000/api/uploads", {
        method: "POST",
        headers: { cookie: alice.cookie, origin: "http://localhost:3000" },
        body: evilForm
      })
    );
    expect(evilRes.status).toBe(400);

    // 2. Valid PNG avatar passes with randomized key
    const pngForm = new FormData();
    pngForm.append("purpose", "avatar");
    pngForm.append("file", new File([PNG_HEADER], "../../traversal.png", { type: "image/png" }));
    const pngRes = await uploadPost(
      new Request("http://localhost:3000/api/uploads", {
        method: "POST",
        headers: { cookie: alice.cookie, origin: "http://localhost:3000" },
        body: pngForm
      })
    );
    expect(pngRes.status).toBe(201);
    const pngJson = (await pngRes.json()) as { id: string; viewUrl: string };
    const [storedAvatar] = await ctx.db
      .select()
      .from(schema.uploadedFiles)
      .where(eq(schema.uploadedFiles.id, pngJson.id));
    expect(storedAvatar?.storageKey).toMatch(/^avatar\/[0-9a-f-]+\.png$/);

    // 3. Task submission PDF uploaded by Alice on Project 1 must NOT be downloadable by unassigned Bob
    const pdfForm = new FormData();
    pdfForm.append("purpose", "task_submission");
    pdfForm.append("file", new File([PDF_BYTES], "deliverable.pdf", { type: "application/pdf" }));
    const pdfRes = await uploadPost(
      new Request("http://localhost:3000/api/uploads", {
        method: "POST",
        headers: { cookie: alice.cookie, origin: "http://localhost:3000" },
        body: pdfForm
      })
    );
    expect(pdfRes.status).toBe(201);
    const pdfJson = (await pdfRes.json()) as { id: string };

    const projectId = crypto.randomUUID();
    const taskId = crypto.randomUUID();
    await ctx.db.insert(schema.lycanorProjects).values({
      id: projectId,
      title: "Private Client Build",
      scopeSummary: "Confidential scope",
      requirements: "Confidential requirements",
      status: "active",
      createdBy: alice.user.id
    });
    await ctx.db.insert(schema.projectMembers).values({
      id: crypto.randomUUID(),
      projectId,
      userId: alice.user.id,
      memberRole: "student",
      assignedBy: alice.user.id
    });
    await ctx.db.insert(schema.projectTasks).values({
      id: taskId,
      projectId,
      assigneeId: alice.user.id,
      title: "Architecture spec",
      description: "Write spec",
      status: "submitted"
    });
    await ctx.db.insert(schema.taskSubmissions).values({
      id: crypto.randomUUID(),
      taskId,
      submittedBy: alice.user.id,
      summary: "Uploaded final PDF specification",
      artifactFileId: pdfJson.id
    });

    const bobAttempt = await uploadGet(
      new Request(`http://localhost:3000/api/uploads/${pdfJson.id}`, {
        method: "GET",
        headers: { cookie: bob.cookie }
      }),
      { params: Promise.resolve({ id: pdfJson.id }) }
    );
    expect(bobAttempt.status).toBe(403);

    const aliceFetch = await uploadGet(
      new Request(`http://localhost:3000/api/uploads/${pdfJson.id}`, {
        method: "GET",
        headers: { cookie: alice.cookie }
      }),
      { params: Promise.resolve({ id: pdfJson.id }) }
    );
    expect(aliceFetch.status).toBe(200);
    expect(aliceFetch.headers.get("content-disposition")).toBe("attachment");
    expect(aliceFetch.headers.get("x-content-type-options")).toBe("nosniff");
  });
});
