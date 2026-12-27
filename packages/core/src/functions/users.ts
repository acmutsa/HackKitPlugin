import type { z } from "zod";
import { serialize } from "@mikro-orm/core";
import { withOperationLock } from "../mikro/operation";
import { readUser, requireUserEntity } from "../mikro/user";
import type { HackkitRuntimeContext } from "../hackkit-context";
import { HackKitError, parseInput } from "../errors";
import { withDomainLog } from "../domain-log";
import { coreModels } from "../models";
import { CorePermission, hasSuperAdmin } from "../permissions";
import { requireRemainingSuperAdmin } from "./roles";
import type { CompetitorRegistrationPolicy } from "./registration-policy";
import {
	approveUserSchema,
	banUserSchema,
	checkInUserSchema,
	claimHackTagSchema,
	hackTagSchema,
	storedFileReferenceSchema,
	webUrlSchema,
	clearCheckInUserSchema,
	unbanUserSchema,
	updateUserProfileSchema,
} from "../schemas";
import type { AuthId, PublicUserProfile, User, UserBan } from "../types";

export type UsersApiContext = Pick<
	HackkitRuntimeContext,
	| "em"
	| "now"
	| "logger"
	| "getRoleOrThrow"
	| "requirePermission"
	| "assertCanManageRole"
> & {
	registrationPolicy: CompetitorRegistrationPolicy;
	groups: { assignNextGroup(authId: AuthId): Promise<unknown> };
};

// Older records may predate web-only URL validation.
function publicLink(value?: string | null) {
	return value ? (webUrlSchema.safeParse(value).data ?? null) : null;
}

