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
	// Cross a batch boundary with tied timestamps, then include an older account.
	const ids = Array.from(
		{ length: 501 },
		(_, i) => "member-" + String(i).padStart(3, "0"),
	);
	for (const id of ids) {
		hackkit.em.create(hackkit.models.user, {
			id,
			email: id + "@example.com",
			name: id,
			createdAt: new Date("2026-06-01T12:00:00Z"),
		});
	}
	await hackkit.em.flush();
	const csv = await download();
	expect(csv.headers.get("cache-control")).toContain("no-store");
	const [header, ...rows] = (await csv.text()).split("\r\n");
	expect(header).toMatch(/^id,email,name,/);
	expect(rows.map((row) => row.split(",")[0])).toEqual([...ids, authId]);
	expect(rows.at(-1)).toContain(`"'=SUM(1,2) ""Pat"""`);
	hackkit.em.create(hackkit.models.userBan, {
		authId,
		bannedByAuthId: authId,
	});
	await hackkit.em.flush();
	expect((await download()).status).toBe(403);
});
