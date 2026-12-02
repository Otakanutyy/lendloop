import type { IsoDate } from "./dates";

export type Availability =
  | { kind: "available"; nextBookingStart: string | null }
  | { kind: "on_loan"; until: string; overdue: boolean };

type ApprovedLoan = { startDate: string; endDate: string };

export function availabilityOf(
  approvedLoans: ReadonlyArray<ApprovedLoan>,
  today: IsoDate,
): Availability {
  const current = approvedLoans.find((loan) => loan.startDate <= today);
  if (current) {
    return {
      kind: "on_loan",
      until: current.endDate,
      overdue: current.endDate < today,
    };
  }
  const upcoming = approvedLoans
    .map((loan) => loan.startDate)
    .sort()
    .at(0);
  return { kind: "available", nextBookingStart: upcoming ?? null };
}
