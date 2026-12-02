import { AsyncLocalStorage } from "node:async_hooks";

export const CURRENT_CONSENT_VERSION = "2026-12-01";

export interface VerifiedSignupPayload {
  ageVerifiedAt: Date;
  consentAcceptedAt: Date;
  consentVersion: string;
}

const signupStorage = new AsyncLocalStorage<VerifiedSignupPayload>();

export async function runWithVerifiedSignup<T>(
  payload: VerifiedSignupPayload,
  fn: () => Promise<T>
): Promise<T> {
  return signupStorage.run(payload, fn);
}

export function getVerifiedSignupContext(): VerifiedSignupPayload | undefined {
  return signupStorage.getStore();
}
