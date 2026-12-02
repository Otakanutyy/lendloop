"use client";

import { useQuery } from "convex/react";
import { RequestList } from "@/components/RequestList";
import { Loading, PageHeading } from "@/components/ui";
import { api } from "@/convex/_generated/api";
import { useToday } from "@/lib/dates";

export default function IncomingRequestsPage() {
  const today = useToday();
  const requests = useQuery(api.requests.incoming, today ? { today } : "skip");
  return (
    <>
      <PageHeading
        title="Incoming requests"
        lead="Requests for your tools. Approve or decline them, and mark loans as returned when the tool is back."
      />
      {today === null ? (
        <Loading />
      ) : (
        <RequestList
          requests={requests}
          perspective="lender"
          today={today}
          empty="Nobody has asked for your tools yet."
        />
      )}
    </>
  );
}
