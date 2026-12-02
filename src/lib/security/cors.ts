import { getEnv } from "@/lib/env";

export function isAllowedOrigin(origin: string | null | undefined): boolean {
  if (!origin) {
    return false;
  }
  const { allowedOriginsList } = getEnv();
  return allowedOriginsList.includes(origin);
}

export function buildCorsHeaders(requestOrigin: string | null): Headers {
  const headers = new Headers();
  headers.set("Vary", "Origin");

  if (requestOrigin && isAllowedOrigin(requestOrigin)) {
    headers.set("Access-Control-Allow-Origin", requestOrigin);
    headers.set("Access-Control-Allow-Credentials", "true");
    headers.set("Access-Control-Allow-Methods", "GET, POST, PATCH, PUT, DELETE, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Content-Type, X-CSRF-Token");
    headers.set("Access-Control-Max-Age", "600");
  }

  return headers;
}
