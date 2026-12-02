import { addDays, daysBetween, isIsoDate, todayUtc, type DateRange, type IsoDate } from "./dates";
import { LIMITS } from "./domain";
import { appError } from "./errors";

export function requiredText(value: string, field: string, max: number): string {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw appError("INVALID_INPUT", `${field} is required.`);
  }
  if (trimmed.length > max) {
    throw appError("INVALID_INPUT", `${field} must be ${max} characters or fewer.`);
  }
  return trimmed;
}

export function optionalText(
  value: string | undefined,
  field: string,
  max: number,
): string | undefined {
  const trimmed = value?.trim() ?? "";
  if (trimmed.length === 0) return undefined;
  return requiredText(trimmed, field, max);
}

export function parseIsoDate(value: string, field: string): IsoDate {
  if (!isIsoDate(value)) {
    throw appError("INVALID_INPUT", `${field} must be a date in YYYY-MM-DD format.`);
  }
  return value;
}

export function parseLoanRange(
  input: { startDate: string; endDate: string },
  nowMs: number,
): DateRange {
  const startDate = parseIsoDate(input.startDate, "Start date");
  const endDate = parseIsoDate(input.endDate, "End date");
  const today = todayUtc(nowMs);
  if (startDate < addDays(today, -1)) {
    throw appError("INVALID_INPUT", "Start date can't be in the past.");
  }
  if (endDate < startDate) {
    throw appError("INVALID_INPUT", "End date must be on or after the start date.");
  }
  if (daysBetween(startDate, endDate) + 1 > LIMITS.maxLoanDays) {
    throw appError("INVALID_INPUT", `A loan can last at most ${LIMITS.maxLoanDays} days.`);
  }
  if (startDate > addDays(today, LIMITS.maxDaysAhead)) {
    throw appError(
      "INVALID_INPUT",
      `Start date must be within ${LIMITS.maxDaysAhead} days from today.`,
    );
  }
  return { startDate, endDate };
}
