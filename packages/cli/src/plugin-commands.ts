import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { HackkitConfig } from "./config";
import { loadConfig } from "./cli-config";
import { createConfigLogger } from "./logger";
import { pluginManifest } from "./plugin-manifest";
import { runPluginSync } from "./plugin-sync";
import { runPnpm } from "./setup-local";

export type PluginCommandContext = {
	projectRoot: string;
	config: HackkitConfig;
	configFile?: string;
};

async function updatePlugin(
	context: PluginCommandContext,
	pluginId: string,
	action: "add" | "remove",
) {
	const { projectRoot, config, configFile = "hackkit.config.ts" } = context;
	const manifest = pluginManifest(pluginId);
	const { packageName, importName } = manifest;
	const enabled =
		config.plugins?.some((plugin) => plugin.id === pluginId) ?? false;
	if (enabled === (action === "add")) {
		return runPluginSyncAll(context);
	}
	if (action === "add" && pluginId !== "teams") {
		throw new Error(
			`${importName} requires options. Install ${packageName}, add ${importName}(options) to plugins in ${configFile}, then run hackkit plugin sync.`,
		);
	}

	const configPath = resolve(projectRoot, configFile);
	const source = readFileSync(configPath, "utf8");
	const { editPluginConfig } = await import("./plugin-config");
	const next = editPluginConfig(source, manifest, action);
	const packagePath = join(projectRoot, "package.json");
	const originalPackage = readFileSync(packagePath, "utf8");
	const pkg: { dependencies?: Record<string, string> } =
		JSON.parse(originalPackage);
	const dependencies = pkg.dependencies ?? {};
	const install = action === "add" && !dependencies[packageName];
	const keepPackage = next.includes(packageName);
	const uninstall =
		action === "remove" && dependencies[packageName] && !keepPackage;
	const logger = createConfigLogger(config);
	if (install) {
		const version = dependencies["@hackkit/core"];
		if (!version)
			throw new Error("Add @hackkit/core before installing plugins.");
		dependencies[packageName] = version;
	} else if (uninstall) {
		delete dependencies[packageName];
	}

	// A standalone app owns its lockfile. Never restore a shared parent workspace lock.
	const lockPath = join(projectRoot, "pnpm-lock.yaml");
	const lock =
		(install || uninstall) && existsSync(lockPath)
			? readFileSync(lockPath)
			: undefined;
	try {
		if (install || uninstall) {
			writeFileSync(packagePath, JSON.stringify(pkg, null, 2) + "\n");
			if (install || lock)
				runPnpm(projectRoot, ["install", "--no-frozen-lockfile"]);
		}
		writeFileSync(configPath, next);
		const updated = await loadConfig(configFile, { cwd: projectRoot });
		if (
			updated.plugins.some((plugin) => plugin.id === pluginId) !==
			(action === "add")
		) {
			throw new Error(
				`Could not ${action} '${pluginId}'. Update ${configFile} manually.`,
			);
		}
		await runPluginSyncAll({ ...context, config: updated });
	} catch (error) {
		writeFileSync(configPath, source);
		if (install || uninstall) writeFileSync(packagePath, originalPackage);
		if (lock) writeFileSync(lockPath, lock);
		else if (install) rmSync(lockPath, { force: true });
		throw error;
	}

	if (uninstall && !lock)
		logger.log(
			"info",
			"Run pnpm install to refresh the dependency lockfile.",
		);
	if (action === "remove" && keepPackage) {
		logger.log(
			"info",
			`Kept ${packageName} because ${configFile} still references it.`,
		);
	}
	logger.log(
		"info",
		"Plugin configuration updated. Generate and review a database migration with hackkit db generate.",
	);
}

export function runPluginAdd(context: PluginCommandContext, pluginId: string) {
	return updatePlugin(context, pluginId, "add");
}

export function runPluginRemove(
	context: PluginCommandContext,
	pluginId: string,
) {
	return updatePlugin(context, pluginId, "remove");
}

export async function runPluginSyncAll(
	context: PluginCommandContext,
): Promise<void> {
	const logger = createConfigLogger(context.config);
	const result = await runPluginSync({
		projectRoot: context.projectRoot,
		plugins: context.config.plugins ?? [],
	});
	logger.log(
		"info",
		`HackKit plugin sync completed (${result.routesWritten} written, ${result.stubsRemoved} removed).`,
	);
}
