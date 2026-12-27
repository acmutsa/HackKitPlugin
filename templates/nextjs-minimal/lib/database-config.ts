import { resolve } from "node:path";
import { SqliteDriver } from "@mikro-orm/sqlite";
import { env } from "../env";

// SQLite files and migration history live on the host, outside the Next.js bundle.
// Application commands and Next run from this template's directory.
export const databaseOptions = {
	driver: SqliteDriver,
	dbName:
		env.databaseUrl === ":memory:"
			? ":memory:"
			: resolve(
					/* turbopackIgnore: true */ env.databaseUrl.replace(
						/^file:/,
						"",
					),
				),
	migrations: {
		path: resolve(
			/* turbopackIgnore: true */ env.migrationsPath ??
				"db/migrations/sqlite",
		),
		emit: "ts" as const,
		snapshot: true,
		snapshotName: ".snapshot",
		snapshotOnMigrate: false,
	},
};
