import type { Metadata } from "next";
import { Suspense } from "react";
import { ToolGridSkeleton } from "@/components/ToolTag";
import { ListingsView } from "./ListingsView";

export const metadata: Metadata = { title: "My listings" };

export default function ListingsPage() {
  return (
    <Suspense fallback={<ToolGridSkeleton count={3} />}>
      <ListingsView />
    </Suspense>
  );
}
