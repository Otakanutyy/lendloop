"use client";

import { RotateCw } from "lucide-react";
import { useEffect } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { errorMessage } from "@/lib/errors";

/** Keeps the header and navigation when a page fails, so people can move on. */
export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div role="alert" className="max-w-xl">
      <h1 className="display text-[2rem] sm:text-[2.5rem]">This page didn&apos;t load</h1>
      <p className="mt-3 text-muted">{errorMessage(error)}</p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Button onClick={() => retry()}>
          <RotateCw aria-hidden className="size-4" />
          Try again
        </Button>
        <ButtonLink href="/browse" variant="secondary">
          Go to Browse tools
        </ButtonLink>
      </div>
    </div>
  );
}
