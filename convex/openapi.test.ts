// @vitest-environment node
import { readFile } from "node:fs/promises";
import { Validator } from "@seriousme/openapi-schema-validator";
import type { GenericValidator } from "convex/values";
import { describe, expect, test } from "vitest";
import { parse } from "yaml";
import http from "./http";
import {
  AUTOMATION_PURPOSES,
  emailLookupInputValidator,
  notificationInputValidator,
  overdueLoanValidator,
  reminderStatusInputValidator,
  staleNudgeValidator,
  upcomingPickupValidator,
  upcomingReturnValidator,
  weeklyStatsValidator,
  workflowFailureInputValidator,
} from "./model/automationApi";
import { CLOSE_REASONS, REQUEST_STATUSES } from "./model/domain";
import { NOTIFICATION_KINDS, requestEventPayloadValidator } from "./model/events";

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
    ["EmailLookupClaim", emailLookupInputValidator],
  ] as const)("%s has the same fields as the Convex validator", (name, validator) => {
    expect(shapeOfSchema(spec.components.schemas[name])).toEqual(shapeOf(validator));
  });

  const itemsOf = (schema: string, property: string) =>
    (spec.components.schemas[schema].properties?.[property] as { items: Schema }).items;

  test.each([
    ["OverdueLoans.loans", () => itemsOf("OverdueLoans", "loans"), overdueLoanValidator],
    ["UpcomingLoans.pickups", () => itemsOf("UpcomingLoans", "pickups"), upcomingPickupValidator],
    ["UpcomingLoans.returns", () => itemsOf("UpcomingLoans", "returns"), upcomingReturnValidator],
    ["StaleRequests.nudges", () => itemsOf("StaleRequests", "nudges"), staleNudgeValidator],
    [
      "WeeklySummary.stats",
      () => spec.components.schemas.WeeklySummary.properties?.stats as Schema,
      weeklyStatsValidator,
    ],
  ] as const)("%s has the same fields as the Convex validator", (_name, schema, validator) => {
    expect(shapeOfSchema(schema())).toEqual(shapeOf(validator));
  });

  test("request statuses, close reasons and notification kinds match the domain model", () => {
    expect(spec.components.schemas.RequestStatus.enum).toEqual([...REQUEST_STATUSES]);
    const request = spec.components.schemas.RequestEvent.properties?.request as Schema;
    expect(request.properties?.closeReason.enum).toEqual([...CLOSE_REASONS, null]);
    expect(spec.components.schemas.NotificationClaim.properties?.kind.enum).toEqual([...NOTIFICATION_KINDS]);
  });
});
