import { ConvexError } from "convex/values";

function hasMessage(data: unknown): data is { message: string } {
  return (
    typeof data === "object" &&
    data !== null &&
    "message" in data &&
    typeof data.message === "string"
  );
}

export function errorMessage(error: unknown): string {
  if (error instanceof ConvexError && hasMessage(error.data)) return error.data.message;
  return "That didn't work. Check your connection and try again.";
}
