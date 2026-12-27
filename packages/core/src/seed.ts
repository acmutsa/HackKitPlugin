import type { EntityManager } from "@mikro-orm/core";
import { coreModels } from "./models";
import type { PermissionKey } from "./types";

export type SeedRoleInput = {
	id: string;
	name: string;
	position: number;
	permissions: PermissionKey[];
	color?: string;
};

export type SeedRolesOptions = {
	em: EntityManager;
	roles: readonly SeedRoleInput[];
	clock?: () => Date;
};

export type SeedRolesResult = {
	insertedRoleIds: string[];
	skippedRoleIds: string[];
};

export async function seedRoles(
	options: SeedRolesOptions,
): Promise<SeedRolesResult> {
	const now = options.clock ?? (() => new Date());

	const em = options.em;
	const insertedRoleIds: string[] = [];
	const skippedRoleIds: string[] = [];

	const existing = await em.find(
		coreModels.role,
		{ id: { $in: options.roles.map((role) => role.id) } },
		{ fields: ["id"] },
	);
	const ids = new Set(existing.map((role) => role.id));
	for (const role of options.roles) {
		if (ids.has(role.id)) {
			skippedRoleIds.push(role.id);
			continue;
		}

		const timestamp = now();
		em.create(coreModels.role, {
			...role,
			createdAt: timestamp,
			updatedAt: timestamp,
		});
		ids.add(role.id);
		insertedRoleIds.push(role.id);
	}

	if (insertedRoleIds.length) await em.flush();
	return { insertedRoleIds, skippedRoleIds };
}
