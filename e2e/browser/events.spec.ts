import { expect, test } from "../support/fixtures";
import { signup } from "../support/accounts";
import { databaseAction, signIn } from "../support/browser";

test.use({ timezoneId: "Asia/Tokyo" });

test("editing an event in a different time zone preserves the scheduled instant", async ({
	app,
	page,
	request,
}) => {
	test.skip(
		app.template.id !== "full",
		"The full starter has the event editor.",
	);
	const owner = await signup(request, app.baseURL);
	await databaseAction(app, "promote", owner.id);
	await signIn(page, owner);
	await page.goto("/admin/events/new");
	const title = `Workshop ${owner.tag}`;
	await page.getByLabel("Title").fill(title);
	await page.getByLabel("Description").fill("Time zone test");
	await page.getByLabel("Start time").fill("2027-06-15T09:30");
	await page.getByLabel("End time").fill("2027-06-15T10:30");
	await page.getByRole("combobox", { name: "Type" }).click();
	await page.getByRole("option", { name: "Workshop" }).click();
	await page.getByRole("button", { name: "Create event" }).click();

	const row = page.getByRole("row").filter({ hasText: title });
	const instant = "2027-06-15T00:30:00.000Z";
	await expect(row.locator("time")).toHaveAttribute("datetime", instant);
	await row.getByRole("link", { name: "Edit" }).click();
	await expect(page.getByLabel("Start time")).toHaveValue("2027-06-15T09:30");
	await expect(page.getByLabel("End time")).toHaveValue("2027-06-15T10:30");
	await page.getByLabel("Title").fill(title + " updated");
	await page.getByRole("button", { name: "Save changes" }).click();
	await expect(row).toContainText("updated");
	await expect(row.locator("time")).toHaveAttribute("datetime", instant);

	await page.goto("/schedule");
	const entry = page.getByRole("listitem").filter({ hasText: title });
	await expect(entry).toContainText("9:30");
	await expect(entry).toContainText("10:30");
});
