"use client";

import { useQuery } from "convex/react";
import { RequestSections, RequestsEmpty } from "@/components/RequestList";
import { ButtonLink } from "@/components/ui/Button";
import { ListSkeleton, PageHeader, SectionBoundary } from "@/components/ui/States";
import { api } from "@/convex/_generated/api";
import { useToday } from "@/lib/useToday";

export function IncomingView() {
  return (
    <>
      <PageHeader
        title="Incoming requests"
        lead="Requests for your tools. Approve or decline them, and mark loans returned when the tool is back."
      />
      <SectionBoundary title="Incoming requests didn't load">
        <Incoming />
      </SectionBoundary>
    </>
  );
}

function Incoming() {
  const today = useToday();
  const requests = useQuery(api.requests.incoming, today ? { today } : "skip");
  if (requests === undefined || today === null) return <ListSkeleton label="Loading incoming requests…" />;
  return (
    <RequestSections
      requests={requests}
      perspective="lender"
      today={today}
      empty={
        <RequestsEmpty
          title="Nobody has asked for your tools yet"
          action={<ButtonLink href="/listings" variant="secondary">Go to My listings</ButtonLink>}
        >
          When a neighbor asks to borrow one of your tools, you answer it here.
        </RequestsEmpty>
      }
    />
  );
}
