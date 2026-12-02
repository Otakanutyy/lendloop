#!/usr/bin/env node
// Copies the Swagger UI script from node_modules into public/api-docs so the
// /api-docs page can load them from the app's own origin (no CDN).
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const source = dirname(require.resolve("swagger-ui-dist/package.json"));
const target = join(process.cwd(), "public", "api-docs");

mkdirSync(target, { recursive: true });
for (const file of ["swagger-ui-bundle.js"]) {
  copyFileSync(join(source, file), join(target, file));
}
console.error(`Swagger UI assets copied to ${target}`);
