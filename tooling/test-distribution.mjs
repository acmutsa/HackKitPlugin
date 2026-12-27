import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import {
	mkdir,
	mkdtemp,
	readFile,
	readdir,
	realpath,
	stat,
	rm,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import {
	templates,
	testEnvironment,
	repositoryRoot,
} from "../e2e/support/templates.mjs";

const exec = promisify(execFile);
const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));
const root = await mkdtemp(join(tmpdir(), "hackkit-distribution-"));
const {
	fixed: [packages],
} = await readJson(join(repositoryRoot, ".changeset/config.json"));
const { version } = await readJson(
	join(repositoryRoot, "packages/cli/package.json"),
);
const runner = join(root, "runner");
const config = join(root, "npmrc");
const env = {
	PATH: process.env.PATH,
	HOME: process.env.HOME,
	TMPDIR: tmpdir(),
	NPM_CONFIG_USERCONFIG: config,
	NEXT_TELEMETRY_DISABLED: "1",
};

async function run(cwd, command, args, environment = env) {
	if (command !== "tar") console.log(">", command, ...args);
	try {
		return (
			await exec(command, args, {
				cwd,
				env: environment,
				maxBuffer: 8 * 1024 * 1024,
				timeout: 300000,
			})
		).stdout;
	} catch (error) {
		console.error(error.stdout?.slice(-3000));
		throw error;
	}
}

// Only the HackKit scope uses this loopback registry. Exercise the actual
// tarballs, including transitive dependencies, without publishing to npm.
const registry = new Map();
const tarballs = new Map();
const server = createServer((request, response) => {
	const path = request.url.slice(1).replace(/%2f/gi, "/");
	const body = registry.get(path);
	if (!body) return response.writeHead(404).end();
	response.setHeader(
		"Content-Type",
		Buffer.isBuffer(body) ? "application/octet-stream" : "application/json",
	);
	response.end(body);
});

async function pack(name, url) {
	const directory = join(repositoryRoot, "packages", name.split("/")[1]);
	await run(
		directory,
		"pnpm",
		["pack", "--pack-destination", root],
		process.env,
	);
	const file = name.slice(1).replace("/", "-") + "-" + version + ".tgz";
	const path = join(root, file);
	const contents = await run(root, "tar", ["-tzf", path]);
	assert.doesNotMatch(
		contents,
		/\/(?:\.env(?!\.example$)|\.data\/|\.next\/|node_modules\/|__tests__\/|db\/migrations\/|\.dev\.vars|\.npmrc)/m,
	);
	const manifest = JSON.parse(
		await run(root, "tar", ["-xOf", path, "package/package.json"]),
	);
	assert.equal(manifest.name, name);
	assert.equal(manifest.version, version);
	assert.ok(!manifest.private);
	assert.doesNotMatch(JSON.stringify(manifest.dependencies), /workspace:/);
	const bytes = await readFile(path);
	registry.set(file, bytes);
	tarballs.set(name, file);
	manifest.dist = {
		tarball: url + file,
		integrity:
			"sha512-" + createHash("sha512").update(bytes).digest("base64"),
	};
	registry.set(
		name,
		JSON.stringify({
			name,
			"dist-tags": { latest: version },
			versions: { [version]: manifest },
			time: { [version]: "2020-01-01T00:00:00Z" },
		}),
	);
}

// Local previews carry their own HackKit tarballs until a registry release exists.
async function archive(template) {
	const name = "hackkit-" + template.id;
	const app = join(root, name);
	await run(root, join(runner, "node_modules/.bin/hackkit"), [
		"init",
		name,
		"--template",
		template.id,
		"--no-install",
	]);
	await rm(join(app, ".env"));
	const vendor = join(app, "vendor");
	await mkdir(vendor);
	const overrides = ["overrides:"];
	const manifest = await readJson(join(app, "package.json"));
	for (const pkg of packages) {
		if (!manifest.dependencies[pkg]) continue;
		const file = tarballs.get(pkg);
		await writeFile(join(vendor, file), registry.get(file));
		overrides.push('  "' + pkg + '": "file:vendor/' + file + '"');
	}
	await writeFile(
		join(app, "pnpm-workspace.yaml"),
		overrides.join("\n") + "\n",
	);
	const output = join(repositoryRoot, "dist");
	await mkdir(output, { recursive: true });
	const target = join(output, name + ".tar.gz");
	// macOS tar otherwise ships a ._ metadata file alongside each project file.
	await run(root, "tar", ["-czf", target, name], {
		...env,
		COPYFILE_DISABLE: "1",
	});
	const files = await run(root, "tar", ["-tzf", target]);
	assert.doesNotMatch(files, /\/(?:\._|\.env$|\.data\/|db\/migrations\/)/m);
	console.log("Wrote " + target);
}

