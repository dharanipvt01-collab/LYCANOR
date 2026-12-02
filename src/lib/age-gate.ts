import { z } from "zod";

export const MINIMUM_AGE_YEARS = 18;
export const UNDERAGE_BLOCK_MESSAGE =
  "You must be at least 18 years old to register for Lycanor.";

export const DateOfBirthSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date of birth must be in YYYY-MM-DD format");

export interface ParsedDob {
  year: number;
  month: number;
  day: number;
}

export function parseStrictCalendarDob(dobString: string): ParsedDob | null {
  const checked = DateOfBirthSchema.safeParse(dobString);
  if (!checked.success) {
    return null;
  }
  const [yStr, mStr, dStr] = dobString.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);

  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const candidate = new Date(Date.UTC(year, month - 1, day));
  if (
    candidate.getUTCFullYear() !== year ||
    candidate.getUTCMonth() !== month - 1 ||
    candidate.getUTCDate() !== day
  ) {
    return null;
  }

  return { year, month, day };
}

export function calculateAgeYears(dob: ParsedDob, referenceDate: Date = new Date()): number {
  const refYear = referenceDate.getUTCFullYear();
  const refMonth = referenceDate.getUTCMonth() + 1;
  const refDay = referenceDate.getUTCDate();

  let age = refYear - dob.year;
  if (refMonth < dob.month || (refMonth === dob.month && refDay < dob.day)) {
    age -= 1;
  }
  return age;
}

export type AgeGateResult =
  | { allowed: true; ageYears: number }
  | { allowed: false; reason: "invalid_date" | "future_date" | "underage"; message: string };

export function evaluateAgeGate(dobString: string, referenceDate: Date = new Date()): AgeGateResult {
  const parsed = parseStrictCalendarDob(dobString);
  if (!parsed) {
    return {
      allowed: false,
      reason: "invalid_date",
      message: "Please enter a valid calendar date of birth."
    };
  }

  const dobUtc = Date.UTC(parsed.year, parsed.month - 1, parsed.day);
  const refUtc = Date.UTC(
    referenceDate.getUTCFullYear(),
    referenceDate.getUTCMonth(),
    referenceDate.getUTCDate()
  );

  if (dobUtc > refUtc) {
    return {
      allowed: false,
      reason: "future_date",
      message: "Date of birth cannot be in the future."
    };
  }

  const ageYears = calculateAgeYears(parsed, referenceDate);
  if (ageYears < MINIMUM_AGE_YEARS) {
    return {
      allowed: false,
      reason: "underage",
      message: UNDERAGE_BLOCK_MESSAGE
    };
  }

  return { allowed: true, ageYears };
}
