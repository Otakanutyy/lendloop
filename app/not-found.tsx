import type { Metadata } from "next";
import { CategoryIcon } from "@/components/CategoryIcon";
import { ButtonLink } from "@/components/ui/Button";
import { Wordmark } from "@/components/Wordmark";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className="mx-auto max-w-2xl px-5 py-10 sm:px-8">
      <Wordmark />
      <main id="main" className="mt-16">
        <div className="mb-8 grid size-20 place-items-center rounded-2xl border-[2.5px] border-dashed border-field-line text-field-line">
          <CategoryIcon category="hand_tools" className="size-10" strokeDasharray="3 3" />
        </div>
        <h1 className="display text-[2.25rem] sm:text-[3rem]">Nothing hangs on this hook</h1>
        <p className="mt-4 text-lg text-muted">
          The page you followed doesn&apos;t exist, or the link is out of date.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <ButtonLink href="/browse">Browse tools</ButtonLink>
          <ButtonLink href="/" variant="secondary">
            Go to the home page
          </ButtonLink>
        </div>
      </main>
    </div>
  );
}
