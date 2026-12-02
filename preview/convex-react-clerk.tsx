"use client";

import type { ReactNode } from "react";

/** Stand-in for `convex/react-clerk` in preview builds. */
export function ConvexProviderWithClerk({ children }: { children: ReactNode; client?: unknown; useAuth?: unknown }) {
  return <>{children}</>;
}
