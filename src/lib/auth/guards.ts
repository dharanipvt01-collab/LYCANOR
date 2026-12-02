import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import * as schema from "@/db/schema";
import { getAuth } from "@/lib/auth";

export class AuthGuardError extends Error {
  readonly status: 401 | 403;
  readonly code: string;

  constructor(status: 401 | 403, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export interface AuthenticatedSession {
  sessionId: string;
  user: {
    id: string;
    name: string;
    email: string;
    emailVerified: boolean;
    role: schema.UserRole;
    status: schema.AccountStatus;
    twoFactorEnabled: boolean;
  };
}

export async function getServerSession(requestHeaders?: Headers): Promise<AuthenticatedSession | null> {
  const hdrs = requestHeaders ?? (await headers());
  const sessionResult = await getAuth().api.getSession({ headers: hdrs });
  if (!sessionResult?.user?.id || !sessionResult.session?.id) {
    return null;
  }

  const [freshUser] = await getDb()
    .select({
      id: schema.user.id,
      name: schema.user.name,
      email: schema.user.email,
      emailVerified: schema.user.emailVerified,
      role: schema.user.role,
      status: schema.user.status,
      twoFactorEnabled: schema.user.twoFactorEnabled
    })
    .from(schema.user)
    .where(eq(schema.user.id, sessionResult.user.id))
    .limit(1);

  if (!freshUser || freshUser.status !== "active" || !freshUser.emailVerified) {
    return null;
  }

  return {
    sessionId: sessionResult.session.id,
    user: {
      id: freshUser.id,
      name: freshUser.name,
      email: freshUser.email,
      emailVerified: freshUser.emailVerified,
      role: freshUser.role,
      status: freshUser.status,
      twoFactorEnabled: freshUser.twoFactorEnabled
    }
  };
}

export async function requireAuth(
  allowedRoles?: schema.UserRole[],
  requestHeaders?: Headers
): Promise<AuthenticatedSession> {
  const session = await getServerSession(requestHeaders);
  if (!session) {
    throw new AuthGuardError(401, "UNAUTHORIZED", "Authentication required");
  }

  if (allowedRoles && !allowedRoles.includes(session.user.role)) {
    throw new AuthGuardError(403, "FORBIDDEN", "Access denied");
  }

  return session;
}

export async function requireAdminWithMfa(requestHeaders?: Headers): Promise<AuthenticatedSession> {
  const session = await requireAuth(["admin"], requestHeaders);
  if (!session.user.twoFactorEnabled) {
    throw new AuthGuardError(
      403,
      "MFA_REQUIRED",
      "Multi-factor authentication must be enabled for staff access"
    );
  }
  return session;
}
