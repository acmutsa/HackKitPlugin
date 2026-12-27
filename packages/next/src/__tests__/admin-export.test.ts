import { expect, it } from "vitest";
import { createTestHackkit, createTestUser } from "@hackkit/core/testing";
import { CorePermission } from "@hackkit/core";
import { exportUsersCsv } from "../admin-export";

it("exports spreadsheet-safe CSV only to active organizers", async () => {
	const hackkit = await createTestHackkit();
	const authId = "staff";
	await createTestUser(hackkit, {
		authId,
		email: "staff@example.com",
		name: '=SUM(1,2) "Pat"',
	});
	const download = () => exportUsersCsv({ hackkit, authId });
	expect((await exportUsersCsv({ hackkit, authId: null })).status).toBe(401);
	expect((await download()).status).toBe(403);
	hackkit.em.create(hackkit.models.role, {
		id: "staff",
		name: "Staff",
		position: 1,
		permissions: [CorePermission.UsersView],
	});
	const user = await hackkit.em.findOneOrFail(hackkit.models.user, {
		id: authId,
	});
	user.roleId = "staff";
	await hackkit.em.flush();
	const csv = await download();
	expect(csv.headers.get("cache-control")).toContain("no-store");
	expect(await csv.text()).toContain(`"'=SUM(1,2) ""Pat"""`);
	hackkit.em.create(hackkit.models.userBan, {
		authId,
		bannedByAuthId: authId,
	});
	await hackkit.em.flush();
	expect((await download()).status).toBe(403);
});
