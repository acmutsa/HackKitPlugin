import { expect, it } from "vitest";
import { createTestHackkit } from "../testing";
import { CoreSetting } from "../settings";
import { seedTestOwner } from "./seed-test-owner";

it("applies settings as one validated batch, preserving order, defaults and creation metadata", async () => {
	const kit = await createTestHackkit();
	await seedTestOwner(kit);
	const actorAuthId = "owner-auth";
	const { RsvpOpen, RsvpLimit } = CoreSetting;
	const { set, setMany, getValues, resetMany } = kit.settings;
	const original = await set({ actorAuthId, key: RsvpOpen, value: true });
	await expect(
		setMany({
			actorAuthId,
			values: [
				{ key: RsvpOpen, value: false },
				{ key: RsvpLimit, value: -1 },
			],
		}),
	).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
	expect(await getValues([RsvpLimit, RsvpOpen])).toEqual([0, true]);
	const updates = await setMany({
		actorAuthId,
		values: [
			{ key: RsvpLimit, value: 10 },
			{ key: RsvpOpen, value: false },
			{ key: RsvpLimit, value: 25 },
		],
	});
	expect(updates.map((row) => row.value)).toEqual([25, false, 25]);
	expect(updates[1].createdAt).toEqual(original.createdAt);
	expect(await getValues([RsvpOpen, RsvpLimit])).toEqual([false, 25]);
	await resetMany({ actorAuthId, keys: [RsvpOpen, RsvpLimit] });
	expect(await getValues([RsvpOpen, RsvpLimit])).toEqual([false, 0]);
});
