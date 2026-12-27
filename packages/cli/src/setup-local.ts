import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmod, lstat, readFile, readdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parse } from "dotenv";
import { loadConfig } from "./cli-config";

const database = ".data/web.db";
const migrations = "db/migrations/sqlite";

function assertLocalSetupAllowed() {
	if (process.env.NODE_ENV === "production")
		throw new Error("Local setup is unavailable in production.");
}

async function inspect(path: string) {
	try {
		return await lstat(path);
	} catch (error) {
		if (
			error instanceof Error &&
			"code" in error &&
			error.code === "ENOENT"
		)
			return undefined;
		throw error;
	}
}

/** Previews ship without credentials. Never replace a developer's existing secret. */
export async function prepareEnv(directory: string) {
	const path = resolve(directory, ".env");
	const example = await readFile(resolve(directory, ".env.example"), "utf8");
	const existing = await inspect(path);
	if (existing) {
		if (!existing.isFile())
			throw new Error("Expected a regular .env file.");
		const contents = await readFile(path, "utf8");
		if (parse(contents).BETTER_AUTH_SECRET?.trim()) return;
		if (contents !== example)
			throw new Error(
				"Set BETTER_AUTH_SECRET in your customized .env before continuing.",
			);
		await chmod(path, 0o600);
	}
	if (!/^BETTER_AUTH_SECRET=$/m.test(example))
		throw new Error(
			"Expected an empty BETTER_AUTH_SECRET in .env.example.",
		);
	const secret = randomBytes(32).toString("hex");
	await writeFile(
		path,
		example.replace(
			/^BETTER_AUTH_SECRET=$/m,
			"BETTER_AUTH_SECRET=" + secret,
		),
		{
			flag: existing ? "w" : "wx",
			mode: 0o600,
		},
	);
}

export function runPnpm(cwd: string, ...args: string[]) {
	const db = args[0].startsWith("db:");
	if (db) console.log("Running pnpm " + args.join(" "));
	const result = spawnSync("pnpm", args, {
		cwd,
		// The starter must never apply migrations to an inherited database.
		env: {
			...process.env,
			NODE_ENV: "development",
			DATABASE_URL: "file:" + database,
			HACKKIT_DATABASE_DIALECT: "sqlite",
			HACKKIT_MIGRATIONS_PATH: migrations,
		},
		stdio: db ? ["ignore", "ignore", "inherit"] : "inherit",
		shell: process.platform === "win32",
	});
	if (result.status !== 0) {
		const detail = result.error?.message ?? `exit code ${result.status}`;
		throw new Error(
			`pnpm ${args.join(" ")} failed (${detail}). Your project remains in ${cwd}. See README.md to resume setup.`,
		);
	}
}

export async function setupLocal() {
	const cwd = process.cwd();
	assertLocalSetupAllowed();
	const { SqliteDriver } = await import("@mikro-orm/sqlite");
	const config = await loadConfig("hackkit.config.ts");
	// The project's .env files can set NODE_ENV when the shell leaves it unset.
	assertLocalSetupAllowed();
	if (
		config.database.driver !== SqliteDriver ||
		config.database.dbName !== resolve(database) ||
		config.database.clientUrl ||
		config.database.migrations?.path !== resolve(migrations)
	)
		throw new Error(
			"Local setup requires the default SQLite database and migration directory. Follow the manual setup in README.md.",
		);

	for (const path of [".data", "db", "db/migrations", migrations]) {
		const entry = await inspect(path);
		if (entry && !entry.isDirectory())
			throw new Error(`Expected a local directory at ${path}.`);
	}
	if (
		(await inspect(database)) ||
		((await inspect(migrations)) && (await readdir(migrations)).length)
	)
		throw new Error(
			"Local setup requires a fresh project. Existing database or migration history found. See README.md to continue.",
		);

	await prepareEnv(cwd);
	runPnpm(cwd, "plugin:sync");
	runPnpm(cwd, "db:generate", "--name", "initial");
	runPnpm(cwd, "db:migrate");
	runPnpm(cwd, "db:seed");
	runPnpm(cwd, "db:check");
	console.log(
		"Local SQLite is ready. Review and commit the migration, snapshot and lockfiles.",
	);
}
