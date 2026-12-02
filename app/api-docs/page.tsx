import type { Metadata } from "next";
import { Wordmark } from "@/components/Wordmark";
import { SwaggerView } from "./SwaggerView";

export const metadata: Metadata = {
  title: "Integration API",
  description: "OpenAPI reference for the signed endpoints between Convex and n8n.",
};

export default function ApiDocsPage() {
  return (
    <div className="mx-auto max-w-6xl px-5 sm:px-8">
      <header className="flex items-center justify-between gap-4 py-4">
        <Wordmark />
      </header>
      <main id="main" className="pb-16 pt-6">
        <h1 className="display text-[2.25rem] sm:text-[3rem]">Integration API</h1>
        <div className="mt-4 max-w-3xl space-y-3 text-muted">
          <p>
            The app itself talks to Convex through typed functions, so it has no REST API. This page
            documents the signed calls between Convex and n8n: four endpoints n8n calls, and the webhook
            Convex calls when a request changes.
          </p>
          <p>
            Every call carries an HS256 JWT. The payload travels in its claims, so the signature covers it.
            The page is read-only: requests can&apos;t be sent from here.
          </p>
        </div>
        <p className="mt-5 flex flex-wrap gap-x-6 gap-y-2 font-semibold">
          <a className="text-board underline underline-offset-4 hover:text-ink" href="/openapi.yaml" download>
            Download openapi.yaml
          </a>
          <a
            className="text-board underline underline-offset-4 hover:text-ink"
            href="https://github.com/Otakanutyy/lendloop/blob/main/convex/http.ts"
            target="_blank"
            rel="noreferrer"
          >
            Endpoint source on GitHub
          </a>
        </p>
        <SwaggerView />
      </main>
    </div>
  );
}
