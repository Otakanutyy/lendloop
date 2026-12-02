"use client";

import { useQuery } from "convex/react";
import { RequestSections, RequestsEmpty } from "@/components/RequestList";
import { ButtonLink } from "@/components/ui/Button";
import { ListSkeleton, PageHeader, SectionBoundary } from "@/components/ui/States";
import { api } from "@/convex/_generated/api";
import { useToday } from "@/lib/useToday";

export function RequestsView() {
  return (
    <>
      <PageHeader
        title="My requests"
        lead="Tools you asked to borrow. Reminders and the automation log for each loan show up here too."
      />
      <SectionBoundary title="Your requests didn't load">
        <Outgoing />
      </SectionBoundary>
    </>
  );
}

function Outgoing() {
  const today = useToday();
  const requests = useQuery(api.requests.outgoing, today ? { today } : "skip");
  if (requests === undefined || today === null) return <ListSkeleton label="Loading your requests…" />;
  return (
    <RequestSections
      requests={requests}
      perspective="borrower"
      today={today}
      empty={
        <RequestsEmpty
          title="You haven't asked to borrow anything yet"
          action={<ButtonLink href="/browse">Browse tools</ButtonLink>}
        >
          Find a tool on the board and pick the days you need it.
        </RequestsEmpty>
      }
    />
  );
}
