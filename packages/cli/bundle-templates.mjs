import {
	copyFile,
	mkdir,
	readFile,
	readdir,
	writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";

const root = join(import.meta.dirname, "../..");
const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));
const { version } = await readJson(join(import.meta.dirname, "package.json"));
const { packageManager } = await readJson(join(root, "package.json"));

// Select application sources explicitly. A developer checkout may also contain
// credentials, SQLite files, migrations, uploads and previous Next builds.
const files = [
	".env.example",
	"README.md",
	"env.ts",
	"hackkit.config.ts",
	"hackkit.lock",
	"middleware.ts",
	"next-env.d.ts",
	"next.config.mjs",
	"postcss.config.cjs",
	"tailwind.config.ts",
	"tsconfig.json",
	"tsconfig.check.json",
	"scripts/database.ts",
	"scripts/db.mjs",
];

function includeSource(directory, file) {
	if (/\.(test|spec)\./.test(file)) return false;
	if (/\.(tsx?|css)$/.test(file)) return true;
	if (directory === "app") return file === "icon.svg";
	return (
		directory === "app/_assets" &&
		/\.(webp|woff2|svg)$|-LICENSE\.txt$/.test(file)
	);
}

async function copySources(source, target, directory) {
	for (const entry of await readdir(source, { withFileTypes: true })) {
		if (
			entry.name.startsWith(".") ||
			["__tests__", "node_modules"].includes(entry.name)
		)
			continue;
		const from = join(source, entry.name);
		const to = join(target, entry.name);
		if (entry.isDirectory()) {
			await copySources(from, to, `${directory}/${entry.name}`);
		} else if (entry.isFile() && includeSource(directory, entry.name)) {
			await mkdir(target, { recursive: true });
			await copyFile(from, to);
		}
	}
}

for (const template of ["minimal", "full"]) {
	const source = join(root, "templates", "nextjs-" + template);
	const target = join(import.meta.dirname, "dist/templates", template);
	for (const path of files) {
		await mkdir(dirname(join(target, path)), { recursive: true });
		await copyFile(join(source, path), join(target, path));
	}
	for (const directory of ["app", "lib"]) {
		await copySources(
			join(source, directory),
			join(target, directory),
			directory,
		);
	}

	const manifest = await readJson(join(source, "package.json"));
	manifest.packageManager = packageManager;
	for (const deps of [manifest.dependencies, manifest.devDependencies]) {
		for (const [name, spec] of Object.entries(deps)) {
			if (spec === "workspace:*" && name.startsWith("@hackkit/"))
				deps[name] = version;
		}
	}
	await writeFile(
		join(target, "package.json"),
		JSON.stringify(manifest, null, 2) + "\n",
	);
}
