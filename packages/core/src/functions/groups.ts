import { serialize } from "@mikro-orm/core";
import { withOperationLock } from "../mikro/operation";
import { HackKitError } from "../errors";
import type { HackkitRuntimeContext } from "../hackkit-context";
import { coreModels } from "../models";
import type { AuthId, Hacker } from "../types";
import type { HackkitGroup } from "../groups";
import { getEnabledGroups } from "../groups";

export type GroupsApiContext = Pick<
	HackkitRuntimeContext,
	"em" | "now" | "groups"
>;

export function createGroupsApi(context: GroupsApiContext) {
	const { em, now, groups } = context;
	const enabledGroups = getEnabledGroups(groups);

	async function assignGroupToHacker(
		authId: AuthId,
		groupId: string,
	): Promise<Hacker> {
		const group = groups.find((candidate) => candidate.id === groupId);
		if (!group) {
			throw new HackKitError("NOT_FOUND", "Group not found.");
		}
		const updated = await em.findOne(coreModels.hacker, { userId: authId });
		if (!updated) {
			throw new HackKitError("NOT_FOUND", "Hacker not found.");
		}
		updated.group = group.id;
		updated.updatedAt = now();
		await em.flush();
		return serialize(updated);
	}

	return {
		listGroups(): readonly HackkitGroup[] {
			return groups;
		},

		async getGroupForAuthId(authId: AuthId): Promise<HackkitGroup | null> {
			const hacker = await em.findOne(coreModels.hacker, {
				userId: authId,
			});
			if (!hacker?.group) return null;
			return groups.find((group) => group.id === hacker.group) ?? null;
		},

		async assignGroup(input: {
			authId: AuthId;
			groupId: string;
		}): Promise<Hacker> {
			return withOperationLock(em, "groups", async () => {
				return assignGroupToHacker(input.authId, input.groupId);
			});
		},

		async assignNextGroup(authId: AuthId): Promise<Hacker | null> {
			return withOperationLock(em, "groups", async () => {
				const hacker = await em.findOne(coreModels.hacker, {
					userId: authId,
				});
				if (!hacker) return null;
				if (hacker.group) return serialize(hacker);

				if (enabledGroups.length === 0) return serialize(hacker);

				const counts = await em.countBy(coreModels.hacker, "group", {
					where: { group: { $ne: null } },
				});
				const size = (id: string) =>
					Object.hasOwn(counts, id) ? counts[id] : 0;
				// On a tie, keep the first group in configuration order.
				const nextGroup = enabledGroups.reduce((best, group) =>
					size(group.id) < size(best.id) ? group : best,
				);
				return assignGroupToHacker(authId, nextGroup.id);
			});
		},
	};
}

export type GroupsApi = ReturnType<typeof createGroupsApi>;
