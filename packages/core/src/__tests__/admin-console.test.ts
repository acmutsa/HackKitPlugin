import { createTestHackkit, createTestUser } from "../testing";
import { describe, expect, it } from "vitest";
import { CorePermission } from "../permissions";
import { seedTestOwner } from "./seed-test-owner";

describe("admin console reads", () => {
	it("hydrates admin user records and exports flattened rows", async () => {
		const hackkit = await createTestHackkit();
		const ownerRole = await seedTestOwner(hackkit);
		const hackerRole = await hackkit.roles.createRole({
			actorAuthId: "owner-auth",
			id: "hacker",
			name: "Hacker",
			position: ownerRole.position + 1,
			permissions: [CorePermission.HackersRegister],
		});

		await createTestUser(hackkit, {
			authId: "participant-auth",
			email: "participant@example.com",
			name: "Pat Participant",
		});
		await hackkit.userData.completeUserData({
			authId: "participant-auth",
			age: 20,
			gender: "prefer_not_to_answer",
			race: "prefer_not_to_answer",
			ethnicity: "prefer_not_to_answer",
			shirtSize: "m",
			dietaryRestrictions: ["vegetarian"],
			hasAcceptedMLHCodeOfConduct: true,
			hasSharedDataWithMLH: true,
			isEmailable: true,
		});
		await hackkit.roles.assignRoleToUser({
			actorAuthId: "owner-auth",
			targetAuthId: "participant-auth",
			roleId: hackerRole.id,
		});
		await hackkit.users.claimHackTag({
			authId: "participant-auth",
			hackTag: "Pat",
		});
		await hackkit.hackers.registerHacker({
			userId: "participant-auth",
			university: "Hack University",
			major: "Computer Science",
			levelOfStudy: "Undergraduate",
			hackathonsAttended: 1,
			softwareExperience: "Intermediate",
		});
		await hackkit.users.approveUser({
			actorAuthId: "owner-auth",
			targetAuthId: "participant-auth",
			approved: true,
		});

		const byTag = await hackkit.admin.getUserByHackTag({
			actorAuthId: "owner-auth",
			hackTag: "PAT",
		});
		expect(byTag?.user.id).toBe("participant-auth");
		expect(byTag?.role?.name).toBe("Hacker");
		expect(byTag?.hacker?.university).toBe("Hack University");

		const overview = await hackkit.admin.getOverview({
			actorAuthId: "owner-auth",
		});
		expect(overview.totalUsers).toBe(2);
		expect(overview.totalHackers).toBe(1);
		expect(overview.approvedUsers).toBe(1);
		expect(overview.recentUsers).toHaveLength(2);
		const summary = await hackkit.admin.getOverview({
			actorAuthId: "owner-auth",
			recentUsers: "summary",
		});
		expect(summary).toEqual({
			...overview,
			recentUsers: overview.recentUsers.map(
				({ user: { id, name, email } }) => ({
					user: { id, name, email },
				}),
			),
		});
		expect(overview.recentSignups.at(-1)).toEqual({
			date: "2026-05-24",
			count: 2,
		});
		const page = await hackkit.admin.listUsersPage({
			actorAuthId: "owner-auth",
			query: " PARTICIPANT@ ",
		});
		expect(page.total).toBe(1);
		for (const query of ["p_t", "%", "p't"]) {
			const result = await hackkit.admin.listUsersPage({
				actorAuthId: "owner-auth",
				query,
			});
			expect(result).toMatchObject({ total: 0, users: [] });
		}
		expect(page.users[0]).toMatchObject({
			user: { id: "participant-auth" },
			role: { name: "Hacker" },
			hacker: { userId: "participant-auth" },
		});
		expect(page.users[0]).not.toHaveProperty("userData");
		expect(page.users[0].role).not.toHaveProperty("permissions");
		expect(page.users[0].hacker).not.toHaveProperty("university");

		const rows = await hackkit.admin.exportUsers({
			actorAuthId: "owner-auth",
		});
		const participantRow = rows.find(
			(row) => row.id === "participant-auth",
		);
		expect(participantRow).toMatchObject({
			email: "participant@example.com",
			hackTag: "pat",
			role: "Hacker",
			isApproved: true,
			university: "Hack University",
			dietaryRestrictions: "vegetarian",
		});
	});

	it("keeps totals independent of the current page and counts overlapping suspensions once", async () => {
		const hackkit = await createTestHackkit();
		await seedTestOwner(hackkit);
		const actorAuthId = "owner-auth";
		for (let i = 0; i < 51; i++) {
			const id = `user-${i.toString().padStart(2, "0")}`;
			hackkit.em.create(hackkit.models.user, {
				id,
				name: id,
				email: `${id}@example.com`,
				isApproved: i === 0,
				createdAt: new Date("2026-05-22T10:00:00Z"),
			});
		}
		await hackkit.em.flush();
		for (const targetAuthId of ["user-00", "user-01"])
			await hackkit.users.banUser({ actorAuthId, targetAuthId });
		const overview = await hackkit.admin.getOverview({ actorAuthId });
		expect(overview).toMatchObject({
			totalUsers: 52,
			approvedUsers: 1,
			pendingApprovalUsers: 50,
			bannedUsers: 2,
			confirmedRsvps: 0,
			waitlistedRsvps: 0,
		});
		expect(overview.recentUsers).toHaveLength(10);
		expect(overview.recentSignups.at(-3)?.count).toBe(51);
		const first = await hackkit.admin.listUsersPage({ actorAuthId });
		const last = await hackkit.admin.listUsersPage({
			actorAuthId,
			page: 100,
		});
		expect(first.users).toHaveLength(50);
		expect(last).toMatchObject({ page: 2, pages: 2, total: 52 });
		expect(last.users.map(({ user }) => user.id)).toEqual([
			"user-49",
			"user-50",
		]);
		await expect(
			hackkit.admin.listUsersPage({ actorAuthId: "user-02" }),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
	});
});
