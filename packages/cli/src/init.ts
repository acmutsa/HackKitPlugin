import { cp, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { cancel, confirm, isCancel, select, text } from "@clack/prompts";
import { Command, Option } from "commander";
import { prepareEnv, runPnpm } from "./setup-local";

const templates = ["minimal", "full"] as const;
type Template = (typeof templates)[number];

type InitOptions = {
	template?: Template;
	yes?: boolean;
	install: boolean;
	setupLocal?: boolean;
};

const ignore = `node_modules/
.next/
next-env.d.ts
out/
.data/
.env*
!.env.example
*.tsbuildinfo
`;

async function scaffold(directory: string, template: Template) {
	const target = resolve(directory);
	const source = fileURLToPath(
		new URL(`./templates/${template}/`, import.meta.url),
	);
	const name = basename(target)
		.toLowerCase()
		.replace(/[^a-z0-9-]+/g, "-")
		.replace(/^-+|-+$/g, "");
	if (!name || name.length > 214 || name === "node-modules") {
		throw new Error(
			"Choose a project directory with a valid package name.",
		);
	}
	const manifest = JSON.parse(
		await readFile(resolve(source, "package.json"), "utf8"),
	);
	manifest.name = name;
	// Reserve the final directory exclusively, including when the parent is new.
	await mkdir(dirname(target), { recursive: true });
	try {
		await mkdir(target);
	} catch (error) {
		if (
			error instanceof Error &&
			"code" in error &&
			error.code === "EEXIST"
		) {
			throw new Error(
				`Destination already exists: ${target}. Choose a new directory.`,
				{ cause: error },
			);
		}
		throw error;
	}
	for (const file of await readdir(source)) {
		if (file === "package.json") continue;
		await cp(resolve(source, file), resolve(target, file), {
			recursive: true,
			force: false,
			errorOnExist: true,
		});
	}
	await writeFile(
		resolve(target, "package.json"),
		JSON.stringify(manifest, null, 2) + "\n",
		{ flag: "wx" },
	);
	await writeFile(resolve(target, ".gitignore"), ignore, { flag: "wx" });
	await prepareEnv(target);
	return target;
}

async function init(directory: string | undefined, options: InitOptions) {
	const interactive =
		process.stdin.isTTY && process.stdout.isTTY && !options.yes;
	if (!directory && interactive) {
		const answer = await text({
			message: "Project directory",
			defaultValue: "my-hackathon",
			placeholder: "my-hackathon",
		});
		if (isCancel(answer)) return cancel("Project creation cancelled.");
		directory = answer.trim();
	}
	if (!directory?.trim())
		throw new Error(
			"Provide a directory, for example: hackkit init my-hackathon",
		);
	let template = options.template;
	if (!template && interactive) {
		const answer = await select<Template>({
			message: "Choose a template",
			initialValue: "minimal",
			options: [
				{
					value: "minimal",
					label: "Minimal",
					hint: "Registration, administration and local SQLite",
				},
				{
					value: "full",
					label: "Full",
					hint: "Adds Teams, Discord, email and storage integrations",
				},
			],
		});
		if (isCancel(answer)) return cancel("Project creation cancelled.");
		template = answer;
	}
	if (options.install && interactive && options.setupLocal === undefined) {
		const answer = await confirm({
			message: "Set up a fresh local SQLite database and seed roles?",
			initialValue: true,
		});
		if (isCancel(answer)) return cancel("Project creation cancelled.");
		options.setupLocal = answer;
	}
	const target = await scaffold(directory, template ?? "minimal");
	console.log(`Created the ${template ?? "minimal"} project in ${target}`);
	if (options.install) {
		runPnpm(target, ["install"]);
		if (options.setupLocal) runPnpm(target, ["setup:local"], true);
		else runPnpm(target, ["plugin:sync"]);
	}
	console.log("\nNext steps in the project directory:");
	if (!options.install) console.log("  pnpm install");
	if (!options.setupLocal) {
		console.log(
			"  Run pnpm setup:local for the default SQLite database.\n  For manual setup, configure .env and hackkit.config.ts, then run:",
		);
		console.log(
			"  pnpm plugin:sync\n  pnpm db:generate --name initial\n  Review the migration and snapshot before applying them.\n  pnpm db:migrate\n  pnpm db:seed\n  pnpm db:check",
		);
	}
	console.log("  pnpm dev");
	console.log(
		"  Complete registration, copy your User ID from /settings, then run pnpm setup:owner <user-id>.",
	);
}

export const initCommand = new Command("init")
	.description("Create a standalone HackKit Next.js application")
	.argument("[directory]", "new project directory")
	.addOption(
		new Option(
			"-t, --template <name>",
			"starter template (default: minimal)",
		).choices(templates),
	)
	.option("-y, --yes", "use defaults without prompting")
	.option(
		"--no-install",
		"write files only, skipping pnpm install and plugin sync",
	)
	.addOption(
		new Option(
			"--setup-local",
			"generate, migrate and seed a fresh local SQLite database",
		).conflicts("install"),
	)
	.action(async (directory: string | undefined, options: InitOptions) => {
		try {
			await init(directory, options);
		} catch (error) {
			initCommand.error(
				error instanceof Error ? error.message : String(error),
			);
		}
	});
