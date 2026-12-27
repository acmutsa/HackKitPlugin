#!/usr/bin/env node
import { Command } from "commander";
import { initCommand } from "./init";
import { loadConfig } from "./cli-config";

const program = new Command()
	.name("hackkit")
	.description("Manage HackKit projects")
	.option(
		"-c, --config <path>",
		"path to HackKit config",
		"hackkit.config.ts",
	);

program.addCommand(initCommand);

program
	.command("setup-local")
	.description("Prepare a fresh template for local SQLite development")
	.action(async () => {
		const { setupLocal } = await import("./setup-local");
		await setupLocal();
	});

program
	.command("setup-owner")
	.description("Grant the first owner role to a registered account")
	.argument("<user-id>", "exact User ID from the account’s /settings page")
	.action(async (userId: string) => {
		const config = await loadConfig(
			program.opts<{ config: string }>().config,
		);
		const { setupOwner } = await import("./setup-owner");
		const { createConfigLogger } = await import("./logger");
		createConfigLogger(config).log(
			"info",
			await setupOwner(config, userId),
		);
	});

const db = program
	.command("db")
	.description("Manage HackKit database resources");

db.command("seed")
	.description("Add configured seed roles to the database")
	.option("-c, --config <path>", "path to HackKit config")
	.action(async (commandOptions: { config?: string }) => {
		const globalOptions = program.opts<{ config: string }>();
		const config = await loadConfig(
			commandOptions.config ?? globalOptions.config,
		);
		const { runDbSeed } = await import("./db-seed");
		await runDbSeed(config);
	});

db.command("generate")
	.description("Generate an app-owned MikroORM migration for review")
	.option("-c, --config <path>", "path to HackKit config")
	.option("-n, --name <name>", "migration name")
	.action(async (options: { config?: string; name?: string }) => {
		const config = await loadConfig(
			options.config ?? program.opts<{ config: string }>().config,
		);
		const { runDbMigrationGenerate } = await import("./db-migrations");
		await runDbMigrationGenerate(config, {
			projectRoot: process.cwd(),
			name: options.name,
		});
	});

db.command("migrate")
	.description("Apply reviewed MikroORM migrations")
	.option("-c, --config <path>", "path to HackKit config")
	.action(async (options: { config?: string }) => {
		const config = await loadConfig(
			options.config ?? program.opts<{ config: string }>().config,
		);
		const { runDbMigrate } = await import("./db-migrations");
		await runDbMigrate(config);
	});

const plugins = program
	.command("plugin")
	.description("Manage HackKit plugins in this web app");

async function pluginContext(options: { config?: string }) {
	const configFile =
		options.config ?? program.opts<{ config: string }>().config;
	const config = await loadConfig(configFile);
	return { projectRoot: process.cwd(), configFile, config };
}

plugins
	.command("sync")
	.description("Sync plugin routes and lockfile")
	.option("-c, --config <path>", "path to HackKit config")
	.action(async (options: { config?: string }) => {
		const { runPluginSyncAll } = await import("./plugin-commands");
		await runPluginSyncAll(await pluginContext(options));
	});

for (const action of ["add", "remove"] as const) {
	plugins
		.command(action)
		.description(
			action === "add"
				? "Add a HackKit plugin to this web app"
				: "Remove a HackKit plugin from this web app",
		)
		.argument("<plugin>", "plugin id, e.g. teams")
		.option("-c, --config <path>", "path to HackKit config")
		.action(async (pluginId: string, options: { config?: string }) => {
			const { runPluginAdd, runPluginRemove } =
				await import("./plugin-commands");
			const run = action === "add" ? runPluginAdd : runPluginRemove;
			await run(await pluginContext(options), pluginId);
		});
}

program.parseAsync(process.argv).catch((error) => {
	console.error(error instanceof Error ? error.message : error);
	process.exitCode = 1;
});
