import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { existsSync, readFileSync } from "node:fs";
import type { HackKitPlugin } from "@hackkit/core";
import { discoverPluginRouteFiles } from "./protected-paths";

function findPackage(resolvedPath: string, packageName: string) {
	let dir = dirname(resolvedPath);
	while (dir !== dirname(dir)) {
		const packageJsonPath = join(dir, "package.json");
		if (existsSync(packageJsonPath)) {
			const packageJson = JSON.parse(
				readFileSync(packageJsonPath, "utf8"),
			) as {
				name?: string;
				version?: string;
			};
			if (packageJson.name === packageName)
				return { root: dir, version: packageJson.version ?? "0.0.0" };
		}
		dir = dirname(dir);
	}
	throw new Error(`Could not locate package root for '${packageName}'.`);
}

export function resolvePluginPackage(
	plugin: HackKitPlugin,
	projectRoot: string,
) {
	const packageName = plugin.packageName;
	if (!packageName) {
		throw new Error(
			`HackKit plugin '${plugin.id}' is missing packageName required for CLI sync.`,
		);
	}

	const require = createRequire(join(projectRoot, "package.json"));
	const entryPath = require.resolve(packageName);
	const { root, version } = findPackage(entryPath, packageName);
	const appDir = join(root, "app");
	const routeFiles = existsSync(appDir)
		? discoverPluginRouteFiles(appDir)
		: [];

	return {
		packageName,
		version,
		routes: routeFiles.map(({ relativePath }) => {
			const host = "app/" + relativePath;
			const modulePath = relativePath.replace(/\.(tsx?|jsx?)$/, "");
			return {
				host,
				source: `${packageName}/app/${modulePath}`,
			};
		}),
	};
}

const PLUGIN_PACKAGE_BY_ID = {
	teams: {
		packageName: "@hackkit/plugin-teams",
		importName: "teamsPlugin",
	},
	discord: {
		packageName: "@hackkit/plugin-discord",
		importName: "discordPlugin",
	},
	notificationsEmail: {
		packageName: "@hackkit/plugin-notifications-email",
		importName: "emailNotificationsPlugin",
	},
};

export function pluginManifest(id: string) {
	if (!Object.hasOwn(PLUGIN_PACKAGE_BY_ID, id)) {
		throw new Error(
			`Unknown plugin '${id}'. Known plugins: ${Object.keys(PLUGIN_PACKAGE_BY_ID).join(", ")}`,
		);
	}
	return PLUGIN_PACKAGE_BY_ID[id as keyof typeof PLUGIN_PACKAGE_BY_ID];
}
