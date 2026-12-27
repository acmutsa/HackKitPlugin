import { serialize, type EntityManager } from "@mikro-orm/core";
import { HackKitError, parseInput } from "../errors";
import type { HackkitRuntimeContext } from "../hackkit-context";
import { withOperationLock } from "../mikro/operation";
import { requireUserEntity } from "../mikro/user";
import { coreModels } from "../models";
import { CorePermission, hasSuperAdmin } from "../permissions";
import {
	assignRoleSchema,
	createRoleSchema,
	deleteRoleSchema,
	updateRoleSchema,
} from "../schemas";
import type { AuthId, Role, RoleId, User } from "../types";

export async function requireRoleEntity(em: EntityManager, id: RoleId) {
	const role = await em.findOne(coreModels.role, { id });
	if (!role) throw new HackKitError("NOT_FOUND", "Role not found.");
	return role;
}

/** Run under the roles lock. A role edit can demote several owners at once. */
export async function requireRemainingSuperAdmin(
	em: EntityManager,
	removing: { roleId: RoleId } | { userId: AuthId },
) {
	const roles = await em.find(
		coreModels.role,
		"roleId" in removing ? { id: { $ne: removing.roleId } } : {},
		{ fields: ["id", "permissions"], disableIdentityMap: true },
	);
	const roleIds = roles
		.filter((role) => hasSuperAdmin(role.permissions))
		.map((role) => role.id);
	if (roleIds.length) {
		const remaining = {
			roleId: { $in: roleIds },
			...("userId" in removing && { id: { $ne: removing.userId } }),
		};
		const [total, suspended] = await Promise.all([
			em.count(coreModels.user, remaining),
			em.count<{ authId: string | Pick<User, "id" | "roleId"> }>(
				coreModels.userBan.meta.class,
				{ authId: remaining },
			),
		]);
		if (total > suspended) return;
	}
	throw new HackKitError(
		"INVALID_OPERATION",
		"Keep at least one active super admin. Grant another account a super admin role first.",
	);
}

export function createRolesApi({
	em,
	accessControl,
	defaultCompetitorRoleId,
	id,
	now,
	getRoleOrThrow,
}: HackkitRuntimeContext) {
	return {
		async listRoles(input?: { actorAuthId?: AuthId }): Promise<Role[]> {
			if (input?.actorAuthId)
				await accessControl.requirePermission(
					input.actorAuthId,
					CorePermission.RolesView,
				);
			return serialize(
				await em.find(
					coreModels.role,
					{},
					{ orderBy: { position: "asc" } },
				),
			);
		},

		async getRole(roleId: RoleId): Promise<Role | null> {
			const record = await em.findOne(coreModels.role, {
				id: roleId,
			});
			return record ? serialize(record) : null;
		},

		async createRole(input: unknown): Promise<Role> {
			const parsed = parseInput(createRoleSchema, input);
			return withOperationLock(em, "roles", async () => {
				const principal = await accessControl.requirePermission(
					parsed.actorAuthId,
					CorePermission.RolesCreate,
				);
				const rolePosition = {
					...principal.role,
					position: parsed.position,
				};
				accessControl.assertCanManageRole(principal, rolePosition);
				accessControl.assertCanGrantPermissions(
					principal,
					parsed.permissions,
				);
				const existingName = await em.findOne(coreModels.role, {
					name: parsed.name,
				});
				if (existingName)
					throw new HackKitError(
						"CONFLICT",
						"Role name already exists.",
					);
				const timestamp = now();
				const created = em.create(coreModels.role, {
					id: parsed.id ?? id(),
					name: parsed.name,
					position: parsed.position,
					permissions: parsed.permissions,
					color: parsed.color,
					createdAt: timestamp,
					updatedAt: timestamp,
				});
				await em.flush();
				return serialize(created);
			});
		},

		async updateRole(input: unknown): Promise<Role> {
			const parsed = parseInput(updateRoleSchema, input);
			return withOperationLock(em, "roles", async () => {
				const principal = await accessControl.requirePermission(
					parsed.actorAuthId,
					CorePermission.RolesUpdate,
				);
				const role = await requireRoleEntity(em, parsed.roleId);
				accessControl.assertCanManageRole(principal, role);
				if (parsed.position !== undefined)
					accessControl.assertCanManageRole(principal, {
						...role,
						position: parsed.position,
					});
				if (parsed.permissions)
					accessControl.assertCanGrantPermissions(
						principal,
						parsed.permissions,
					);
				if (
					parsed.permissions &&
					hasSuperAdmin(role.permissions) &&
					!hasSuperAdmin(parsed.permissions)
				)
					await requireRemainingSuperAdmin(em, { roleId: role.id });
				em.assign(
					role,
					{
						name: parsed.name,
						position: parsed.position,
						permissions: parsed.permissions,
						color: parsed.color,
						updatedAt: now(),
					},
					{ ignoreUndefined: true },
				);
				await em.flush();
				return serialize(role);
			});
		},

		async deleteRole(input: unknown): Promise<void> {
			const parsed = parseInput(deleteRoleSchema, input);
			return withOperationLock(em, "roles", async () => {
				const principal = await accessControl.requirePermission(
					parsed.actorAuthId,
					CorePermission.RolesDelete,
				);
				const role = await requireRoleEntity(em, parsed.roleId);
				accessControl.assertCanManageRole(principal, role);
				if (role.id === defaultCompetitorRoleId)
					throw new HackKitError(
						"INVALID_OPERATION",
						"Choose a different default competitor role in the app config before deleting this role.",
					);
				const assigned = await em.findOne(
					coreModels.user,
					{ roleId: parsed.roleId },
					{ fields: ["id"] },
				);
				if (assigned)
					throw new HackKitError(
						"INVALID_OPERATION",
						"Cannot delete a role assigned to users.",
					);
				await em.nativeDelete(coreModels.role, {
					id: parsed.roleId,
				});
			});
		},

		async assignRoleToUser(input: unknown): Promise<User> {
			const parsed = parseInput(assignRoleSchema, input);
			return withOperationLock(em, "roles", async () => {
				const principal = await accessControl.requirePermission(
					parsed.actorAuthId,
					CorePermission.RolesAssign,
				);
				const target = await requireUserEntity(em, parsed.targetAuthId);
				const nextRole = await getRoleOrThrow(parsed.roleId);
				accessControl.assertCanManageRole(principal, nextRole);
				accessControl.assertCanGrantPermissions(
					principal,
					nextRole.permissions,
				);
				if (target.roleId) {
					const currentRole = await getRoleOrThrow(target.roleId);
					accessControl.assertCanManageRole(principal, currentRole);
					if (
						hasSuperAdmin(currentRole.permissions) &&
						!hasSuperAdmin(nextRole.permissions)
					)
						await requireRemainingSuperAdmin(em, {
							userId: target.id,
						});
				}
				target.roleId = parsed.roleId;
				target.updatedAt = now();
				await em.flush();
				return serialize(target);
			});
		},
	};
}
