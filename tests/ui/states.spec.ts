import { expect, test } from "@playwright/test";
import { expectAccessible, expectNoHorizontalScroll, trackErrors } from "./helpers";

/**
 * Every page in every state it can be in: data, empty, loading, failed, very
 * long content, signed out, account setup, offline, not an admin, not found.
 * Each case checks what the person sees, that nothing scrolls sideways, that
 * no script error escaped, and that axe finds no serious accessibility issues.
 */
type Case = { name: string; path: string; expectText: string | RegExp; role?: "status" | "alert" };

const CASES: Case[] = [
  // Public page
  { name: "home with tools", path: "/", expectText: "On the board right now" },
  { name: "home board empty", path: "/?state=empty", expectText: "The board is empty right now" },
  { name: "home board loading", path: "/?state=loading", expectText: "Loading the board…", role: "status" },
  { name: "home board failed", path: "/?q.tools:listAvailablePublic=error", expectText: "The board didn't load" },
  { name: "home long names", path: "/?state=long", expectText: "Heavy-duty cordless hammer drill" },

  // Browse
  { name: "browse", path: "/browse", expectText: "6 tools" },
  { name: "browse empty", path: "/browse?state=empty", expectText: "Nothing on the board yet" },
  { name: "browse category empty", path: "/browse?state=empty&category=ladders", expectText: "No ladders on the board yet" },
  { name: "browse loading", path: "/browse?q.tools:list=loading", expectText: "Loading tools…", role: "status" },
  { name: "browse failed", path: "/browse?q.tools:list=error", expectText: "The tools didn't load" },
  { name: "browse long content", path: "/browse?state=long", expectText: "15 tools" },
  { name: "browse search no match", path: "/browse?q=chainsaw", expectText: "No tools match “chainsaw”" },
  { name: "browse neighborhood empty", path: "/browse?q.tools:list=empty&area=a_oldtown", expectText: "Nothing listed in Old Town yet" },
  { name: "browse stale neighborhood link", path: "/browse?area=gone", expectText: "6 tools" },

  // My listings
  { name: "listings", path: "/listings", expectText: "3 listings" },
  { name: "listings empty", path: "/listings?state=empty", expectText: "You haven't listed anything yet" },
  { name: "listings failed", path: "/listings?q.tools:mine=error", expectText: "Your listings didn't load" },
  { name: "listings add dialog", path: "/listings?new=1", expectText: "The board crops it to 4:3 as shown" },

  // Requests
  { name: "my requests", path: "/requests", expectText: "With you now" },
  { name: "my requests empty", path: "/requests?state=empty", expectText: "You haven't asked to borrow anything yet" },
  { name: "my requests loading", path: "/requests?q.requests:outgoing=loading", expectText: "Loading your requests…", role: "status" },
  { name: "incoming", path: "/incoming", expectText: "Waiting for your answer" },
  { name: "incoming empty", path: "/incoming?state=empty", expectText: "Nobody has asked for your tools yet" },
  { name: "incoming failed", path: "/incoming?q.requests:incoming=error", expectText: "Incoming requests didn't load" },
  { name: "incoming long content", path: "/incoming?state=long", expectText: "Maximiliana Oyelaran-Featherstonehaugh" },

  // Settings
  { name: "settings", path: "/settings", expectText: "Email me too" },
  { name: "settings without neighborhoods", path: "/settings?q.areas:list=empty", expectText: "No neighborhoods yet" },

  // Admin
  { name: "admin healthy", path: "/admin", expectText: "Everything is reaching n8n." },
  { name: "admin with failures", path: "/admin?state=long", expectText: "Some notifications or runs need attention." },
  { name: "admin one section failed", path: "/admin?q.admin:users=error", expectText: "Members didn't load" },
  { name: "admin late schedule", path: "/admin?state=long", expectText: /Late\. Last ran/ },
  { name: "admin no suggestions", path: "/admin?q.admin:trustedSuggestions=empty", expectText: "No suggestions right now." },
  { name: "admin as a regular user", path: "/admin?role=user", expectText: "This page is for admins" },

  // Session and connection
  { name: "signed out", path: "/browse?auth=out", expectText: "Sign in to use the board" },
  { name: "auth loading", path: "/browse?auth=loading", expectText: "Loading your board…", role: "status" },
  { name: "account setup pending", path: "/browse?setup=pending", expectText: "Setting up your account…" },
  { name: "account setup failed", path: "/browse?setup=error", expectText: "We couldn't set up your account" },
  { name: "offline", path: "/incoming?conn=offline", expectText: "You're offline." },
  { name: "whole page failed", path: "/browse?state=error", expectText: "Something went wrong" },
  { name: "not found", path: "/no-such-page", expectText: "Nothing hangs on this hook" },
];

for (const item of CASES) {
  test(`${item.name}`, async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto(item.path);
    if (item.role) {
      await expect(page.getByRole(item.role, { name: item.expectText })).toBeVisible();
    } else {
      await expect(page.getByText(item.expectText).first()).toBeVisible();
    }
    await expectNoHorizontalScroll(page);
    await expectAccessible(page);
    // Failed queries are expected to throw; the boundary turns them into UI.
    const unexpected = errors.filter((message) => !message.includes("[CONVEX Q("));
    expect(unexpected).toEqual([]);
  });
}
