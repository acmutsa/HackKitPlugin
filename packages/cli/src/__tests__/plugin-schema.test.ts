import { SqliteDriver } from "@mikro-orm/sqlite";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { HackkitConfig } from "@hackkit/config";
import type { HackKitPlugin } from "@hackkit/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	loadConfig: vi.fn(),
	syncPlugins: vi.fn().mockResolvedValue({
		routesWritten: 0,
		stubsRemoved: 0,
	}),
}));

vi.mock("../cli-config", () => ({ loadConfig: mocks.loadConfig }));
vi.mock("../plugin-sync", () => ({ runPluginSync: mocks.syncPlugins }));

import {
	runPluginAdd,
	runPluginRemove,
	runPluginSyncAll,
} from "../plugin-commands";

const teamsPlugin: HackKitPlugin = {
	id: "teams",
	packageName: "@hackkit/plugin-teams",
};
const database = { driver: SqliteDriver, dbName: ":memory:" };
const auth = { secret: "test-secret-that-is-at-least-32-characters" };
const directories: string[] = [];

async function createProject(
	configSource: string,
	dependencies: Record<string, string>,
) {
	const projectRoot = await mkdtemp(join(process.cwd(), ".plugin-command-"));
	directories.push(projectRoot);
	await writeFile(
		join(projectRoot, "package.json"),
		`${JSON.stringify({ dependencies }, null, 2)}\n`,
		"utf8",
	);
	await writeFile(
		join(projectRoot, "hackkit.config.ts"),
		configSource,
		"utf8",
	);
	return projectRoot;
}

beforeEach(() => {
	vi.clearAllMocks();
});

afterEach(async () => {
	await Promise.all(
		directories
			.splice(0)
			.map((directory) =>
				rm(directory, { recursive: true, force: true }),
			),
	);
});

describe("plugin schema orchestration", () => {
	it("adds plugin configuration and syncs routes", async () => {
		const projectRoot = await createProject(
			"export default { plugins: [] };\n",
			{ "@hackkit/plugin-teams": "workspace:*" },
		);
		const refreshedConfig: HackkitConfig = {
			database,
			auth,
			plugins: [teamsPlugin],
		};
		mocks.loadConfig.mockResolvedValue(refreshedConfig);

		await runPluginAdd(
			{ projectRoot, config: { database, auth, plugins: [] } },
			"teams",
		);

		expect(mocks.syncPlugins).toHaveBeenCalledOnce();
		const configSource = await readFile(
			join(projectRoot, "hackkit.config.ts"),
			"utf8",
		);
		expect(configSource).toContain("teamsPlugin()");
		expect(configSource).toContain('from "@hackkit/plugin-teams"');
	});

	it("removes plugin configuration and syncs routes", async () => {
		const projectRoot = await createProject(
			'import { teamsPlugin } from "@hackkit/plugin-teams";\nexport default { plugins: [teamsPlugin()] };\n',
			{ "@hackkit/plugin-teams": "workspace:*" },
		);
		const config: HackkitConfig = {
			database,
			auth,
			plugins: [teamsPlugin],
		};

		mocks.loadConfig.mockResolvedValue({ database, auth, plugins: [] });
		await runPluginRemove({ projectRoot, config }, "teams");

		expect(mocks.syncPlugins).toHaveBeenCalledOnce();
		const configSource = await readFile(
			join(projectRoot, "hackkit.config.ts"),
			"utf8",
		);
		expect(configSource).not.toContain("teamsPlugin");
		expect(configSource).not.toContain("@hackkit/plugin-teams");
	});

	it("does not generate schema during plugin sync", async () => {
		await runPluginSyncAll({
			projectRoot: process.cwd(),
			config: { database, auth, plugins: [teamsPlugin] },
		});

		expect(mocks.syncPlugins).toHaveBeenCalledOnce();
	});
});

describe("plugin config edits", () => {
	it("removes a configured factory by alias and keeps shared imports and dependencies", async () => {
		const projectRoot = await createProject("export default {};\n", {
			"@hackkit/plugin-discord": "workspace:*",
		});
		const source = `import { createDiscordHttpRoleSyncProvider, discordPlugin as chat } from '@hackkit/plugin-discord';
const provider = createDiscordHttpRoleSyncProvider();
export default defineHackkitConfig({
	plugins: [
		teamsPlugin(),
		chat(() => ({ guildId: 'demo', roles: [1, 2], provider })),
	],
});`;
		const configFile = "event.config.ts";
		await writeFile(join(projectRoot, configFile), source);
		mocks.loadConfig.mockResolvedValue({
			database,
			auth,
			plugins: [teamsPlugin],
		});
		await runPluginRemove(
			{
				projectRoot,
				configFile,
				config: {
					database,
					auth,
					plugins: [teamsPlugin, { id: "discord" }],
				},
			},
			"discord",
		);

		const edited = await readFile(join(projectRoot, configFile), "utf8");
		expect(edited).not.toContain("chat");
		expect(edited).toContain(
			"import { createDiscordHttpRoleSyncProvider }",
		);
		expect(edited).toContain("teamsPlugin(),");
		expect(
			await readFile(join(projectRoot, "package.json"), "utf8"),
		).toContain("@hackkit/plugin-discord");
		expect(mocks.loadConfig).toHaveBeenCalledWith(configFile, {
			cwd: projectRoot,
		});
	});

	it("restores config and dependencies if sync finds a conflict", async () => {
		const source =
			"import { teamsPlugin } from '@hackkit/plugin-teams';\nexport default {plugins: [teamsPlugin()]};\n";
		const projectRoot = await createProject(source, {
			"@hackkit/plugin-teams": "workspace:*",
		});
		mocks.loadConfig.mockResolvedValue({ database, auth, plugins: [] });
		mocks.syncPlugins.mockRejectedValueOnce(new Error("conflict"));
		await expect(
			runPluginRemove(
				{
					projectRoot,
					config: { database, auth, plugins: [teamsPlugin] },
				},
				"teams",
			),
		).rejects.toThrow("conflict");
		expect(
			await readFile(join(projectRoot, "hackkit.config.ts"), "utf8"),
		).toEqual(source);
		expect(
			await readFile(join(projectRoot, "package.json"), "utf8"),
		).toContain("@hackkit/plugin-teams");
	});

	it("leaves dynamic config and plugins needing options to the author", async () => {
		const source = "export default { plugins: getPlugins() };\n";
		const projectRoot = await createProject(source, {});
		const context = { projectRoot, config: { database, auth } };
		await expect(runPluginAdd(context, "teams")).rejects.toThrow(
			"manually",
		);
		await expect(runPluginAdd(context, "discord")).rejects.toThrow(
			"requires options",
		);
		expect(
			await readFile(join(projectRoot, "hackkit.config.ts"), "utf8"),
		).toEqual(source);
		expect(mocks.syncPlugins).not.toHaveBeenCalled();
	});
});
