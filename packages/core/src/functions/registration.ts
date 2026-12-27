import { serialize } from "@mikro-orm/core";
import type { z } from "zod";
import { withDomainLog } from "../domain-log";
import { HackKitError, parseInput } from "../errors";
import type { HackkitRuntimeContext } from "../hackkit-context";
import { withOperationLock } from "../mikro/operation";
import { requireUserEntity } from "../mikro/user";
import { coreModels } from "../models";
import { registerHackerSchema } from "../schemas";
import type { AuthId, Hacker, UserData, UserId } from "../types";
import type { createCompleteUserDataSchema } from "../user-data-options";
import type { GroupsApi } from "./groups";
import type { CompetitorRegistrationPolicy } from "./registration-policy";

type RegistrationContext = Pick<
	HackkitRuntimeContext,
	| "em"
	| "now"
	| "logger"
	| "defaultCompetitorRoleId"
	| "getRoleOrThrow"
	| "getUserOrThrow"
	| "userDataOptions"
	| "groups"
> & {
	registrationPolicy: CompetitorRegistrationPolicy;
	groupsApi: Pick<GroupsApi, "assignNextGroup">;
	completeUserDataSchema: ReturnType<typeof createCompleteUserDataSchema>;
};

function storedLink(value?: string) {
	return value === "" ? null : value;
}

export function createRegistrationApi({
	em,
	now,
	logger,
	defaultCompetitorRoleId,
	getRoleOrThrow,
	getUserOrThrow,
	userDataOptions,
	groups,
	registrationPolicy,
	groupsApi,
	completeUserDataSchema,
}: RegistrationContext) {
	async function saveRegistration(
		parsed: z.output<typeof registerHackerSchema>,
	): Promise<Hacker> {
		const profile = await requireUserEntity(em, parsed.userId);
		const userData = await em.findOne(
			coreModels.userData,
			{
				authId: parsed.userId,
			},
			{ fields: ["authId"] },
		);
		if (!userData)
			throw new HackKitError(
				"INVALID_OPERATION",
				"User Data must be completed before registering as a Hacker.",
			);
		const existing = await em.findOne(coreModels.hacker, {
			userId: parsed.userId,
		});
		const timestamp = now();
		const value: Hacker = {
			...parsed,
			githubUrl: storedLink(parsed.githubUrl),
			linkedInUrl: storedLink(parsed.linkedInUrl),
			personalWebsiteUrl: storedLink(parsed.personalWebsiteUrl),
			registeredAt: existing?.registeredAt ?? timestamp,
			updatedAt: timestamp,
		};

		if (existing) {
			em.assign(existing, value, {
				ignoreUndefined: true,
			});
			await em.flush();
			return serialize(existing);
		}
		const { requireApproval } =
			await registrationPolicy.assertCanRegisterNewHacker();
		const hacker = em.create(coreModels.hacker, value);
		if (!profile.roleId && defaultCompetitorRoleId) {
			await getRoleOrThrow(defaultCompetitorRoleId);
			profile.roleId = defaultCompetitorRoleId;
		}
		profile.isApproved = !requireApproval;
		profile.updatedAt = timestamp;
		await em.flush();
		if (profile.isApproved && !hacker.group && groups.length) {
			return (
				(await groupsApi.assignNextGroup(parsed.userId)) ??
				serialize(hacker)
			);
		}
		return serialize(hacker);
	}

	async function registerHacker(input: unknown): Promise<Hacker> {
		const parsed = parseInput(registerHackerSchema, input);
		return withDomainLog(
			logger,
			"hackers.register",
			{ targetAuthId: parsed.userId },
			() =>
				withOperationLock(em, "registration", () =>
					saveRegistration(parsed),
				),
		);
	}

	return {
		userData: {
			options: userDataOptions,

			async getUserData(authId: AuthId): Promise<UserData | null> {
				const record = await em.findOne(coreModels.userData, {
					authId,
				});
				return record ? serialize(record) : null;
			},

			async completeUserData(input: unknown): Promise<UserData> {
				const parsed = parseInput(completeUserDataSchema, input);
				return withOperationLock(
					em,
					`user-data:${parsed.authId}`,
					async () => {
						await getUserOrThrow(parsed.authId);
						const existing = await em.findOne(coreModels.userData, {
							authId: parsed.authId,
						});
						const timestamp = now();
						const value: UserData = {
							...parsed,
							completedAt: existing?.completedAt ?? timestamp,
							updatedAt: timestamp,
						};
						const record = existing
							? em.assign(existing, value, {
									ignoreUndefined: true,
								})
							: em.create(coreModels.userData, value);
						await em.flush();
						return serialize(record);
					},
				);
			},
		},

		hackers: {
			registerHacker,

			async getHacker(userId: UserId): Promise<Hacker | null> {
				const record = await em.findOne(coreModels.hacker, {
					userId,
				});
				return record ? serialize(record) : null;
			},
		},
	};
}
