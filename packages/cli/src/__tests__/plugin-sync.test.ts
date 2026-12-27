import {
	mkdir,
	mkdtemp,
	readFile,
	rm,
	stat,
	symlink,
	utimes,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runPluginSync } from "../plugin-sync";

const plugin = { id: "example", packageName: "@hackkit/example" };
let projectRoot: string;
const sync = () => runPluginSync({ projectRoot, plugins: [plugin] });
const remove = () => runPluginSync({ projectRoot, plugins: [] });

beforeEach(async () => {
	projectRoot = await mkdtemp(join(tmpdir(), "hackkit-sync-"));
	const root = join(projectRoot, "node_modules", plugin.packageName);
	await mkdir(join(root, "app/example"), { recursive: true });
	await writeFile(
		join(root, "package.json"),
		JSON.stringify({
			name: plugin.packageName,
			version: "1.0.0",
			main: "index.js",
		}),
	);
	await writeFile(join(root, "index.js"), "");
	await writeFile(join(root, "app/example/loading.jsx"), "");
	await writeFile(join(root, "app/example/page.tsx"), "");
});

afterEach(async () => {
	await rm(projectRoot, { recursive: true, force: true });
});

describe("plugin route ownership", () => {
	it("does not rewrite unchanged stubs or lockfiles and removes only generated content", async () => {
		const stub = join(projectRoot, "app/example/loading.jsx");
		const lock = join(projectRoot, "hackkit.lock");
		expect((await sync()).routesWritten).toBe(2);
		expect(await readFile(stub, "utf8")).toContain("export { default }");
		for (const path of [stub, lock]) await utimes(path, 100, 100);
		expect((await sync()).routesWritten).toBe(0);
		for (const path of [stub, lock])
			expect((await stat(path)).mtimeMs).toBe(100000);

		await writeFile(stub, "export default function Custom() {}");
		expect((await remove()).stubsRemoved).toBe(1);
		expect(await readFile(stub, "utf8")).toContain("Custom");
	});

	it("checks host conflicts before writing and preserves edits to generated stubs", async () => {
		const page = join(projectRoot, "app/example/page.tsx");
		await mkdir(join(projectRoot, "app/example"), { recursive: true });
		await writeFile(page, "my page");
		await expect(sync()).rejects.toThrow("local changes");
		await expect(
			stat(join(projectRoot, "app/example/loading.jsx")),
		).rejects.toMatchObject({ code: "ENOENT" });
		await rm(page);
		await sync();
		await writeFile(
			page,
			(await readFile(page, "utf8")) + "// customized\n",
		);
		await expect(remove()).rejects.toThrow("local changes");
		expect(await readFile(page, "utf8")).toContain("customized");
	});

	it("rejects unsafe stale paths and linked directories before changing files", async () => {
		const { lockfile } = await sync();
		const lockPath = join(projectRoot, "hackkit.lock");
		lockfile.plugins[0].routes[0].host = "app/../outside/page.tsx";
		await writeFile(lockPath, JSON.stringify(lockfile));
		await expect(remove()).rejects.toThrow("Invalid plugin route path");
		await rm(lockPath);
		await rm(join(projectRoot, "app/example"), { recursive: true });
		await symlink(
			projectRoot,
			join(projectRoot, "app/example"),
			"junction",
		);
		await expect(sync()).rejects.toThrow("regular project path");
	});
});
