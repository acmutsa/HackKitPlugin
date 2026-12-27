import type { EntityManager } from "@mikro-orm/core";
import { HackKitError } from "../errors";
import { coreModels } from "../models";
import { CoreSetting } from "../settings";
import type { createSettingsApi } from "./settings";
import type { AuthId, User } from "../types";

export type RegisterNewHackerPolicyResult = {
	requireApproval: boolean;
};

/** Staff without hacker registrations do not consume participant capacity. */
export function countApprovedHackers(em: EntityManager) {
	// mapToPk exposes the key as a string, but the ORM can filter on the related user.
	return em.count<{ userId: string | Pick<User, "isApproved"> }>(
		coreModels.hacker.meta.class,
		{ userId: { isApproved: true } },
	);
}

export function createCompetitorRegistrationPolicy(
	em: EntityManager,
	settings: Pick<
		ReturnType<typeof createSettingsApi>,
		"getValue" | "getValues"
	>,
) {
	async function assertCapacityAvailable(
		hackathonCapacity: number,
	): Promise<void> {
		if (
			hackathonCapacity > 0 &&
			(await countApprovedHackers(em)) >= hackathonCapacity
		) {
			throw new HackKitError(
				"INVALID_OPERATION",
				"Hackathon capacity has been reached.",
			);
		}
	}

	return {
		async assertCanRegisterNewHacker(): Promise<RegisterNewHackerPolicyResult> {
			const [
				registrationOpen,
				maximumRegistrations,
				requireApproval,
				capacity,
			] = await settings.getValues([
				CoreSetting.RegistrationOpen,
				CoreSetting.MaximumRegistrations,
				CoreSetting.RequireApproval,
				CoreSetting.HackathonCapacity,
			]);
			if (!registrationOpen) {
				throw new HackKitError(
					"INVALID_OPERATION",
					"Hacker registration is closed.",
				);
			}

			if (
				maximumRegistrations > 0 &&
				(await em.count(coreModels.hacker)) >= maximumRegistrations
			) {
				throw new HackKitError(
					"INVALID_OPERATION",
					"Maximum registrations has been reached.",
				);
			}

			if (!requireApproval) await assertCapacityAvailable(capacity);

			return { requireApproval };
		},

		async assertCanApproveUser(authId: AuthId): Promise<void> {
			const capacity = await settings.getValue(
				CoreSetting.HackathonCapacity,
			);
			if (!capacity) return;
			const hacker = await em.findOne(coreModels.hacker, {
				userId: authId,
			});
			if (!hacker) return;
			await assertCapacityAvailable(capacity);
		},
	};
}

export type CompetitorRegistrationPolicy = ReturnType<
	typeof createCompetitorRegistrationPolicy
>;
