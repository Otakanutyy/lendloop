import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

/**
 * `LENDLOOP_PREVIEW=1` builds the real pages against fake Convex and Clerk
 * modules (see preview/scenario.ts), into a separate folder. It exists for UI
 * tests and screenshots only.
 */
const preview = process.env.LENDLOOP_PREVIEW === "1";

const previewAliases = {
  "convex/react": "./preview/convex-react.tsx",
  "convex/react-clerk": "./preview/convex-react-clerk.tsx",
  "@clerk/nextjs": "./preview/clerk.tsx",
};

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  distDir: preview ? ".next-preview" : ".next",
  // The docs MCP server (/mcp) reads these at runtime.
  outputFileTracingIncludes: {
    "/mcp": ["./README.md", "./DEPLOY.md", "./public/openapi.yaml", "./n8n/workflows/*.json"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
    resolveAlias: preview ? previewAliases : {},
  },
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

export default nextConfig;
