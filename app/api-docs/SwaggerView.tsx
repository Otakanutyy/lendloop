"use client";

import "swagger-ui-dist/swagger-ui.css";
import Script from "next/script";
import { useEffect, useState } from "react";

type SwaggerUIBundle = (config: Record<string, unknown>) => unknown;

declare global {
  interface Window {
    SwaggerUIBundle?: SwaggerUIBundle;
  }
}

/** Swagger UI, served from this app's own origin and set to read-only. */
export function SwaggerView() {
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    if (state !== "ready" || !window.SwaggerUIBundle) return;
    window.SwaggerUIBundle({
      url: "/openapi.yaml",
      dom_id: "#swagger-ui",
      deepLinking: true,
      docExpansion: "list",
      defaultModelsExpandDepth: 0,
      displayOperationId: false,
      showExtensions: true,
      supportedSubmitMethods: [],
      tryItOutEnabled: false,
    });
  }, [state]);

  return (
    <>
      <Script
        src="/api-docs/swagger-ui-bundle.js"
        strategy="afterInteractive"
        onReady={() => setState("ready")}
        onError={() => setState("failed")}
      />
      {state === "loading" ? (
        <p role="status" className="mt-10 text-muted">
          Loading the API reference…
        </p>
      ) : null}
      {state === "failed" ? (
        <p role="alert" className="mt-10 rounded-xl bg-alert-soft px-4 py-3 font-medium text-alert">
          The API viewer didn&apos;t load. You can still read{" "}
          <a className="underline" href="/openapi.yaml">
            openapi.yaml
          </a>{" "}
          directly.
        </p>
      ) : null}
      <div id="swagger-ui" className="mt-8 overflow-x-auto rounded-2xl bg-surface py-2" />
    </>
  );
}
