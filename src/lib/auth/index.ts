import crypto from "node:crypto";
import { hash, verify } from "@node-rs/argon2";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import * as schema from "@/db/schema";
import { getEnv } from "@/lib/env";
import { sendTransactionalEmail } from "@/lib/email";
import { logger } from "@/lib/logger";
import { pgRateLimitStorage } from "@/lib/security/rate-limit";
import { getVerifiedSignupContext } from "@/lib/auth/signup-context";

const ARGON2_OPTIONS = {
  // 2 corresponds to Argon2id in @node-rs/argon2 without ambient const enum access
  algorithm: 2 as const,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1
};

export async function hashPasswordArgon2id(password: string): Promise<string> {
  return hash(password, ARGON2_OPTIONS);
}

export async function verifyPasswordArgon2id(data: {
  hash: string;
  password: string;
}): Promise<boolean> {
  return verify(data.hash, data.password, ARGON2_OPTIONS);
}

function createAuthInstance() {
  const env = getEnv();
  const db = getDb();
  const isProd = env.NODE_ENV === "production";

  return betterAuth({
    appName: "LYCANOR",
    baseURL: env.APP_ORIGIN,
    basePath: "/api/auth",
    secret: env.AUTH_SECRET,
    telemetry: {
      enabled: false
    },
    trustedOrigins: env.allowedOriginsList,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema
    }),
    logger: {
      level: isProd ? "error" : "warn",
      log(level, message) {
        if (level === "error") {
          logger.error("auth.internal_error", { message });
        } else if (level === "warn") {
          logger.warn("auth.internal_warn", { message });
        }
      }
    },
    advanced: {
      useSecureCookies: isProd,
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: isProd
      },
      database: {
        generateId: () => crypto.randomUUID()
      }
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
      freshAge: 60 * 60 * 12
    },
    rateLimit: {
      enabled: true,
      window: 60,
      max: 30,
      customStorage: pgRateLimitStorage,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 300, max: 5 },
        "/request-password-reset": { window: 300, max: 3 },
        "/reset-password": { window: 300, max: 5 },
        "/two-factor/*": { window: 300, max: 5 }
      }
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      expiresIn: 60 * 60 * 24,
      autoSignInAfterVerification: false,
      sendVerificationEmail: async ({ user: targetUser, url }) => {
        await sendTransactionalEmail({
          to: targetUser.email,
          subject: "Verify your LYCANOR email address",
          text: [
            `Hello ${targetUser.name},`,
            "",
            "Confirm your email address to activate your LYCANOR account:",
            url,
            "",
            "This link expires in 24 hours and can only be used once. If you did not create an account, you can ignore this message."
          ].join("\n")
        });
      }
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      autoSignIn: false,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: 1800,
      revokeSessionsOnPasswordReset: true,
      password: {
        hash: hashPasswordArgon2id,
        verify: verifyPasswordArgon2id
      },
      sendResetPassword: async ({ user: targetUser, token }) => {
        const resetLink = `${env.APP_ORIGIN}/reset-password?token=${encodeURIComponent(token)}`;
        await sendTransactionalEmail({
          to: targetUser.email,
          subject: "Reset your LYCANOR password",
          text: [
            `Hello ${targetUser.name},`,
            "",
            "Use the link below to reset your LYCANOR password. This link expires in 30 minutes and can only be used once:",
            resetLink,
            "",
            "If you did not request a password reset, you can safely ignore this message."
          ].join("\n")
        });
      },
      onExistingUserSignUp: async ({ user: existingUser }) => {
        await sendTransactionalEmail({
          to: existingUser.email,
          subject: "LYCANOR sign-up attempt notice",
          text: [
            `Hello ${existingUser.name},`,
            "",
            "Someone attempted to sign up for LYCANOR using your email address.",
            "If this was you, sign in with your existing password or request a password reset."
          ].join("\n")
        });
      },
      customSyntheticUser: ({ coreFields, additionalFields, id }) => ({
        ...coreFields,
        ...additionalFields,
        id,
        role: "student",
        status: "active",
        twoFactorEnabled: false
      })
    },
    user: {
      additionalFields: {
        role: {
          type: "string",
          required: false,
          defaultValue: "student",
          input: false
        },
        status: {
          type: "string",
          required: false,
          defaultValue: "active",
          input: false
        },
        ageVerifiedAt: {
          type: "date",
          required: false,
          input: false
        },
        consentAcceptedAt: {
          type: "date",
          required: false,
          input: false
        },
        consentVersion: {
          type: "string",
          required: false,
          input: false
        },
        deletedAt: {
          type: "date",
          required: false,
          input: false
        }
      },
      deleteUser: {
        enabled: true
      }
    },
    databaseHooks: {
      user: {
        create: {
          before: async (candidateUser) => {
            const verifiedCtx = getVerifiedSignupContext();
            if (!verifiedCtx) {
              logger.warn("auth.blocked_unverified_user_creation");
              return false;
            }
            return {
              data: {
                ...candidateUser,
                role: "student",
                status: "active",
                ageVerifiedAt: verifiedCtx.ageVerifiedAt,
                consentAcceptedAt: verifiedCtx.consentAcceptedAt,
                consentVersion: verifiedCtx.consentVersion
              }
            };
          },
          after: async (createdUser) => {
            await getDb()
              .insert(schema.profiles)
              .values({
                userId: createdUser.id,
                displayName: createdUser.name
              })
              .onConflictDoNothing();
          }
        }
      },
      session: {
        create: {
          before: async (candidateSession) => {
            const [dbUser] = await getDb()
              .select({ status: schema.user.status })
              .from(schema.user)
              .where(eq(schema.user.id, candidateSession.userId))
              .limit(1);

            if (!dbUser || dbUser.status !== "active") {
              logger.warn("auth.blocked_inactive_account_session");
              return false;
            }
          }
        }
      }
    },
    plugins: [
      twoFactor({
        issuer: "LYCANOR",
        trustDeviceMaxAge: 0,
        backupCodeOptions: {
          storeBackupCodes: "encrypted"
        }
      }),
      nextCookies()
    ]
  });
}

export type AppAuth = ReturnType<typeof createAuthInstance>;

let authInstance: AppAuth | null = null;

export function getAuth(): AppAuth {
  if (!authInstance) {
    authInstance = createAuthInstance();
  }
  return authInstance;
}

export function resetAuthForTests(): void {
  authInstance = null;
}