export function createUsersApi(context: UsersApiContext) {
	const {
		em,
		now,
		logger,
		getRoleOrThrow,
		requirePermission,
		assertCanManageRole,
		registrationPolicy,
		groups,
	} = context;

	async function getUserByHackTag(hackTag: string): Promise<User | null> {
		const parsedHackTag = parseInput(
			claimHackTagSchema.shape.hackTag,
			hackTag,
		);
		return readUser(em, { hackTag: parsedHackTag });
	}

	async function saveProfile(
		action: "users.claimHackTag" | "users.updateProfile",
		{ authId, ...patch }: z.output<typeof updateUserProfileSchema>,
	) {
		return withOperationLock(em, `profile:${authId}`, () =>
			withDomainLog(
				logger,
				action,
				{ targetAuthId: authId },
				async () => {
					const user = await requireUserEntity(em, authId);
					if (patch.hackTag && patch.hackTag !== user.hackTag) {
						const existing = await em.findOne(coreModels.user, {
							hackTag: patch.hackTag,
						});
						if (existing && existing.id !== authId) {
							throw new HackKitError(
								"CONFLICT",
								"HackTag is already claimed.",
							);
						}
					}
					em.assign(
						user,
						{
							...patch,
							image: patch.image === "" ? null : patch.image,
							skills: patch.skills?.map((skill) =>
								skill.toLowerCase(),
							),
							updatedAt: now(),
						},
						{ ignoreUndefined: true },
					);
					await em.flush();
					return serialize(user);
				},
			),
		);
	}

	async function setCheckIn(
		action: "users.checkIn" | "users.clearCheckIn",
		{ actorAuthId, targetAuthId }: z.output<typeof checkInUserSchema>,
	) {
		return withOperationLock(em, `check-in:${targetAuthId}`, () =>
			withDomainLog(
				logger,
				action,
				{ actorAuthId, targetAuthId },
				async () => {
					await requirePermission(
						actorAuthId,
						CorePermission.UsersCheckIn,
					);
					const user = await requireUserEntity(em, targetAuthId);
					const checkingIn = action === "users.checkIn";
					if (checkingIn && user.checkedInAt)
						throw new HackKitError(
							"INVALID_OPERATION",
							"User is already checked in.",
						);
					const timestamp = now();
					user.checkedInAt = checkingIn ? timestamp : null;
					user.updatedAt = timestamp;
					await em.flush();
					return serialize(user);
				},
			),
		);
	}

	async function requireManageUser(
		actorAuthId: AuthId,
		targetAuthId: AuthId,
		permission: CorePermission,
	) {
		const principal = await requirePermission(actorAuthId, permission);
		const target = await requireUserEntity(em, targetAuthId);
		const role = target.roleId ? await getRoleOrThrow(target.roleId) : null;
		if (role) assertCanManageRole(principal, role);
		return { target, role };
	}

	return {
		async getUser(authId: AuthId): Promise<User | null> {
			return readUser(em, { id: authId });
		},

		getUserByHackTag,

		async getPublicProfileByHackTag(
			hackTag: string,
		): Promise<PublicUserProfile | null> {
			const tag = hackTagSchema.safeParse(hackTag);
			if (!tag.success) return null;
			const user = await em.findOne(coreModels.user, {
				hackTag: tag.data,
				isProfileSearchable: true,
			});
			if (!user) return null;
			const [hacker, role, ban] = await Promise.all([
				em.findOne(
					coreModels.hacker,
					{ userId: user.id },
					{
						fields: [
							"university",
							"major",
							"levelOfStudy",
							"githubUrl",
							"linkedInUrl",
							"personalWebsiteUrl",
						],
						disableIdentityMap: true,
					},
				),
				user.roleId
					? em.findOne(
							coreModels.role,
							{ id: user.roleId },
							{
								fields: ["name"],
								disableIdentityMap: true,
							},
						)
					: null,
				em.findOne(
					coreModels.userBan,
					{ authId: user.id },
					{ fields: ["authId"], disableIdentityMap: true },
				),
			]);
			if (ban) return null;
			return {
				user: {
					id: user.id,
					name: user.name,
					image:
						storedFileReferenceSchema.safeParse(user.image).data ??
						null,
					hackTag: user.hackTag,
					bio: user.bio,
					pronouns: user.pronouns,
					skills: user.skills,
					discordDisplayHandle: user.discordDisplayHandle,
				},
				hacker: hacker
					? {
							university: hacker.university,
							major: hacker.major,
							levelOfStudy: hacker.levelOfStudy,
							githubUrl: publicLink(hacker.githubUrl),
							linkedInUrl: publicLink(hacker.linkedInUrl),
							personalWebsiteUrl: publicLink(
								hacker.personalWebsiteUrl,
							),
						}
					: null,
				role: role ? { name: role.name } : null,
			};
		},

		async getUserBan(authId: AuthId): Promise<UserBan | null> {
			const record = await em.findOne(coreModels.userBan, { authId });
			return record ? serialize(record) : null;
		},

		async listUsers(input?: { actorAuthId?: AuthId }): Promise<User[]> {
			if (input?.actorAuthId)
				await requirePermission(
					input.actorAuthId,
					CorePermission.UsersView,
				);
			const users = await em.find(
				coreModels.user,
				{},
				{ orderBy: { createdAt: "desc" } },
			);
			return serialize(users);
		},

		async claimHackTag(input: unknown): Promise<User> {
			return saveProfile(
				"users.claimHackTag",
				parseInput(claimHackTagSchema, input),
			);
		},

		async updateProfile(input: unknown): Promise<User> {
			return saveProfile(
				"users.updateProfile",
				parseInput(updateUserProfileSchema, input),
			);
		},

		async approveUser(input: unknown): Promise<User> {
			const { actorAuthId, targetAuthId, approved } = parseInput(
				approveUserSchema,
				input,
			);
			return withOperationLock(em, "registration", () =>
				withDomainLog(
					logger,
					"users.approveUser",
					{ actorAuthId, targetAuthId },
					async () => {
						const { target } = await requireManageUser(
							actorAuthId,
							targetAuthId,
							CorePermission.UsersApprove,
						);
						if (approved && !target.isApproved)
							await registrationPolicy.assertCanApproveUser(
								targetAuthId,
							);
						target.isApproved = approved;
						target.updatedAt = now();
						await em.flush();
						if (approved)
							await groups.assignNextGroup(targetAuthId);
						return serialize(target);
					},
				),
			);
		},

		async banUser(input: unknown): Promise<UserBan> {
			const { actorAuthId, targetAuthId, reason } = parseInput(
				banUserSchema,
				input,
			);
			return withOperationLock(em, "roles", async () => {
				const { role } = await requireManageUser(
					actorAuthId,
					targetAuthId,
					CorePermission.UsersBan,
				);
				const existing = await em.findOne(coreModels.userBan, {
					authId: targetAuthId,
				});
				if (existing) return serialize(existing);
				if (role && hasSuperAdmin(role.permissions))
					await requireRemainingSuperAdmin(em, {
						userId: targetAuthId,
					});
				const created = em.create(coreModels.userBan, {
					authId: targetAuthId,
					reason,
					bannedByAuthId: actorAuthId,
					createdAt: now(),
				});
				await em.flush();
				return serialize(created);
			});
		},

		async unbanUser(input: unknown): Promise<void> {
			const { actorAuthId, targetAuthId } = parseInput(
				unbanUserSchema,
				input,
			);
			return withOperationLock(em, "roles", async () => {
				await requireManageUser(
					actorAuthId,
					targetAuthId,
					CorePermission.UsersBan,
				);
				await em.nativeDelete(coreModels.userBan, {
					authId: targetAuthId,
				});
			});
		},

		async checkIn(input: unknown): Promise<User> {
			return setCheckIn(
				"users.checkIn",
				parseInput(checkInUserSchema, input),
			);
		},

		async clearCheckIn(input: unknown): Promise<User> {
			return setCheckIn(
				"users.clearCheckIn",
				parseInput(clearCheckInUserSchema, input),
			);
		},
	};
}
