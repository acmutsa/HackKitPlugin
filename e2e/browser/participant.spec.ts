import { test, expect } from "../support/fixtures";
import {
	accountDetails,
	signup,
	completeRegistration,
} from "../support/accounts";
import { registerThroughUI, signIn, databaseAction } from "../support/browser";

test("signup, onboarding, persisted registration, signout and signin", async ({
	page,
}) => {
	const account = accountDetails();
	await registerThroughUI(page, account);
	await expect(
		page.getByRole("heading", { name: `Welcome, ${account.name}` }),
	).toBeVisible();
	await page.getByRole("button", { name: "Open account menu" }).click();
	await page.getByRole("menuitem", { name: "Log out" }).click();
	await expect(page).toHaveURL(/\/sign-in$/);
	await signIn(page, account);
	await page.goto("/dashboard");
	await expect(page).toHaveURL(/\/dashboard$/);
	await expect(page.getByText(account.tag, { exact: true })).toBeVisible();
	await page.goto("/settings/registration");
	await expect(
		page.getByRole("combobox", { name: "University", exact: true }),
	).toContainText("University of Texas at San Antonio");
});

test("unsaved registration details survive a reload only in the editing tab", async ({
	app,
	page,
	request,
}) => {
	const account = await signup(request, app.baseURL);
	await completeRegistration(app.baseURL, account);
	await signIn(page, account);
	await page.goto("/settings/registration");
	const note = page.getByLabel("Accommodation note");
	await note.fill("Check the venue details");
	await page.reload();
	await expect(note).toHaveValue("Check the venue details");
	const other = await page.context().newPage();
	try {
		await other.goto(page.url());
		await expect(other.getByLabel("Accommodation note")).toHaveValue("");
	} finally {
		await other.close();
	}
});

test("anonymous and incomplete accounts are redirected; participants cannot open admin pages", async ({
	app,
	page,
	request,
}) => {
	await page.goto("/dashboard");
	await expect(page).toHaveURL(/\/sign-in(?:\?.*)?$/);
	const account = await signup(request, app.baseURL);
	await signIn(page, account);
	await page.goto("/dashboard");
	await expect(page).toHaveURL(/\/onboarding\/hacktag$/);
	await completeRegistration(app.baseURL, account);
	await page.goto("/dashboard");
	await expect(page).toHaveURL(/\/dashboard$/);
	const denied = await page.goto("/admin");
	expect(denied?.status()).toBe(404);
	await expect(
		page.getByRole("heading", { name: "Admin Overview" }),
	).not.toBeVisible();
});

test("a registered participant waits for approval when approval is required", async ({
	app,
	page,
	request,
}) => {
	const owner = await signup(request, app.baseURL);
	await databaseAction(app, "promote", owner.id);
	await databaseAction(app, "approval", owner.id, true);
	try {
		const account = await signup(request, app.baseURL);
		await completeRegistration(app.baseURL, account);
		await signIn(page, account);
		await page.goto("/dashboard");
		await expect(page).toHaveURL(/\/i\/approval$/);
		await expect(
			page.getByRole("heading", {
				name: "Your account is awaiting approval.",
			}),
		).toBeVisible();
	} finally {
		await databaseAction(app, "approval", owner.id, false);
	}
});

test("a seeded owner can open basic administration", async ({
	app,
	page,
	request,
}) => {
	const owner = await signup(request, app.baseURL);
	await databaseAction(app, "promote", owner.id);
	await signIn(page, owner);
	for (const [path, heading] of [
		["/admin", "Admin Overview"],
		["/admin/roles", "Roles"],
		["/admin/settings", "Hackathon Settings"],
		["/admin/users", "Users"],
	]) {
		const response = await page.goto(path);
		expect(response?.status()).toBe(200);
		await expect(
			page.getByRole("heading", { name: heading, exact: true }),
		).toBeVisible();
	}

	const search = page.getByRole("searchbox", { name: "Search users" });
	await search.fill(owner.email.toUpperCase());
	await search.press("Enter");
	await expect(
		page.getByText("Matching users: 1", { exact: true }),
	).toBeVisible();
	await expect(page.getByRole("table")).toContainText(owner.email);
	await search.fill("no-match-" + owner.email);
	await search.press("Enter");
	await expect(page.getByText("No users match your search.")).toBeVisible();
	await page.getByRole("link", { name: "Clear", exact: true }).click();
	await expect(search).toHaveValue("");
	await expect(page.getByRole("table")).toContainText(owner.email);
});

test("organizers can save registered permissions and clear a role color", async ({
	app,
	page,
	request,
}) => {
	const owner = await signup(request, app.baseURL);
	await databaseAction(app, "promote", owner.id);
	await signIn(page, owner);
	await page.goto("/admin/roles");
	const create = page.getByRole("form", { name: "Create Role" });
	await create.getByLabel("Name", { exact: true }).fill("Guide");
	await create.getByLabel("Color").fill("#123456");
	const permission =
		app.template.id === "full" ? "teams.invite.send" : "core.users.checkIn";
	await create.getByRole("checkbox", { name: permission }).click();
	await create.getByRole("button", { name: "Create Role" }).click();

	const edit = page.getByRole("form", { name: "Edit Guide" });
	await expect(
		edit.getByRole("checkbox", { name: permission }),
	).toBeChecked();
	await edit.getByLabel("Name", { exact: true }).fill("Volunteer");
	await edit.getByLabel("Color").clear();
	await edit.getByRole("button", { name: "Update Role" }).click();
	const updated = page.getByRole("form", { name: "Edit Volunteer" });
	await expect(updated).toBeVisible();
	await page.reload();
	await expect(updated.getByLabel("Color")).toHaveValue("");
	await expect(
		updated.getByRole("checkbox", { name: permission }),
	).toBeChecked();
});

test("capacity warns below current approvals and accepts an unlimited value", async ({
	app,
	page,
	request,
}) => {
	const owner = await signup(request, app.baseURL);
	await databaseAction(app, "promote", owner.id);
	for (let i = 0; i < 2; i++) {
		await completeRegistration(
			app.baseURL,
			await signup(request, app.baseURL),
		);
	}
	await signIn(page, owner);
	await page.goto("/admin/settings");
	const capacity = page.getByRole("spinbutton", {
		name: "Hackathon capacity",
	});
	const warning = page.getByText(/This limit is below the current count/);
	await capacity.fill("1");
	await expect(warning).toBeVisible();
	await capacity.fill("0");
	await expect(warning).toHaveCount(0);
});

test("a stale session allows signing in and retrying a failed request", async ({
	app,
	page,
	request,
}) => {
	const account = await signup(request, app.baseURL);
	await page.context().addCookies([
		{
			name: "better-auth.session_token",
			value: "expired",
			url: app.baseURL,
		},
	]);
	await page.goto("/sign-in");
	await page.getByLabel("Email", { exact: true }).fill(account.email);
	await page.getByLabel("Password", { exact: true }).fill(account.password);
	await page.route("**/api/auth/sign-in/email", (route) => route.abort(), {
		times: 1,
	});
	const submit = page.getByRole("button", { name: "Sign in", exact: true });
	await submit.click();
	await expect(
		page.getByRole("alert").filter({ hasText: /.+/ }),
	).toBeVisible();
	await expect(submit).toBeEnabled();
	await submit.click();
	await expect(page).toHaveURL(/\/$/);
});
