import { coreModels, hasSuperAdmin, withOperationLock } from "@hackkit/core";
import type { HackkitConfig } from "./config";
import { withOrm } from "./orm";

const ownerId = "core.owner";

/** First assignment only. Subsequent changes go through the admin console. */
export async function setupOwner(config: HackkitConfig, userId: string) {
	return withOrm(config, async (orm) => {
		const em = orm.em.fork({ useContext: true });
		return withOperationLock(em, "roles", async () => {
			const role = await em.findOne(coreModels.role, { id: ownerId });
			if (!role || !hasSuperAdmin(role.permissions)) {
				throw new Error(
					"Check the core.owner seed role and run pnpm db:seed.",
				);
			}
			const existing = await em.findOne(coreModels.user, {
				roleId: ownerId,
			});
			if (existing) {
				if (existing.id === userId)
					return "This account is already an owner.";
				throw new Error(
					"An owner already exists. Manage roles in /admin.",
				);
			}

			const user = await em.findOne(coreModels.user, { id: userId });
			if (!user || user.id !== userId) {
				throw new Error(
					"Account not found. Copy the exact User ID from /settings.",
				);
			}
			if (await em.findOne(coreModels.userBan, { authId: userId })) {
				throw new Error(
					"A banned account cannot become the first owner.",
				);
			}
			// Initial registration assigns the participant role, replacing any earlier grant.
			if (!(await em.findOne(coreModels.hacker, { userId }))) {
				throw new Error(
					"Complete hacker registration before assigning the first owner.",
				);
			}
			user.roleId = ownerId;
			await em.flush();
			return "First owner assigned. Open /admin with this account.";
		});
	});
}
