import { expect, test } from "../support/fixtures";

test("a visitor can plan both days and start registration from the mobile menu", async ({
	app,
	page,
}) => {
	test.skip(
		app.template.id !== "minimal",
		"The illustrated event site belongs to the minimal template.",
	);
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto("/");
	await page.getByRole("button", { name: "Open navigation" }).click();
	await page.getByRole("link", { name: "Schedule", exact: true }).click();
	await expect(page.getByRole("tablist")).toBeInViewport();

	const days = page.getByRole("tab");
	await days.first().press("ArrowRight");
	await expect(days.last()).toBeFocused();
	await expect(page.getByRole("tabpanel")).toContainText("Awards");
	await days.first().click();
	await expect(page.getByRole("tabpanel")).toContainText("Check-in");

	await page.getByRole("link", { name: "Register", exact: true }).click();
	await expect(
		page.getByRole("button", { name: "Create account" }),
	).toBeVisible();
});
