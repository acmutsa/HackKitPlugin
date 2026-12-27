import type { Options, EntitySchema } from "@mikro-orm/core";
import type { AbstractSqlDriver } from "@mikro-orm/sql";
import { Migrator } from "@mikro-orm/migrations";
import {
	createPluginRegistry,
	type HackKitPlugin,
	type HackKitRegistry,
} from "../plugins";
import { assertAuthEntitySchema, type HackKitAuthOptions } from "./auth";

// Apps supply concrete drivers. Consumers of Core need only the shared SQL contract.
export type HackKitDriver = AbstractSqlDriver;
export type HackKitDatabaseOptions = Omit<
	Partial<Options<HackKitDriver>>,
	"entities" | "entitiesTs"
> & { driver: NonNullable<Options<HackKitDriver>["driver"]> };

export type CreateOrmOptionsInput = {
	database: HackKitDatabaseOptions;
	auth: HackKitAuthOptions;
	plugins?: readonly HackKitPlugin[];
	entities?: readonly EntitySchema[];
};

/** Runtime and application migrations discover exactly the same entity collection. */
export function createOrmOptions(
	options: CreateOrmOptionsInput,
): Partial<Options<HackKitDriver>> {
	return ormOptionsForRegistry(
		options,
		createPluginRegistry(options.plugins, options.entities),
	);
}

export function ormOptionsForRegistry(
	options: CreateOrmOptionsInput,
	registry: HackKitRegistry,
): Partial<Options<HackKitDriver>> {
	assertAuthEntitySchema(
		registry.entities.map((entity) => entity.meta),
		options.auth,
	);
	return {
		...options.database,
		entities: registry.entities,
		extensions: [
			...new Set([...(options.database.extensions ?? []), Migrator]),
		],
	};
}
