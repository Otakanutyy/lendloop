/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as admin from "../admin.js";
import type * as areas from "../areas.js";
import type * as automation from "../automation.js";
import type * as crons from "../crons.js";
import type * as demo from "../demo.js";
import type * as http from "../http.js";
import type * as messages from "../messages.js";
import type * as model_auth from "../model/auth.js";
import type * as model_automationApi from "../model/automationApi.js";
import type * as model_availability from "../model/availability.js";
import type * as model_config from "../model/config.js";
import type * as model_dates from "../model/dates.js";
import type * as model_domain from "../model/domain.js";
import type * as model_errors from "../model/errors.js";
import type * as model_events from "../model/events.js";
import type * as model_loans from "../model/loans.js";
import type * as model_outbox from "../model/outbox.js";
import type * as model_permissions from "../model/permissions.js";
import type * as model_ratings from "../model/ratings.js";
import type * as model_requestLifecycle from "../model/requestLifecycle.js";
import type * as model_signing from "../model/signing.js";
import type * as model_validation from "../model/validation.js";
import type * as model_views from "../model/views.js";
import type * as notifications from "../notifications.js";
import type * as ratings from "../ratings.js";
import type * as requests from "../requests.js";
import type * as tools from "../tools.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  "admin": typeof admin;
  "areas": typeof areas;
  "automation": typeof automation;
  "crons": typeof crons;
  "demo": typeof demo;
  "http": typeof http;
  "messages": typeof messages;
  "model/auth": typeof model_auth;
  "model/automationApi": typeof model_automationApi;
  "model/availability": typeof model_availability;
  "model/config": typeof model_config;
  "model/dates": typeof model_dates;
  "model/domain": typeof model_domain;
  "model/errors": typeof model_errors;
  "model/events": typeof model_events;
  "model/loans": typeof model_loans;
  "model/outbox": typeof model_outbox;
  "model/permissions": typeof model_permissions;
  "model/ratings": typeof model_ratings;
  "model/requestLifecycle": typeof model_requestLifecycle;
  "model/signing": typeof model_signing;
  "model/validation": typeof model_validation;
  "model/views": typeof model_views;
  "notifications": typeof notifications;
  "ratings": typeof ratings;
  "requests": typeof requests;
  "tools": typeof tools;
  "users": typeof users;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
