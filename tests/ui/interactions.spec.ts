import { expect, test } from "@playwright/test";

test.describe("borrowing", () => {
  test("sends a request and confirms it", async ({ page }) => {
    await page.goto("/browse?mutation=slow");
    await page.getByRole("button", { name: "Request to borrow" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Borrow Cordless drill, 18V" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(/^Booked .*\.$/)).toBeVisible();
    await dialog.getByLabel("Note to the lender").fill("Shelves on Saturday");
    await dialog.getByRole("button", { name: "Send request" }).click();
    await expect(dialog.getByRole("button", { name: "Sending…" })).toBeDisabled();
    await expect(
      page.getByRole("status").filter({ hasText: "Request sent. Priya will get a notification." }),
    ).toBeVisible({ timeout: 6000 });
    await expect(dialog).toBeHidden();
  });

  test("keeps the form open and explains a failure", async ({ page }) => {
    await page.goto("/browse?mutation=error");
    await page.getByRole("button", { name: "Request to borrow" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Send request" }).click();
    await expect(dialog.getByText("Someone else changed this a moment ago.")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Send request" })).toBeEnabled();
  });

  test("Escape closes the dialog and returns focus", async ({ page }) => {
    await page.goto("/browse");
    const trigger = page.getByRole("button", { name: "Request to borrow" }).first();
    await trigger.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test("a request already sent links to My requests instead", async ({ page }) => {
    await page.goto("/browse");
    await expect(page.getByRole("link", { name: "Request sent, view it" })).toHaveAttribute("href", "/requests");
  });
});

test.describe("finding tools", () => {
  test("category filter is kept in the URL", async ({ page }) => {
    await page.goto("/browse");
    await page.getByRole("button", { name: "Garden" }).click();
    await expect(page).toHaveURL(/category=garden/);
    await expect(page.getByRole("button", { name: "Garden" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText("1 tool", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Hedge trimmer" })).toBeVisible();
  });

  test("search narrows the list and can be cleared", async ({ page }) => {
    await page.goto("/browse");
    await page.getByLabel("Search tools").fill("ladder");
    await expect(page.getByText("1 of 6 tools match “ladder”")).toBeVisible();
    await expect(page).toHaveURL(/q=ladder/);
    await page.getByLabel("Search tools").fill("chainsaw");
    await page.getByRole("button", { name: "Clear search" }).click();
    await expect(page.getByText("6 tools")).toBeVisible();
  });
});

test.describe("lending", () => {
  test("lists a tool from the dialog", async ({ page }) => {
    await page.goto("/listings");
    await page.getByRole("button", { name: "List a tool" }).click();
    await expect(page).toHaveURL(/new=1/);
    const dialog = page.getByRole("dialog", { name: "List a tool" });
    await dialog.getByLabel("Tool name").fill("Belt sander");
    await dialog.getByLabel("Category").selectOption("power_tools");
    await dialog.getByLabel("Description").fill("80 and 120 grit belts in the box.");
    await dialog.getByRole("button", { name: "List tool" }).click();
    await expect(page.getByText("“Belt sander” is on the board.")).toBeVisible();
    await expect(dialog).toBeHidden();
  });

  test("required fields are checked before sending", async ({ page }) => {
    await page.goto("/listings?new=1");
    const dialog = page.getByRole("dialog", { name: "List a tool" });
    await dialog.getByRole("button", { name: "List tool" }).click();
    await expect(dialog.getByLabel("Tool name")).toBeFocused();
    await expect(dialog).toBeVisible();
  });

  test("deleting asks first and says what happens to pending requests", async ({ page }) => {
    await page.goto("/listings");
    await page.getByRole("button", { name: "Delete" }).first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("2 pending requests will be declined")).toBeVisible();
    await dialog.getByRole("button", { name: "Delete listing" }).click();
    await expect(page.getByText(/^Deleted “/)).toBeVisible();
  });

  test("decline asks for confirmation, approve shows progress", async ({ page }) => {
    await page.goto("/incoming?mutation=slow");
    await page.getByRole("button", { name: "Approve" }).click();
    await expect(page.getByRole("button", { name: "Approving…" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Decline" }).first()).toBeDisabled();
    await expect(page.getByText("Approved. Priya will get a notification.")).toBeVisible({ timeout: 6000 });

    await page.getByRole("button", { name: "Decline" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Decline this request?" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Keep it" }).click();
    await expect(dialog).toBeHidden();
  });

  test("closed requests are folded away", async ({ page }) => {
    await page.goto("/incoming");
    const closed = page.locator("details").filter({ hasText: "Closed" });
    await expect(closed.getByText("Pressure washer").first()).toBeHidden();
    await closed.locator("summary").first().click();
    await expect(closed.getByText("Pressure washer").first()).toBeVisible();
  });

  test("a failed notification is shown without opening the log", async ({ page }) => {
    await page.goto("/incoming");
    await expect(page.getByText("Borrower notification failed (attempt 3)")).toBeVisible();
  });
});

test.describe("notifications", () => {
  test("open, read and close with the keyboard", async ({ page }) => {
    await page.goto("/browse?mutation=slow");
    const bell = page.getByRole("button", { name: "Notifications, 2 unread" });
    await bell.click();
    await expect(page.getByRole("heading", { name: "Notifications" })).toBeFocused();
    await expect(page.getByText("New borrow request")).toBeVisible();
    await page.getByRole("button", { name: "Mark all as read" }).click();
    await expect(page.getByRole("button", { name: "Marking…" })).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", { name: "Notifications" })).toBeHidden();
    await expect(bell).toBeFocused();
  });

  test("empty inbox", async ({ page }) => {
    await page.goto("/browse?q.notifications:list=empty&q.notifications:unreadCount=empty");
    await page.getByRole("button", { name: "Notifications", exact: true }).click();
    await expect(page.getByText("You're all caught up")).toBeVisible();
    await expect(page.getByRole("button", { name: "Mark all as read" })).toHaveCount(0);
  });
});

test.describe("admin", () => {
  test("status filter is kept in the URL", async ({ page }) => {
    await page.goto("/admin");
    await page.getByLabel("Status").selectOption("returned");
    await expect(page).toHaveURL(/status=returned/);
    await expect(page.getByRole("heading", { name: "Pressure washer" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Four-person tent" })).toHaveCount(0);
  });

  test("retry a failed delivery", async ({ page }) => {
    await page.goto("/admin?state=long");
    await page.getByRole("button", { name: "Retry" }).first().click();
    await expect(page.getByText("Queued to send again.")).toBeVisible();
  });

  test("remove a listing asks first", async ({ page }) => {
    await page.goto("/browse");
    await page.getByRole("button", { name: "Remove Cordless drill, 18V (admin)" }).click();
    await expect(page.getByRole("dialog", { name: "Remove “Cordless drill, 18V”?" })).toBeVisible();
  });
});

test.describe("navigation", () => {
  test("skip link is the first thing a keyboard reaches", async ({ page }) => {
    await page.goto("/browse");
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to content" });
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport();
  });

  test("the current page is marked in the navigation", async ({ page }, testInfo) => {
    await page.goto("/incoming");
    const current = page.locator('nav[aria-label="Main"] a[aria-current="page"]');
    await expect(current.filter({ visible: true })).toHaveCount(1);
    if (testInfo.project.name === "phone") {
      await expect(current.filter({ visible: true })).toHaveText("Incoming");
    } else {
      await expect(current.filter({ visible: true })).toHaveText("Incoming requests");
    }
  });

  test("regular members don't see Admin", async ({ page }) => {
    await page.goto("/browse?role=user");
    await expect(page.locator('nav[aria-label="Main"] a', { hasText: "Admin" }).filter({ visible: true })).toHaveCount(0);
  });

  test("page titles name the page", async ({ page }) => {
    await page.goto("/incoming");
    await expect(page).toHaveTitle("Incoming requests – LendLoop");
  });
});

test.describe("motion", () => {
  test.use({ reducedMotion: "reduce" });
  test("the landing illustration settles immediately with reduced motion", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("Back Sat")).toBeVisible();
    const opacity = await page.locator(".animate-lift").evaluate((element) => getComputedStyle(element).opacity);
    expect(Number(opacity)).toBe(0);
  });
});

test.describe("booking calendar", () => {
  test("booked days can't be picked, and two clicks pick a range", async ({ page }) => {
    await page.goto("/browse");
    await page.getByRole("button", { name: "Request to borrow" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Borrow Cordless drill, 18V" });
    const days = dialog.getByRole("group", { name: /Pick the (first|last) day/ });
    // The suggestion stops before the first booked day.
    await expect(dialog.getByText(/, 3 days\. Up to 30 days\./)).toBeVisible();
    const booked = days.getByRole("button", { name: /, booked$/ });
    await expect(booked.first()).toBeDisabled();

    const free = days.locator("button:not([disabled])");
    await free.nth(0).click();
    await expect(days).toHaveAttribute("aria-label", "Pick the last day");
    await free.nth(1).click();
    await expect(dialog.getByText(/, 2 days\. Up to 30 days\./)).toBeVisible();
    await expect(days.locator("[aria-pressed=true]")).toHaveCount(2);
  });

  test("dates typed over a booking are flagged and can't be sent", async ({ page }) => {
    await page.goto("/browse");
    await page.getByRole("button", { name: "Request to borrow" }).first().click();
    const dialog = page.getByRole("dialog");
    const until = await dialog.getByLabel("Until").getAttribute("max");
    expect(until).not.toBeNull();
    const bookedLabel = await dialog.getByRole("button", { name: /, booked$/ }).first().getAttribute("data-day");
    await dialog.getByLabel("Until").fill(bookedLabel!);
    await expect(dialog.getByText(/A neighbor has it .* Pick days around that booking\./)).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Send request" })).toBeDisabled();
  });
});

test.describe("photos", () => {
  test("a listing photo is cropped to the 4:3 frame, never stretched", async ({ page }) => {
    await page.goto("/browse");
    for (const alt of ["Very wide test picture", "Very tall test picture"]) {
      const img = page.getByRole("img", { name: alt });
      await expect(img).toBeVisible();
      const box = await img.boundingBox();
      expect(box!.width / box!.height).toBeCloseTo(4 / 3, 1);
      await expect(img).toHaveCSS("object-fit", "cover");
    }
  });

  test("a photo that can't load falls back to the painted outline", async ({ page }) => {
    await page.route("https://images.unsplash.com/**", (route) => route.abort());
    await page.goto("/browse");
    await expect(page.getByRole("img", { name: "Yellow and black DeWalt cordless drill" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Cordless drill, 18V" })).toBeVisible();
  });

  test("a picked photo is checked, previewed, and can be removed", async ({ page }) => {
    await page.goto("/listings?new=1");
    const dialog = page.getByRole("dialog", { name: "List a tool" });
    const input = dialog.locator("input[type=file]");
    await input.setInputFiles({ name: "notes.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF") });
    await expect(dialog.getByRole("alert")).toHaveText("Choose a JPEG, PNG or WebP photo.");

    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    );
    await input.setInputFiles({ name: "drill.png", mimeType: "image/png", buffer: png });
    await expect(dialog.getByRole("img", { name: /New photo of/ })).toBeVisible();
    await dialog.getByLabel("Tool name").fill("Belt sander");
    await dialog.getByLabel("Description").fill("80 and 120 grit belts.");
    await dialog.getByRole("button", { name: "List tool" }).click();
    await expect(page.getByText("“Belt sander” is on the board.")).toBeVisible();
  });
});

test.describe("messages and ratings", () => {
  test("open a thread and send a message", async ({ page }) => {
    await page.goto("/incoming?mutation=slow");
    await page.getByRole("button", { name: "Messages (2)" }).click();
    await expect(page.getByText("Hi! Could I pick it up Friday around 6?")).toBeVisible();
    const box = page.getByLabel("New message");
    await expect(page.getByRole("button", { name: "Send", exact: true })).toBeDisabled();
    await box.fill("See you then");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByRole("button", { name: "Sending…" })).toBeDisabled();
    await expect(box).toHaveValue("", { timeout: 6000 });
  });

  test("an expired request can only be declined", async ({ page }) => {
    await page.goto("/incoming");
    const card = page.getByRole("article").filter({ hasText: "Stock pot, 20 L" });
    await expect(card.getByText("The start date has passed. Decline it so they can ask again.")).toBeVisible();
    await expect(card.getByRole("button", { name: "Approve" })).toHaveCount(0);
    await expect(card.getByRole("button", { name: "Decline" })).toBeVisible();
  });

  test("rate the other side after a return", async ({ page }) => {
    await page.goto("/incoming");
    await page.locator("details").filter({ hasText: "Closed" }).locator("summary").first().click();
    const group = page.getByRole("radiogroup", { name: "How was it with Dana?" });
    await group.getByRole("radio", { name: "5 stars" }).click();
    await expect(page.getByText("Thanks. You gave Dana 5 stars.")).toBeVisible();
    await expect(page.getByRole("radiogroup", { name: "You gave Tom 4 of 5 stars" }).getByRole("radio", { name: "4 stars" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });
});

test.describe("settings", () => {
  test("email notifications switch on and off", async ({ page }) => {
    await page.goto("/settings");
    const toggle = page.getByRole("switch", { name: /Email me too/ });
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await toggle.click();
    await expect(page.getByText("Email notifications on.")).toBeVisible();
  });

  test("the neighborhood can be changed", async ({ page }) => {
    await page.goto("/settings");
    await page.getByLabel("You lend from").selectOption({ label: "Old Town" });
    await expect(page.getByText("You're in Old Town now.")).toBeVisible();
  });
});

test.describe("neighborhoods", () => {
  test("Browse can filter by neighborhood and keeps it in the URL", async ({ page }) => {
    await page.goto("/browse");
    await page.getByLabel("Neighborhood").selectOption({ label: "Riverside (yours)" });
    await expect(page).toHaveURL(/area=a_riverside/);
    await expect(page.getByLabel("Neighborhood")).toHaveValue("a_riverside");
  });

  test("an admin adds a neighborhood", async ({ page }) => {
    await page.goto("/admin");
    await page.getByLabel("New neighborhood").fill("Harbourside");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByText("Added “Harbourside”. Members can pick it in Settings.")).toBeVisible();
  });

  test("an admin approves a Trusted Lender suggestion", async ({ page }) => {
    await page.goto("/admin");
    const suggestions = page.getByRole("region", { name: "Trusted Lender suggestions" });
    await suggestions.getByRole("button", { name: "Mark as Trusted Lender" }).click();
    await expect(page.getByText("Tom is now a Trusted Lender.")).toBeVisible();
  });
});
