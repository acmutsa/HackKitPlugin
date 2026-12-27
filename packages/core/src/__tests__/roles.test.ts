import { expect, it } from "vitest";
import { CorePermission } from "../permissions";
import { createTestHackkit, createTestUser } from "../testing";
import { seedTestOwner } from "./seed-test-owner";

it("keeps the default participant role available before the first registration", async () => {
	const kit = await createTestHackkit({
		defaultCompetitorRoleId: "participant",
	});
	const actorAuthId = "owner-auth";
	await seedTestOwner(kit);
	await kit.roles.createRole({
		actorAuthId,
		id: "participant",
		name: "Participant",
		position: 10,
		permissions: [],
	});
	await expect(
		kit.roles.deleteRole({ actorAuthId, roleId: "participant" }),
	).rejects.toMatchObject({ code: "INVALID_OPERATION" });
});

it("requires a super admin to manage super admin roles regardless of their display position", async () => {
	const kit = await createTestHackkit();
	await seedTestOwner(kit);
	const owner = { actorAuthId: "owner-auth" };
	const actorAuthId = "organizer";
	await createTestUser(kit, {
		authId: actorAuthId,
		email: "organizer@example.com",
		name: "Organizer",
	});
	const organizer = await kit.roles.createRole({
		...owner,
		name: "Organizer",
		position: 1,
		permissions: [CorePermission.Admin],
	});
	await kit.roles.assignRoleToUser({
		...owner,
		targetAuthId: actorAuthId,
		roleId: organizer.id,
	});
	expect(
		await kit.accessControl.hasPermission(
			actorAuthId,
			CorePermission.SuperAdmin,
		),
	).toBe(false);
	const otherOwner = await kit.roles.createRole({
		...owner,
		name: "Other owner",
		position: 2,
		permissions: [CorePermission.SuperAdmin],
	});
	await expect(
		kit.roles.updateRole({
			actorAuthId,
			roleId: otherOwner.id,
			permissions: [],
		}),
	).rejects.toMatchObject({ code: "FORBIDDEN" });
	await expect(
		kit.roles.updateRole({
			...owner,
			roleId: otherOwner.id,
			permissions: [],
		}),
	).resolves.toMatchObject({ permissions: [] });
});

it("limits delegated role grants to the permissions the manager holds", async () => {
	const kit = await createTestHackkit();
	await seedTestOwner(kit);
	const owner = { actorAuthId: "owner-auth" };
	const actorAuthId = "role-manager";
	await createTestUser(kit, {
		authId: actorAuthId,
		name: "Manager",
		email: "manager@example.com",
	});
	const manager = await kit.roles.createRole({
		...owner,
		name: "Manager",
		position: 1,
		permissions: [
			CorePermission.RolesCreate,
			CorePermission.RolesUpdate,
			CorePermission.UsersView,
		],
	});
	await kit.roles.assignRoleToUser({
		...owner,
		targetAuthId: actorAuthId,
		roleId: manager.id,
	});
	const role = await kit.roles.createRole({
		actorAuthId,
		name: "Reader",
		color: "#ccc",
		position: 2,
		permissions: [CorePermission.UsersView],
	});
	await expect(
		kit.roles.updateRole({
			actorAuthId,
			roleId: role.id,
			permissions: [CorePermission.Admin],
		}),
	).rejects.toMatchObject({ code: "FORBIDDEN" });
	await expect(
		kit.roles.updateRole({
			actorAuthId,
			roleId: role.id,
			color: null,
		}),
	).resolves.toMatchObject({
		color: null,
		permissions: [CorePermission.UsersView],
	});
});
