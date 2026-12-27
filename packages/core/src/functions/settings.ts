import { withOperationLock } from "../mikro/operation";
import type { HackKitLogger } from "../adapters/logger";
import type { EntityManager } from "@mikro-orm/core";
import { HackKitError } from "../errors";
import { coreModels } from "../models";
import { CorePermission } from "../permissions";
import type {
	CoreSettingValueMap,
	HackathonSettingDefinition,
	ResolvedHackathonSetting,
	SettingKey,
	SettingValue,
} from "../settings";
import { countApprovedHackers } from "./registration-policy";
import { CoreSetting, validateSettingValue } from "../settings";
import type { AuthId, PermissionKey } from "../types";

type SettingsApiContext = {
	em: EntityManager;
	now: () => Date;
	logger: HackKitLogger;
	settings: readonly HackathonSettingDefinition[];
	requirePermission: (
		actorAuthId: AuthId,
		permission: PermissionKey,
	) => Promise<unknown>;
};

type SettingRow = import("../types").HackathonSetting;

export type SetHackathonSettingInput = {
	actorAuthId: AuthId;
	key: SettingKey;
	value: unknown;
};

export type SetManyHackathonSettingsInput = {
	actorAuthId: AuthId;
	values: readonly { key: SettingKey; value: unknown }[];
};

export type ResetHackathonSettingInput = {
	actorAuthId: AuthId;
	key: SettingKey;
};

export type ResetManyHackathonSettingsInput = {
	actorAuthId: AuthId;
	keys: readonly SettingKey[];
};

export function createDefinitionMap(
	definitions: readonly HackathonSettingDefinition[],
) {
	return new Map(
		definitions.map((definition) => [definition.key, definition]),
	);
}

function getDefinition(
	definitions: ReadonlyMap<SettingKey, HackathonSettingDefinition>,
	key: SettingKey,
): HackathonSettingDefinition {
	const definition = definitions.get(key);
	if (!definition) {
		throw new HackKitError(
			"NOT_FOUND",
			`Hackathon setting '${key}' is not registered.`,
		);
	}
	return definition;
}

function resolveSetting(
	definition: HackathonSettingDefinition,
	row: SettingRow | null,
): ResolvedHackathonSetting {
	if (!row) {
		return {
			...definition,
			value: definition.defaultValue,
			isDefault: true,
		} as ResolvedHackathonSetting;
	}
	return {
		...definition,
		value: validateSettingValue(definition, row.value),
		isDefault: false,
		createdAt: row.createdAt,
		createdByAuthId: row.createdByAuthId,
		updatedAt: row.updatedAt,
		updatedByAuthId: row.updatedByAuthId,
	} as ResolvedHackathonSetting;
}

