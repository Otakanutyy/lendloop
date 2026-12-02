"use client";

import { RotateCw } from "lucide-react";
import { useEffect } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Wordmark } from "@/components/Wordmark";
import { errorMessage } from "@/lib/errors";

export default function RootError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto max-w-2xl px-5 py-10 sm:px-8">
      <Wordmark />
      <main id="main" className="mt-16">
        <h1 className="display text-[2.25rem] sm:text-[3rem]">Something went wrong</h1>
        <p className="mt-4 text-lg text-muted">{errorMessage(error)}</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Button onClick={() => retry()}>
            <RotateCw aria-hidden className="size-4" />
            Try again
          </Button>
          <ButtonLink href="/" variant="secondary">
            Go to the home page
          </ButtonLink>
        </div>
      </main>
    </div>
  );
}
