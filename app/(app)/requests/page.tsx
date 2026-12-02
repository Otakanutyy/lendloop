"use client";

import { useQuery } from "convex/react";
import { RequestList } from "@/components/RequestList";
import { Loading, PageHeading } from "@/components/ui";
import { api } from "@/convex/_generated/api";
import { useToday } from "@/lib/dates";

export default function MyRequestsPage() {
  const today = useToday();
  const requests = useQuery(api.requests.outgoing, today ? { today } : "skip");
  return (
    <>
      <PageHeading
        title="My requests"
        lead="Tools you asked to borrow. Reminders and notifications about each loan show up here too."
      />
      {today === null ? (
        <Loading />
      ) : (
        <RequestList
          requests={requests}
          perspective="borrower"
          today={today}
          empty="No requests yet. Find something under Browse tools."
        />
      )}
    </>
  );
}
