import {
  boolean,
  date,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex
} from "drizzle-orm/pg-core";

export type UserRole = "student" | "mentor" | "admin";
export type AccountStatus = "active" | "suspended_underage" | "suspended" | "deleted";

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  role: text("role").$type<UserRole>().notNull().default("student"),
  status: text("status").$type<AccountStatus>().notNull().default("active"),
  ageVerifiedAt: timestamp("age_verified_at", { withTimezone: true }),
  consentAcceptedAt: timestamp("consent_accepted_at", { withTimezone: true }),
  consentVersion: text("consent_version"),
  twoFactorEnabled: boolean("two_factor_enabled").notNull().default(false),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" })
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});

export const twoFactor = pgTable("two_factor", {
  id: text("id").primaryKey(),
  secret: text("secret").notNull(),
  backupCodes: text("backup_codes").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  verified: boolean("verified").notNull().default(true),
  failedVerificationCount: integer("failed_verification_count").notNull().default(0),
  lockedUntil: timestamp("locked_until", { withTimezone: true })
});

export const uploadedFiles = pgTable("uploaded_files", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  storageKey: text("storage_key").notNull().unique(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  purpose: text("purpose").$type<"avatar" | "final_video" | "task_submission">().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const services = pgTable("services", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  summary: text("summary").notNull(),
  description: text("description").notNull(),
  deliverables: text("deliverables").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});

export const profiles = pgTable("profiles", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  displayName: text("display_name").notNull(),
  headline: text("headline").notNull().default(""),
  bio: text("bio").notNull().default(""),
  avatarFileId: text("avatar_file_id").references(() => uploadedFiles.id, { onDelete: "set null" }),
  primaryServiceId: text("primary_service_id").references(() => services.id, { onDelete: "set null" }),
  finalProjectTitle: text("final_project_title").notNull().default(""),
  finalProjectSummary: text("final_project_summary").notNull().default(""),
  finalProjectVideoId: text("final_project_video_id").references(() => uploadedFiles.id, {
    onDelete: "set null"
  }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});

export const skills = pgTable("skills", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  category: text("category").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const userSkills = pgTable(
  "user_skills",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    skillId: text("skill_id")
      .notNull()
      .references(() => skills.id, { onDelete: "cascade" }),
    verificationStatus: text("verification_status")
      .$type<"self_declared" | "verified">()
      .notNull()
      .default("self_declared"),
    verifiedBy: text("verified_by").references(() => user.id, { onDelete: "set null" }),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    evidenceNote: text("evidence_note").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [uniqueIndex("user_skills_user_skill_uidx").on(t.userId, t.skillId)]
);

export const roadmaps = pgTable("roadmaps", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  serviceId: text("service_id").references(() => services.id, { onDelete: "set null" }),
  isPublished: boolean("is_published").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const roadmapSteps = pgTable("roadmap_steps", {
  id: text("id").primaryKey(),
  roadmapId: text("roadmap_id")
    .notNull()
    .references(() => roadmaps.id, { onDelete: "cascade" }),
  orderIndex: integer("order_index").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  estimatedMinutes: integer("estimated_minutes").notNull().default(45),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const userRoadmapProgress = pgTable(
  "user_roadmap_progress",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    roadmapId: text("roadmap_id")
      .notNull()
      .references(() => roadmaps.id, { onDelete: "cascade" }),
    stepId: text("step_id")
      .notNull()
      .references(() => roadmapSteps.id, { onDelete: "cascade" }),
    status: text("status").$type<"pending" | "in_progress" | "completed">().notNull().default("pending"),
    completedAt: timestamp("completed_at", { withTimezone: true })
  },
  (t) => [uniqueIndex("user_roadmap_progress_uidx").on(t.userId, t.stepId)]
);

export const dailyLearningLogs = pgTable("daily_learning_logs", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  logDate: date("log_date").notNull(),
  learningInput: text("learning_input").notNull(),
  achievementNote: text("achievement_note").notNull().default(""),
  minutesSpent: integer("minutes_spent").notNull().default(30),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const challenges = pgTable("challenges", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  skillId: text("skill_id").references(() => skills.id, { onDelete: "set null" }),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  status: text("status").$type<"upcoming" | "active" | "completed">().notNull().default("active"),
  createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const challengeEntries = pgTable(
  "challenge_entries",
  {
    id: text("id").primaryKey(),
    challengeId: text("challenge_id")
      .notNull()
      .references(() => challenges.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    submissionSummary: text("submission_summary").notNull(),
    score: integer("score"),
    reviewedBy: text("reviewed_by").references(() => user.id, { onDelete: "set null" }),
    submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [uniqueIndex("challenge_entries_uidx").on(t.challengeId, t.userId)]
);

export const serviceEnrollments = pgTable(
  "service_enrollments",
  {
    id: text("id").primaryKey(),
    serviceId: text("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    status: text("status").$type<"enrolled" | "completed" | "withdrawn">().notNull().default("enrolled"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [uniqueIndex("service_enrollments_uidx").on(t.serviceId, t.userId)]
);

export const posts = pgTable("posts", {
  id: text("id").primaryKey(),
  authorId: text("author_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  serviceId: text("service_id").references(() => services.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  body: text("body").notNull(),
  skillsSummary: jsonb("skills_summary").$type<string[]>().notNull().default([]),
  projectLabel: text("project_label").notNull().default(""),
  status: text("status")
    .$type<"published" | "removed_by_admin" | "deleted_by_author">()
    .notNull()
    .default("published"),
  removedReason: text("removed_reason"),
  removedBy: text("removed_by").references(() => user.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});

export const postReports = pgTable(
  "post_reports",
  {
    id: text("id").primaryKey(),
    postId: text("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    reporterId: text("reporter_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    status: text("status").$type<"open" | "reviewed" | "dismissed">().notNull().default("open"),
    reviewedBy: text("reviewed_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [uniqueIndex("post_reports_uidx").on(t.postId, t.reporterId)]
);

export const clientRequests = pgTable("client_requests", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  skillsNeeded: jsonb("skills_needed").$type<string[]>().notNull().default([]),
  budgetRange: text("budget_range").notNull(),
  deadline: date("deadline").notNull(),
  contactName: text("contact_name").notNull(),
  contactEmail: text("contact_email").notNull(),
  status: text("status").$type<"new" | "needs_details" | "accepted" | "rejected">().notNull().default("new"),
  triageNotes: text("triage_notes").notNull().default(""),
  triagedBy: text("triaged_by").references(() => user.id, { onDelete: "set null" }),
  triagedAt: timestamp("triaged_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const lycanorProjects = pgTable("lycanor_projects", {
  id: text("id").primaryKey(),
  clientRequestId: text("client_request_id").references(() => clientRequests.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  scopeSummary: text("scope_summary").notNull(),
  requirements: text("requirements").notNull(),
  status: text("status")
    .$type<"scoping" | "active" | "in_review" | "completed" | "archived">()
    .notNull()
    .default("scoping"),
  isShowcasePublic: boolean("is_showcase_public").notNull().default(false),
  clientPermissionWritten: boolean("client_permission_written").notNull().default(false),
  clientPermissionRef: text("client_permission_ref"),
  publicSummary: text("public_summary").notNull().default(""),
  createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});

export const projectMembers = pgTable(
  "project_members",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => lycanorProjects.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    memberRole: text("member_role").$type<"student" | "reviewer">().notNull(),
    aiRecommended: boolean("ai_recommended").notNull().default(false),
    payoutStatus: text("payout_status").$type<"pending" | "approved" | "paid">().notNull().default("pending"),
    payoutUpdatedBy: text("payout_updated_by").references(() => user.id, { onDelete: "set null" }),
    payoutUpdatedAt: timestamp("payout_updated_at", { withTimezone: true }),
    assignedBy: text("assigned_by").references(() => user.id, { onDelete: "set null" }),
    assignedAt: timestamp("assigned_at", { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [uniqueIndex("project_members_uidx").on(t.projectId, t.userId)]
);

export const projectMilestones = pgTable("project_milestones", {
  id: text("id").primaryKey(),
  projectId: text("project_id")
    .notNull()
    .references(() => lycanorProjects.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description").notNull(),
  dueDate: date("due_date"),
  status: text("status").$type<"pending" | "in_progress" | "completed">().notNull().default("pending"),
  orderIndex: integer("order_index").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const projectTasks = pgTable("project_tasks", {
  id: text("id").primaryKey(),
  projectId: text("project_id")
    .notNull()
    .references(() => lycanorProjects.id, { onDelete: "cascade" }),
  milestoneId: text("milestone_id").references(() => projectMilestones.id, { onDelete: "set null" }),
  assigneeId: text("assignee_id").references(() => user.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  description: text("description").notNull(),
  status: text("status")
    .$type<"todo" | "in_progress" | "submitted" | "approved" | "changes_requested">()
    .notNull()
    .default("todo"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()
});

export const taskSubmissions = pgTable("task_submissions", {
  id: text("id").primaryKey(),
  taskId: text("task_id")
    .notNull()
    .references(() => projectTasks.id, { onDelete: "cascade" }),
  submittedBy: text("submitted_by")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  summary: text("summary").notNull(),
  artifactFileId: text("artifact_file_id").references(() => uploadedFiles.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const submissionReviews = pgTable("submission_reviews", {
  id: text("id").primaryKey(),
  submissionId: text("submission_id")
    .notNull()
    .references(() => taskSubmissions.id, { onDelete: "cascade" }),
  reviewerId: text("reviewer_id").references(() => user.id, { onDelete: "set null" }),
  decision: text("decision").$type<"approved" | "changes_requested">().notNull(),
  feedback: text("feedback").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const clientDigests = pgTable("client_digests", {
  id: text("id").primaryKey(),
  projectId: text("project_id")
    .notNull()
    .references(() => lycanorProjects.id, { onDelete: "cascade" }),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  status: text("status").$type<"draft" | "approved" | "sent">().notNull().default("draft"),
  draftedBy: text("drafted_by").references(() => user.id, { onDelete: "set null" }),
  approvedBy: text("approved_by").references(() => user.id, { onDelete: "set null" }),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const notifications = pgTable("notifications", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  linkPath: text("link_path").notNull().default("/home"),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const messages = pgTable("messages", {
  id: text("id").primaryKey(),
  senderId: text("sender_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  recipientId: text("recipient_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  projectId: text("project_id").references(() => lycanorProjects.id, { onDelete: "set null" }),
  body: text("body").notNull(),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const activityEvents = pgTable("activity_events", {
  id: text("id").primaryKey(),
  actorId: text("actor_id").references(() => user.id, { onDelete: "set null" }),
  eventType: text("event_type").notNull(),
  summary: text("summary").notNull(),
  visibility: text("visibility").$type<"global" | "project">().notNull().default("global"),
  projectId: text("project_id").references(() => lycanorProjects.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const lycaMessages = pgTable("lyca_messages", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  role: text("role").$type<"user" | "assistant">().notNull(),
  topicType: text("topic_type").$type<"roadmap" | "concept" | "task_breakdown">().notNull(),
  content: text("content").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});

export const lycaDailyUsage = pgTable(
  "lyca_daily_usage",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    usageDate: text("usage_date").notNull(),
    requestCount: integer("request_count").notNull().default(0)
  },
  (t) => [primaryKey({ columns: [t.userId, t.usageDate] })]
);

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  count: integer("count").notNull().default(1)
});

export const adminAuditLogs = pgTable("admin_audit_logs", {
  id: text("id").primaryKey(),
  actorId: text("actor_id").references(() => user.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  targetType: text("target_type").notNull(),
  targetId: text("target_id").notNull(),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
  ipHash: text("ip_hash").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
});