async function verify(template) {
	const app = join(root, template.id);
	const cli = join(runner, "node_modules/.bin/hackkit");
	const args =
		template.id === "minimal"
			? ["--yes", "--setup-local"]
			: ["--template", "full", "--no-install"];
	await run(root, cli, ["init", template.id, ...args], {
		...env,
		DATABASE_URL: "file:unexpected.db",
		HACKKIT_MIGRATIONS_PATH: "unexpected-migrations",
	});
	const manifest = await readJson(join(app, "package.json"));
	assert.equal(manifest.name, template.id);
	// The Next build covers imported assets, but not icons or font licenses.
	const assets = ["icon.svg"];
	if (template.id === "minimal") {
		assets.push(
			"_assets/barlow-LICENSE.txt",
			"_assets/dm-sans-LICENSE.txt",
		);
	}
	for (const file of assets) {
		assert.deepEqual(
			await readFile(join(app, "app", file)),
			await readFile(join(template.directory, "app", file)),
		);
	}
	assert.doesNotMatch(JSON.stringify(manifest), /workspace:/);
	for (const [name, spec] of Object.entries(manifest.dependencies)) {
		if (name.startsWith("@hackkit/")) assert.equal(spec, version);
	}
	const example = await readFile(join(app, ".env.example"), "utf8");
	await readFile(join(app, ".gitignore"));
	const secret = await readFile(join(app, ".env"), "utf8");
	assert.match(secret, /^BETTER_AUTH_SECRET=[a-f0-9]{64}$/m);
	assert.equal(
		secret.replace(/^BETTER_AUTH_SECRET=.*$/m, "BETTER_AUTH_SECRET="),
		example,
	);
	assert.equal((await stat(join(app, ".env"))).mode & 0o777, 0o600);
	await assert.rejects(
		exec(cli, ["init", template.id, "--no-install"], { cwd: root, env }),
		/already exists/,
	);
	assert.equal(await readFile(join(app, ".env"), "utf8"), secret);
	const productionEnv = {
		...testEnvironment(template, join(app, ".data")),
		HACKKIT_MIGRATIONS_PATH: "db/migrations/sqlite",
	};
	if (template.id === "full") {
		await run(app, "pnpm", ["install"]);
		await writeFile(join(app, ".env"), `${secret}\nNODE_ENV=production\n`);
		await assert.rejects(
			exec(cli, ["setup-local"], {
				cwd: app,
				env: { ...productionEnv, NODE_ENV: undefined },
			}),
			/Local setup is unavailable in production/,
		);

		// Reproduce an extracted archive where the user has copied .env.example.
		await writeFile(join(app, ".env"), example);
		await assert.rejects(
			exec("pnpm", ["setup:local"], {
				cwd: app,
				env: { ...env, DATABASE_URL: "file:unexpected.db" },
			}),
			/default SQLite/,
		);
		await run(app, "pnpm", ["setup:local"]);
		const localEnv = await readFile(join(app, ".env"), "utf8");
		assert.match(localEnv, /^BETTER_AUTH_SECRET=[a-f0-9]{64}$/m);
		assert.notEqual(localEnv, secret);
	}
	const prepared = await readFile(join(app, ".env"), "utf8");
	await assert.rejects(
		exec("pnpm", ["setup:local"], { cwd: app, env }),
		/fresh project/,
	);
	assert.equal(await readFile(join(app, ".env"), "utf8"), prepared);
	assert.ok(
		!(await readdir(app)).some((file) => file.startsWith("unexpected")),
	);
	const lock = await readJson(join(app, "hackkit.lock"));
	await run(app, "pnpm", ["peers", "check"]);
	assert.equal(lock.plugins.length, template.id === "full" ? 3 : 0);
	for (const plugin of lock.plugins) assert.equal(plugin.version, version);
	const core = await realpath(join(app, "node_modules/@hackkit/core"));
	assert.ok(core.startsWith(await realpath(app)));
	await run(app, "pnpm", ["db:check"]);
	await run(app, "pnpm", ["typecheck"]);
	await run(app, "pnpm", ["build"], {
		...productionEnv,
		NPM_CONFIG_USERCONFIG: config,
	});
	const css = join(app, ".next/static");
	const styles = await Promise.all(
		(await readdir(css, { recursive: true }))
			.filter((file) => file.endsWith(".css"))
			.map((file) => readFile(join(css, file), "utf8")),
	);
	assert.ok(
		styles.some((sheet) => sheet.includes(".ring-offset-background")),
		"Tailwind missed the packaged UI",
	);
	// Exercise the installed editor against real starter imports and nested options.
	if (template.id === "minimal") {
		// A handwritten .js route conflicts with the plugin's .tsx page. Neither
		// the config nor the dependency lock should change after a failed add.
		const conflict = join(app, "app/teams/page.js");
		await mkdir(join(app, "app/teams"), { recursive: true });
		await writeFile(conflict, "export default function LocalTeam() {}");
		const inputs = [
			"pnpm-lock.yaml",
			"package.json",
			"hackkit.config.ts",
			"hackkit.lock",
		];
		const snapshot = () =>
			Promise.all(
				inputs.map((file) => readFile(join(app, file), "utf8")),
			);
		const before = await snapshot();
		await assert.rejects(
			exec(cli, ["plugin", "add", "teams"], { cwd: app, env }),
			/conflicts with 'app\/teams\/page.js'/,
		);
		assert.deepEqual(await snapshot(), before);
		await rm(conflict);
		await run(app, cli, ["plugin", "add", "teams"]);
		assert.deepEqual(
			(await readJson(join(app, "hackkit.lock"))).plugins.map(
				(plugin) => plugin.id,
			),
			["teams"],
		);
		await run(app, "pnpm", ["typecheck"]);
		await run(app, cli, ["plugin", "remove", "teams"]);
		await run(app, "pnpm", ["install", "--frozen-lockfile"]);
		assert.equal(
			(await readJson(join(app, "hackkit.lock"))).plugins.length,
			0,
		);
	} else {
		await run(app, cli, ["plugin", "remove", "discord"]);
		assert.deepEqual(
			(await readJson(join(app, "hackkit.lock"))).plugins.map(
				(plugin) => plugin.id,
			),
			["teams", "notificationsEmail"],
		);
		await run(app, "pnpm", ["typecheck"]);
	}
	console.log(template.id + " passed");
}
try {
	await new Promise((resolve, reject) =>
		server.on("error", reject).listen(0, "127.0.0.1", resolve),
	);
	const url = "http://127.0.0.1:" + server.address().port + "/";
	await writeFile(config, "@hackkit:registry=" + url + "\n");
	// Pack in small batches to bound the number of pnpm subprocesses.
	for (let index = 0; index < packages.length; index += 3) {
		await Promise.all(
			packages.slice(index, index + 3).map((name) => pack(name, url)),
		);
	}
	await mkdir(runner);
	await writeFile(
		join(runner, "package.json"),
		JSON.stringify({
			private: true,
			dependencies: { "@hackkit/cli": version },
		}),
	);
	await run(runner, "pnpm", ["install"]);
	await verify(templates.minimal);
	await verify(templates.full);
	if (process.argv.includes("--archive")) {
		await archive(templates.minimal);
		await archive(templates.full);
	}
} finally {
	server.close();
	await rm(root, { recursive: true, force: true });
}
