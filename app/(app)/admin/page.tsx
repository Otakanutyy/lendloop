import type { Metadata } from "next";
import { Suspense } from "react";
import { ListSkeleton } from "@/components/ui/States";
import { AdminView } from "./AdminView";

export const metadata: Metadata = { title: "Admin" };

export default function AdminPage() {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <AdminView />
    </Suspense>
  );
}
