import type { Doc } from "../_generated/dataModel";
import { TRANSITIONS, type Party, type RequestAction } from "./domain";

type Actor = Pick<Doc<"users">, "_id" | "role">;
type ToolRef = Pick<Doc<"tools">, "ownerId" | "status">;
type RequestRef = Pick<Doc<"requests">, "lenderId" | "borrowerId" | "status">;

export function partyOf(actor: Actor, request: RequestRef): Party | null {
  if (request.lenderId === actor._id) return "lender";
  if (request.borrowerId === actor._id) return "borrower";
  return null;
}

export function canEditTool(actor: Actor, tool: ToolRef): boolean {
  return tool.status === "active" && tool.ownerId === actor._id;
}

export function canRemoveTool(actor: Actor, tool: ToolRef): boolean {
  return (
    tool.status === "active" &&
    (tool.ownerId === actor._id || actor.role === "admin")
  );
}

export function canViewRequest(actor: Actor, request: RequestRef): boolean {
  return actor.role === "admin" || partyOf(actor, request) !== null;
}

export type TransitionCheck =
  | { ok: true }
  | { ok: false; code: "FORBIDDEN" | "CONFLICT"; message: string };

export function checkTransition(
  actor: Actor,
  request: RequestRef,
  action: RequestAction,
): TransitionCheck {
  const rule = TRANSITIONS[action];
  if (partyOf(actor, request) !== rule.by) {
    return {
      ok: false,
      code: "FORBIDDEN",
      message:
        rule.by === "lender"
          ? "Only the lender can do this."
          : "Only the borrower can do this.",
    };
  }
  if (request.status !== rule.from) {
    return {
      ok: false,
      code: "CONFLICT",
      message: `This request is already ${request.status}.`,
    };
  }
  return { ok: true };
}
