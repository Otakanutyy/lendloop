"use client";

import { useSyncExternalStore } from "react";
import { localIsoDate } from "./dates";

function subscribeToMidnight(onChange: () => void): () => void {
  const now = new Date();
  const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const timer = setTimeout(onChange, nextMidnight.getTime() - now.getTime() + 1000);
  return () => clearTimeout(timer);
}

export function useToday(): string | null {
  return useSyncExternalStore(
    subscribeToMidnight,
    () => localIsoDate(new Date()),
    () => null,
  );
}