export function createSettingsApi(
	context: SettingsApiContext,
	definitions = createDefinitionMap(context.settings),
) {
	async function requireManage(actorAuthId: AuthId) {
		await context.requirePermission(
			actorAuthId,
			CorePermission.SettingsManage,
		);
	}

	async function getRow(key: SettingKey): Promise<SettingRow | null> {
		return context.em.findOne(coreModels.setting, { key });
	}

	function getValue<TKey extends keyof CoreSettingValueMap>(
		key: TKey,
	): Promise<CoreSettingValueMap[TKey]>;
	function getValue(key: SettingKey): Promise<SettingValue>;
	async function getValue(key: SettingKey): Promise<SettingValue> {
		const definition = getDefinition(definitions, key);
		return resolveSetting(definition, await getRow(key)).value;
	}

	async function readRows(keys: readonly SettingKey[]) {
		const rows = await context.em.find(coreModels.setting, {
			key: { $in: [...new Set(keys)] },
		});
		return new Map(rows.map((row) => [row.key, row]));
	}

	/** Read related settings together, preserving the caller's order and defaults. */
	async function getValues<const TKeys extends readonly SettingKey[]>(
		keys: TKeys,
	) {
		const requested = keys.map((key) => getDefinition(definitions, key));
		const rows = await readRows(keys);
		return requested.map(
			(definition) =>
				resolveSetting(definition, rows.get(definition.key) ?? null)
					.value,
		) as {
			[K in keyof TKeys]: TKeys[K] extends keyof CoreSettingValueMap
				? CoreSettingValueMap[TKeys[K]]
				: SettingValue;
		};
	}

	async function setMany(
		input: SetManyHackathonSettingsInput,
	): Promise<ResolvedHackathonSetting[]> {
		return withOperationLock(context.em, "settings", async () => {
			await requireManage(input.actorAuthId);
			const parsed = input.values.map(({ key, value }) => {
				const definition = getDefinition(definitions, key);
				return {
					definition,
					value: validateSettingValue(definition, value),
				};
			});
			const rows = await readRows(
				parsed.map(({ definition }) => definition.key),
			);
			const timestamp = context.now();
			for (const {
				definition: { key },
				value,
			} of parsed) {
				const existing = rows.get(key);
				const update = {
					value,
					updatedAt: timestamp,
					updatedByAuthId: input.actorAuthId,
				};
				if (existing) context.em.assign(existing, update);
				else
					rows.set(
						key,
						context.em.create(coreModels.setting, {
							key,
							createdAt: timestamp,
							createdByAuthId: input.actorAuthId,
							...update,
						}),
					);
			}
			await context.em.flush();
			for (const key of rows.keys()) {
				context.logger.log("info", "hackathon setting changed", {
					action: "settings.set",
					actorAuthId: input.actorAuthId,
					settingKey: key,
					outcome: "success",
				});
			}
			return parsed.map(({ definition }) =>
				resolveSetting(definition, rows.get(definition.key) ?? null),
			);
		});
	}

	async function resetMany(
		input: ResetManyHackathonSettingsInput,
	): Promise<ResolvedHackathonSetting[]> {
		return withOperationLock(context.em, "settings", async () => {
			await requireManage(input.actorAuthId);
			const requested = input.keys.map((key) =>
				getDefinition(definitions, key),
			);
			const keys = [...new Set(input.keys)];
			if (keys.length)
				await context.em.nativeDelete(coreModels.setting, {
					key: { $in: keys },
				});
			for (const key of keys) {
				context.logger.log("info", "hackathon setting reset", {
					action: "settings.reset",
					actorAuthId: input.actorAuthId,
					settingKey: key,
					outcome: "success",
				});
			}
			return requested.map((definition) =>
				resolveSetting(definition, null),
			);
		});
	}

	return {
		getValue,
		getValues,
		setMany,
		resetMany,
		async get(input: {
			actorAuthId: AuthId;
			key: SettingKey;
		}): Promise<ResolvedHackathonSetting> {
			await requireManage(input.actorAuthId);
			const definition = getDefinition(definitions, input.key);
			return resolveSetting(definition, await getRow(input.key));
		},

		/** Return counts for the thresholds the settings form can change. */
		async getLimitUsage({ actorAuthId }: { actorAuthId: AuthId }) {
			await requireManage(actorAuthId);
			const [registered, approved, confirmed] = await Promise.all([
				context.em.count(coreModels.hacker),
				countApprovedHackers(context.em),
				context.em.count(coreModels.rsvp, { status: "confirmed" }),
			]);
			return {
				[CoreSetting.MaximumRegistrations]: registered,
				[CoreSetting.HackathonCapacity]: approved,
				[CoreSetting.RsvpLimit]: confirmed,
			};
		},

		async list(input: {
			actorAuthId: AuthId;
		}): Promise<ResolvedHackathonSetting[]> {
			await requireManage(input.actorAuthId);
			const rows = new Map(
				(await context.em.find(coreModels.setting, {})).map((row) => [
					row.key,
					row,
				]),
			);
			return context.settings.map((definition) =>
				resolveSetting(definition, rows.get(definition.key) ?? null),
			);
		},

		async set(
			input: SetHackathonSettingInput,
		): Promise<ResolvedHackathonSetting> {
			const [setting] = await setMany({
				actorAuthId: input.actorAuthId,
				values: [{ key: input.key, value: input.value }],
			});
			return setting;
		},

		async reset(
			input: ResetHackathonSettingInput,
		): Promise<ResolvedHackathonSetting> {
			const [setting] = await resetMany({
				actorAuthId: input.actorAuthId,
				keys: [input.key],
			});
			return setting;
		},
	};
}
