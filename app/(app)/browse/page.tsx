import type { Metadata } from "next";
import { Suspense } from "react";
import { ToolGridSkeleton } from "@/components/ToolTag";
import { BrowseView } from "./BrowseView";

export const metadata: Metadata = { title: "Browse tools" };

export default function BrowsePage() {
  return (
    <Suspense fallback={<ToolGridSkeleton />}>
      <BrowseView />
    </Suspense>
  );
}
