import { count } from "drizzle-orm";
import { getDb } from "@/db";
import * as schema from "@/db/schema";

const DEFAULT_SERVICES = [
  {
    id: "svc-fullstack-web",
    slug: "full-stack-web",
    title: "Full-Stack Web",
    summary: "Production web applications built with TypeScript, React, Next.js, and PostgreSQL.",
    description:
      "End-to-end web engineering covering relational data modeling, server-side API validation, authentication, automated tests, and accessible interfaces.",
    deliverables: "Scoped architecture plan, TypeScript web app, PostgreSQL migrations, automated test suite, deployment notes."
  },
  {
    id: "svc-mern",
    slug: "mern",
    title: "MERN",
    summary: "Document-backed web applications and REST APIs using MongoDB, Express, React, and Node.js.",
    description:
      "Structured JavaScript and TypeScript service delivery covering API design, React client workflows, schema validation, and integration checks.",
    deliverables: "REST API endpoints, React interface, schema rules, seed and verification documentation."
  },
  {
    id: "svc-video-editing",
    slug: "video-editing",
    title: "Video Editing",
    summary: "Short-form and long-form editorial cuts, motion graphics, color balance, and audio cleanup.",
    description:
      "Client-ready video production workflows covering narrative pacing, subtitle accuracy, sound leveling, and multi-format export delivery.",
    deliverables: "Rough cut review, color and audio master, captioned exports for web and social formats."
  },
  {
    id: "svc-content-creation",
    slug: "content-creation",
    title: "Content Creation",
    summary: "Structured product documentation, technical guides, scripts, and campaign copy.",
    description:
      "Editorial research and writing focused on clear product communication, technical walkthroughs, and multi-channel content calendars.",
    deliverables: "Editorial brief, reviewed copy drafts, technical documentation, publishing schedule."
  }
] as const;

const DEFAULT_SKILLS = [
  { id: "sk-typescript", slug: "typescript", name: "TypeScript", category: "Engineering" },
  { id: "sk-nextjs", slug: "nextjs", name: "Next.js", category: "Engineering" },
  { id: "sk-react", slug: "react", name: "React", category: "Engineering" },
  { id: "sk-postgresql", slug: "postgresql", name: "PostgreSQL", category: "Engineering" },
  { id: "sk-nodejs", slug: "nodejs", name: "Node.js", category: "Engineering" },
  { id: "sk-mongodb", slug: "mongodb", name: "MongoDB", category: "Engineering" },
  { id: "sk-express", slug: "express", name: "Express", category: "Engineering" },
  { id: "sk-video-edit", slug: "video-editing", name: "Video Editing", category: "Media" },
  { id: "sk-color-audio", slug: "audio-color-finishing", name: "Audio and Color Finishing", category: "Media" },
  { id: "sk-tech-writing", slug: "technical-writing", name: "Technical Writing", category: "Content" },
  { id: "sk-scripting", slug: "content-scripting", name: "Content Scripting", category: "Content" }
] as const;

