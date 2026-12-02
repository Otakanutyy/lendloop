// @vitest-environment node
import { readFile } from "node:fs/promises";
import { Validator } from "@seriousme/openapi-schema-validator";
import type { GenericValidator } from "convex/values";
import { describe, expect, test } from "vitest";
import { parse } from "yaml";
import http from "./http";
import {
  AUTOMATION_PURPOSES,
  notificationInputValidator,
  overdueLoanValidator,
  reminderStatusInputValidator,
  workflowFailureInputValidator,
} from "./model/automationApi";
import { REQUEST_STATUSES } from "./model/domain";
import { requestEventPayloadValidator } from "./model/events";

/**
 * Keeps public/openapi.yaml honest: it must be a valid OpenAPI 3.1 document,
 * list every HTTP route Convex serves, and describe each signed payload with
 * exactly the fields the Convex validators accept.
 */

type Schema = { required?: string[]; properties?: Record<string, Schema>; enum?: unknown[] };
type Spec = {
  paths: Record<string, Record<string, { "x-token-claims"?: { purpose: string } }>>;
  components: { schemas: Record<string, Schema> };
};

const SPEC_PATH = new URL("../public/openapi.yaml", import.meta.url);
const spec = parse(await readFile(SPEC_PATH, "utf8")) as Spec;

type ObjectValidator = { kind: "object"; fields: Record<string, GenericValidator & { isOptional: string }> };

function shapeOf(validator: GenericValidator) {
  const fields = (validator as unknown as ObjectValidator).fields;
  return {
    properties: Object.keys(fields).sort(),
    required: Object.entries(fields)
      .filter(([, field]) => field.isOptional !== "optional")
      .map(([name]) => name)
      .sort(),
  };
}

function shapeOfSchema(schema: Schema) {
  return {
    properties: Object.keys(schema.properties ?? {}).sort(),
    required: [...(schema.required ?? [])].sort(),
  };
}

describe("public/openapi.yaml", () => {
  test("is a valid OpenAPI 3.1 document", async () => {
    const validator = new Validator();
    const result = await validator.validate(spec);
    expect(result.errors ?? []).toEqual([]);
    expect(result.valid).toBe(true);
    expect(validator.version).toBe("3.1");
  });

  test("documents every route in convex/http.ts with the right method", () => {
    const routes = http.getRoutes().map(([path, method]) => `${method} ${path}`).sort();
    const documented = Object.entries(spec.paths)
      .filter(([path]) => path.startsWith("/automation/"))
      .flatMap(([path, operations]) =>
        Object.keys(operations)
          .filter((key) => key !== "servers")
          .map((method) => `${method.toUpperCase()} ${path}`),
      )
      .sort();
    expect(documented).toEqual(routes);
  });

  test("names the token purpose each endpoint checks", () => {
    const purposes = Object.values(spec.paths)
      .flatMap((operations) => Object.values(operations))
      .map((operation) => operation["x-token-claims"]?.purpose)
      .filter((purpose): purpose is string => purpose !== undefined)
      .sort();
    expect(purposes).toEqual([...Object.values(AUTOMATION_PURPOSES), "request.event"].sort());
  });

  test.each([
    ["NotificationClaim", notificationInputValidator],
    ["ReminderStatusClaim", reminderStatusInputValidator],
    ["WorkflowFailureClaim", workflowFailureInputValidator],
    ["RequestEvent", requestEventPayloadValidator],
  ] as const)("%s has the same fields as the Convex validator", (name, validator) => {
    expect(shapeOfSchema(spec.components.schemas[name])).toEqual(shapeOf(validator));
  });

  test("overdue loans have the same fields as the Convex validator", () => {
    const loans = spec.components.schemas.OverdueLoans.properties?.loans as { items: Schema };
    expect(shapeOfSchema(loans.items)).toEqual(shapeOf(overdueLoanValidator));
  });

  test("request statuses match the domain model", () => {
    expect(spec.components.schemas.RequestStatus.enum).toEqual([...REQUEST_STATUSES]);
  });
});
