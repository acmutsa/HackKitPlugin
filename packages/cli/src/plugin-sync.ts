import {
	lstatSync,
	mkdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import type { HackKitPlugin } from "@hackkit/core";
import {
	createEmptyLockfile,
	HACKKIT_LOCKFILE,
	readLockfile,
	serializeLockfile,
	type HackkitLockfile,
	type HackkitLockPlugin,
	type HackkitLockRoute,
} from "./lockfile";
import { resolvePluginPackage } from "./plugin-manifest";
import {
	DEFAULT_PROTECTED_PATHS,
	isProtectedPath,
	isRouteFile,
} from "./protected-paths";

const GENERATED_HEADER = "// @hackkit-generated — do not edit";

export type PluginSyncOptions = {
	projectRoot: string;
	plugins: readonly HackKitPlugin[];
	protectedPaths?: readonly string[];
};

export type PluginSyncResult = {
	lockfile: HackkitLockfile;
	routesWritten: number;
	stubsRemoved: number;
};

function renderRouteStub(plugin: HackkitLockPlugin, route: HackkitLockRoute) {
	const source = JSON.stringify(route.source);
	const lines = [
		GENERATED_HEADER,
		`// Owner: ${plugin.id}@${plugin.version}`,
		`export * from ${source};`,
	];
	if (!basename(route.host).startsWith("route.")) {
		lines.push(`export { default } from ${source};`);
	}
	return lines.join("\n") + "\n";
}

function collectStubs(
	lockfile: HackkitLockfile,
	protectedPaths: readonly string[],
) {
	const stubs = new Map<string, string>();
	const owners = new Map<string, string>();
	const ids = new Set<string>();
	for (const plugin of lockfile.plugins) {
		if (ids.has(plugin.id))
			throw new Error(`Duplicate plugin '${plugin.id}'.`);
		ids.add(plugin.id);
		for (const route of plugin.routes) {
			const { host } = route;
			if (
				!host.startsWith("app/") ||
				/[\\:\0]/.test(host) ||
				host
					.split("/")
					.some((part) => !part || part === "." || part === "..") ||
				!isRouteFile(basename(host))
			) {
				throw new Error(`Invalid plugin route path '${host}'.`);
			}
			if (isProtectedPath(host, protectedPaths)) {
				throw new Error(
					`Plugin '${plugin.id}' route '${host}' conflicts with a protected host path.`,
				);
			}
			const key = host.replace(/\.[jt]sx?$/, "");
			const owner = owners.get(key);
			if (owner)
				throw new Error(
					`Route '${host}' is claimed by both '${owner}' and '${plugin.id}'.`,
				);
			owners.set(key, plugin.id);
			stubs.set(host, renderRouteStub(plugin, route));
		}
	}
	return stubs;
}

// Inspect each component so a linked directory cannot redirect writes or removals.
function readProjectFile(root: string, relativePath: string) {
	let path = root;
	const parts = relativePath.split("/");
	for (const [index, part] of parts.entries()) {
		path = join(path, part);
		const entry = lstatSync(path, { throwIfNoEntry: false });
		if (!entry) return undefined;
		if (
			index === parts.length - 1 ? !entry.isFile() : !entry.isDirectory()
		) {
			throw new Error(`Expected a regular project path at '${path}'.`);
		}
	}
	return readFileSync(path, "utf8").replaceAll("\r\n", "\n");
}

export async function runPluginSync(
	options: PluginSyncOptions,
): Promise<PluginSyncResult> {
	const { projectRoot, protectedPaths = DEFAULT_PROTECTED_PATHS } = options;
	const previousContent = readProjectFile(projectRoot, HACKKIT_LOCKFILE);
	const previous =
		previousContent === undefined
			? createEmptyLockfile()
			: readLockfile(previousContent);
	const lockfile: HackkitLockfile = {
		version: 1,
		plugins: options.plugins.map((plugin) => {
			const { packageName, version, routes } = resolvePluginPackage(
				plugin,
				projectRoot,
			);
			return { id: plugin.id, package: packageName, version, routes };
		}),
	};

	// Validate every change before touching the app. Only replace an unmodified stub.
	const before = collectStubs(previous, protectedPaths);
	const after = collectStubs(lockfile, protectedPaths);
	const writes = new Map<string, string>();
	const removals = new Set<string>();
	for (const host of new Set([...before.keys(), ...after.keys()])) {
		const current = readProjectFile(projectRoot, host);
		const next = after.get(host);
		if (current === next) continue;
		if (current !== undefined && current !== before.get(host)) {
			if (!next && !current.startsWith(GENERATED_HEADER)) continue;
			throw new Error(
				`Plugin sync would overwrite local changes in '${host}'. Move the file or restore the generated stub first.`,
			);
		}
		if (next) writes.set(host, next);
		else removals.add(host);
	}

	// Next treats page.js and page.tsx as the same route. Allow an extension
	// change only when sync is also removing the old, unmodified stub.
	for (const host of after.keys()) {
		for (const extension of [".js", ".jsx", ".ts", ".tsx"]) {
			const sibling = host.replace(/\.[jt]sx?$/, extension);
			if (sibling === host || removals.has(sibling)) continue;
			if (readProjectFile(projectRoot, sibling) !== undefined)
				throw new Error(
					`Plugin route '${host}' conflicts with '${sibling}'.`,
				);
		}
	}
	for (const [host, content] of writes) {
		const path = join(projectRoot, host);
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, content, "utf8");
	}
	for (const host of removals) rmSync(join(projectRoot, host));
	const content = serializeLockfile(lockfile);
	if (content !== previousContent) {
		writeFileSync(join(projectRoot, HACKKIT_LOCKFILE), content, "utf8");
	}
	return {
		lockfile,
		routesWritten: writes.size,
		stubsRemoved: removals.size,
	};
}
