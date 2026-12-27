import { serialize } from "@mikro-orm/core";
import { withOperationLock } from "./mikro/operation";
import type { EntityManager } from "@mikro-orm/core";
import { readUser, requireUserEntity } from "./mikro/user";
import { createAccessControl } from "./access-control";
import { HackKitError, parseInput } from "./errors";
import type { HackkitRuntimeContext } from "./hackkit-context";
import { coreModels } from "./models";
import { CorePermission } from "./permissions";
import {
	createPluginRegistry,
	setupPluginApis,
	type HackKitPlugin,
	type PluginApiMap,
} from "./plugins";
import { registerHackerSchema } from "./schemas";
import type {
	AuthId,
	Hacker,
	Role,
	RoleId,
	User,
	UserData,
	UserId,
} from "./types";
import { createRolesApi, requireRoleEntity } from "./functions/roles";
import { createUsersApi } from "./functions/users";
import { createEventsApi, createEventSchemas } from "./functions/events";
import { createDefinitionMap, createSettingsApi } from "./functions/settings";
import { createAdminApi } from "./functions/admin";
import { createCompetitorRegistrationPolicy } from "./functions/registration-policy";
import {
	createCompleteUserDataSchema,
	resolveUserDataOptions,
	type UserDataOptionsInput,
} from "./user-data-options";
import { resolveEventTypes, type EventTypesInput } from "./event-types";
import { resolveGroups, type GroupsInput } from "./groups";
import { createLogger, type HackKitLoggerOptions } from "./adapters/logger";
import { withDomainLog } from "./domain-log";
import { createNotificationsApi } from "./notifications";
import { createRsvpApi } from "./functions/rsvp";
import { createGroupsApi } from "./functions/groups";

export type CreateHackkitOptions<
	TPlugins extends readonly HackKitPlugin[] = readonly HackKitPlugin[],
> = {
	em: EntityManager;
	registry?: import("./plugins").HackKitRegistry;
	actorAuthId?: string;
	plugins?: TPlugins;
	clock?: () => Date;
	id?: () => string;
	userDataOptions?: UserDataOptionsInput;
	eventTypes?: EventTypesInput;
	groups?: GroupsInput;
	logger?: HackKitLoggerOptions;
	defaultCompetitorRoleId?: string;
};

const defaultId = () => crypto.randomUUID();

function storedLink(value?: string) {
	return value === "" ? null : value;
}

export function createHackkit<
	const TPlugins extends readonly HackKitPlugin[] = [],
>(options: CreateHackkitOptions<TPlugins>) {
	return createHackkitFactory<TPlugins>(options)(
		options.em,
		options.actorAuthId,
	);
}

/** Prepare shared configuration once; bind a fresh EntityManager for each execution. */
export function createHackkitFactory<
	const TPlugins extends readonly HackKitPlugin[] = [],
>(options: Omit<CreateHackkitOptions<TPlugins>, "em" | "actorAuthId">) {
	const plugins = options.plugins ?? ([] as unknown as TPlugins);
	const registry = options.registry ?? createPluginRegistry(plugins);
	const settingDefinitions = createDefinitionMap(registry.settings);
	const now = options.clock ?? (() => new Date());
	const id = options.id ?? defaultId;
	const userDataOptions = resolveUserDataOptions(options.userDataOptions);
	const eventTypes = resolveEventTypes(options.eventTypes);
	const eventSchemas = createEventSchemas(eventTypes);
	const groups = resolveGroups(options.groups);
	const completeUserDataSchema =
		createCompleteUserDataSchema(userDataOptions);
	const logger = createLogger(options.logger);
	const defaultCompetitorRoleId = options.defaultCompetitorRoleId;

	return function createScopedHackkit(
		em: EntityManager,
		actorAuthId?: string,
	) {
		const notificationsApi = createNotificationsApi({ em, now });

		async function getUserOrThrow(authId: AuthId): Promise<User> {
			return serialize(await requireUserEntity(em, authId));
		}

		async function getRoleOrThrow(roleId: RoleId): Promise<Role> {
			return serialize(await requireRoleEntity(em, roleId));
		}

		const accessControl = createAccessControl({
			getUserOrThrow,
			getRoleOrThrow,
		});
		const settingsApi = createSettingsApi(
			{
				em,
				now,
				logger,
				settings: registry.settings,
				requirePermission: accessControl.requirePermission,
			},
			settingDefinitions,
		);
		const pluginApis = setupPluginApis(plugins, {
			em,
			actorAuthId,
			getUser: (authId) => readUser(em, { id: authId }),
			registry,
			getSettingValue: settingsApi.getValue,
			notifications: notificationsApi,
			groups,
		});

		const runtimeContext: HackkitRuntimeContext = {
			em,
			now,
			id,
			logger,
			defaultCompetitorRoleId,
			getSettingValue: settingsApi.getValue,
			eventTypes,
			userDataOptions,
			groups,
			getUserOrThrow,
			getRoleOrThrow,
			requirePermission: accessControl.requirePermission,
			assertCanManageRole: accessControl.assertCanManageRole,
			accessControl,
			notifications: notificationsApi,
		};

		const registrationPolicy = createCompetitorRegistrationPolicy(
			em,
			settingsApi,
		);
		const rsvpApi = createRsvpApi({
			...runtimeContext,
			getSettingValues: settingsApi.getValues,
		});
		const groupsApi = createGroupsApi(runtimeContext);

		async function registerHacker(input: unknown): Promise<Hacker> {
			return withOperationLock(em, "registration", async () => {
				const parsed = parseInput(registerHackerSchema, input);
				return withDomainLog(
					logger,
					"hackers.register",
					{ targetAuthId: parsed.userId },
					async () => {
						const profile = await requireUserEntity(
							em,
							parsed.userId,
						);
						const userData = await em.findOne(coreModels.userData, {
							authId: parsed.userId,
						});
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
							personalWebsiteUrl: storedLink(
								parsed.personalWebsiteUrl,
							),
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
						if (defaultCompetitorRoleId) {
							await getRoleOrThrow(defaultCompetitorRoleId);
							profile.roleId = defaultCompetitorRoleId;
						}
						profile.isApproved = !requireApproval;
						profile.updatedAt = timestamp;
						await em.flush();
						if (
							profile.isApproved &&
							!hacker.group &&
							groups.length
						) {
							return (
								(await groupsApi.assignNextGroup(
									parsed.userId,
								)) ?? serialize(hacker)
							);
						}
						return serialize(hacker);
					},
				);
			});
		}

		const hackkit = {
			models: coreModels,
			permissions: CorePermission,
			registry,
			plugins: pluginApis,
			isPluginEnabled(pluginId: string): boolean {
				const plugin = registry.plugins[pluginId];
				return (
					Object.hasOwn(registry.plugins, pluginId) &&
					plugin.enabled !== false
				);
			},
			accessControl,
			settings: settingsApi,
			notifications: notificationsApi,
			users: createUsersApi({
				...runtimeContext,
				registrationPolicy,
				groups: groupsApi,
			}),
			rsvp: rsvpApi,
			groups: groupsApi,
			events: createEventsApi(runtimeContext, eventSchemas),
			admin: createAdminApi(runtimeContext),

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
							const existing = await em.findOne(
								coreModels.userData,
								{
									authId: parsed.authId,
								},
							);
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

			roles: createRolesApi(runtimeContext),
		};

		return hackkit as typeof hackkit & { plugins: PluginApiMap<TPlugins> };
	};
}

export type HackKit = ReturnType<typeof createHackkit>;
