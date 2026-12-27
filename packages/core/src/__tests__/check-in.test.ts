import { createTestHackkit, createTestUser } from "../testing";
import { describe, expect, it } from "vitest";
import { CorePermission } from "../permissions";
import { seedTestOwner } from "./seed-test-owner";

describe("hackkit access control and check-in", () => {
	it("records hackathon check-in once", async () => {
		const hackkit = await createTestHackkit();
		await seedTestOwner(hackkit, "volunteer-auth");
		await createTestUser(hackkit, {
			authId: "participant-auth",
			email: "p@example.com",
			name: "Pat Participant",
		});

		const checkedIn = await hackkit.users.checkIn({
			actorAuthId: "volunteer-auth",
			targetAuthId: "participant-auth",
		});
		expect(checkedIn.checkedInAt).toBeTruthy();

		await expect(
			hackkit.users.checkIn({
				actorAuthId: "volunteer-auth",
				targetAuthId: "participant-auth",
			}),
		).rejects.toMatchObject({ code: "INVALID_OPERATION" });
	});

	it("records event scans as separate rows", async () => {
		const hackkit = await createTestHackkit();
		await seedTestOwner(hackkit, "volunteer-auth");
		await createTestUser(hackkit, {
			authId: "participant-auth",
			email: "p@example.com",
			name: "Pat Participant",
		});

		const event = await hackkit.events.createEvent({
			actorAuthId: "volunteer-auth",
			title: "Lunch",
			description: "Food",
			startTime: new Date("2026-05-24T13:00:00.000Z"),
			endTime: new Date("2026-05-24T14:00:00.000Z"),
			location: "Hall",
			type: "meal",
			hidden: false,
		});

		const first = await hackkit.events.recordEventScan({
			actorAuthId: "volunteer-auth",
			eventId: event.id,
			targetAuthId: "participant-auth",
		});
		expect(first.hadPriorScans).toBe(false);

		const second = await hackkit.events.recordEventScan({
			actorAuthId: "volunteer-auth",
			eventId: event.id,
			targetAuthId: "participant-auth",
		});
		expect(second.hadPriorScans).toBe(true);
		expect(second.priorScans).toHaveLength(1);
	});

	it("enforces permissions through accessControl", async () => {
		const hackkit = await createTestHackkit();
		await createTestUser(hackkit, {
			authId: "no-role-auth",
			email: "n@example.com",
			name: "No Role",
		});

		await expect(
			hackkit.accessControl.requirePermission(
				"no-role-auth",
				CorePermission.UsersCheckIn,
			),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
	});
});

it("validates partial event edits against stored times and permits clearing the host", async () => {
	const kit = await createTestHackkit();
	await seedTestOwner(kit);
	const actorAuthId = "owner-auth";
	const event = await kit.events.createEvent({
		actorAuthId,
		title: "Lunch",
		description: "Food",
		host: "ACM",
		type: "meal",
		hidden: true,
		startTime: new Date("2026-05-24T13:00:00Z"),
		endTime: new Date("2026-05-24T14:00:00Z"),
	});
	expect(await kit.events.listEvents()).toEqual([]);
	expect(await kit.events.getEvent({ eventId: "missing" })).toBeNull();
	expect(await kit.events.getEvent({ eventId: event.id })).toBeNull();
	expect(await kit.events.listEvents({ actorAuthId })).toHaveLength(1);
	const edit = { actorAuthId, eventId: event.id };
	for (const patch of [
		{ startTime: event.endTime },
		{ endTime: event.startTime },
	]) {
		await expect(
			kit.events.updateEvent({ ...edit, ...patch }),
		).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
	}
	await kit.events.updateEvent({ ...edit, host: null, hidden: false });
	expect(await kit.events.listEvents()).toMatchObject([
		{ host: null, startTime: event.startTime, endTime: event.endTime },
	]);
});

it("accepts the built-in check-in permission when creating and editing volunteer roles", async () => {
	const kit = await createTestHackkit();
	await seedTestOwner(kit);
	const actorAuthId = "owner-auth";
	const role = await kit.roles.createRole({
		actorAuthId,
		name: "Volunteer",
		position: 2,
		permissions: [CorePermission.UsersCheckIn],
	});
	const updated = await kit.roles.updateRole({
		actorAuthId,
		roleId: role.id,
		permissions: [CorePermission.EventsScan, CorePermission.UsersCheckIn],
	});
	expect(updated.permissions).toEqual([
		CorePermission.EventsScan,
		CorePermission.UsersCheckIn,
	]);
	await expect(
		kit.roles.updateRole({
			actorAuthId,
			roleId: role.id,
			permissions: ["missing-namespace"],
		}),
	).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
});