const DEFAULT_ROADMAPS = [
  {
    id: "rm-fullstack-web",
    slug: "full-stack-web-roadmap",
    title: "Full-Stack Web Delivery Roadmap",
    description: "Build core web engineering fluency from semantic HTML and TypeScript through verified PostgreSQL apps.",
    serviceId: "svc-fullstack-web",
    steps: [
      {
        id: "rms-fs-1",
        orderIndex: 1,
        title: "TypeScript foundations and strict validation",
        description: "Set up strict TypeScript types and runtime input schemas with Zod.",
        estimatedMinutes: 60
      },
      {
        id: "rms-fs-2",
        orderIndex: 2,
        title: "PostgreSQL relational modeling and queries",
        description: "Design normalized tables, foreign keys, and parameterized queries with Drizzle ORM.",
        estimatedMinutes: 75
      },
      {
        id: "rms-fs-3",
        orderIndex: 3,
        title: "Authentication, access control, and tests",
        description: "Enforce server-side role checks, session cookies, and automated authorization tests.",
        estimatedMinutes: 90
      },
      {
        id: "rms-fs-4",
        orderIndex: 4,
        title: "Final project build and explanation video",
        description: "Ship your capstone app and record a clear walkthrough explaining architecture and security.",
        estimatedMinutes: 120
      }
    ]
  },
  {
    id: "rm-mern",
    slug: "mern-roadmap",
    title: "MERN Stack Delivery Roadmap",
    description: "Master Express APIs, MongoDB modeling, React state management, and production testing.",
    serviceId: "svc-mern",
    steps: [
      {
        id: "rms-mern-1",
        orderIndex: 1,
        title: "Express REST API and schema validation",
        description: "Build structured endpoints with request validation and safe error handling.",
        estimatedMinutes: 60
      },
      {
        id: "rms-mern-2",
        orderIndex: 2,
        title: "MongoDB indexing and aggregation basics",
        description: "Model documents cleanly and verify query indexes.",
        estimatedMinutes: 60
      },
      {
        id: "rms-mern-3",
        orderIndex: 3,
        title: "React client integration and testing",
        description: "Connect forms, loading/error states, and verify API edge cases.",
        estimatedMinutes: 90
      }
    ]
  },
  {
    id: "rm-video-editing",
    slug: "video-editing-roadmap",
    title: "Video Editing Delivery Roadmap",
    description: "Learn story assembly, audio cleanup, color grading, and client revision delivery.",
    serviceId: "svc-video-editing",
    steps: [
      {
        id: "rms-vid-1",
        orderIndex: 1,
        title: "Story assembly and pacing cut",
        description: "Structure raw footage into a clean narrative rough cut.",
        estimatedMinutes: 60
      },
      {
        id: "rms-vid-2",
        orderIndex: 2,
        title: "Dialogue leveling, captions, and export specs",
        description: "Normalize loudness, proofread captions, and render compliant delivery files.",
        estimatedMinutes: 60
      }
    ]
  },
  {
    id: "rm-content-creation",
    slug: "content-creation-roadmap",
    title: "Content Creation Delivery Roadmap",
    description: "Develop clear editorial briefs, technical guides, and structured content assets.",
    serviceId: "svc-content-creation",
    steps: [
      {
        id: "rms-cnt-1",
        orderIndex: 1,
        title: "Audience brief and outline structure",
        description: "Turn client goals into a concrete editorial outline with verifiable facts.",
        estimatedMinutes: 45
      },
      {
        id: "rms-cnt-2",
        orderIndex: 2,
        title: "Drafting, editing, and fact verification",
        description: "Produce concise copy free of filler and verify all product claims.",
        estimatedMinutes: 60
      }
    ]
  }
] as const;

export async function ensureCatalogSeeded(): Promise<void> {
  const db = getDb();
  const [existing] = await db.select({ total: count() }).from(schema.services);
  if ((existing?.total ?? 0) > 0) {
    return;
  }

  for (const svc of DEFAULT_SERVICES) {
    await db
      .insert(schema.services)
      .values({
        id: svc.id,
        slug: svc.slug,
        title: svc.title,
        summary: svc.summary,
        description: svc.description,
        deliverables: svc.deliverables,
        isActive: true
      })
      .onConflictDoNothing();
  }

  for (const sk of DEFAULT_SKILLS) {
    await db
      .insert(schema.skills)
      .values({
        id: sk.id,
        slug: sk.slug,
        name: sk.name,
        category: sk.category
      })
      .onConflictDoNothing();
  }

  for (const rm of DEFAULT_ROADMAPS) {
    await db
      .insert(schema.roadmaps)
      .values({
        id: rm.id,
        slug: rm.slug,
        title: rm.title,
        description: rm.description,
        serviceId: rm.serviceId,
        isPublished: true
      })
      .onConflictDoNothing();

    for (const step of rm.steps) {
      await db
        .insert(schema.roadmapSteps)
        .values({
          id: step.id,
          roadmapId: rm.id,
          orderIndex: step.orderIndex,
          title: step.title,
          description: step.description,
          estimatedMinutes: step.estimatedMinutes
        })
        .onConflictDoNothing();
    }
  }
}
