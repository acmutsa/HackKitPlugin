import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const require = createRequire(resolve("e2e/package.json"));
const { build } = require("esbuild");
for (const template of [
	"templates/nextjs-full",
	"templates/nextjs-minimal",
	"apps/demo",
]) {
	const result = await build({
		entryPoints: [`${template}/app/providers.tsx`],
		bundle: true,
		platform: "browser",
		format: "esm",
		minify: true,
		write: false,
		metafile: true,
		logLevel: "silent",
	});
	const files = Object.keys(result.metafile.inputs);
	const emitted = Object.entries(
		Object.values(result.metafile.outputs)[0].inputs,
	)
		.filter(([, input]) => input.bytesInOutput > 0)
		.map(([file]) => file);
	assert.deepEqual(
		emitted.filter((file) =>
			/\/(?:react-qr-scanner|qrcode\.react|react-hook-form)\//.test(file),
		),
		[],
		"Feature-specific UI dependencies entered the shared provider bundle.",
	);
	const forbidden = files.filter((file) => {
		if (/@mikro-orm|better-auth/.test(file)) return true;
		// Generic filenames such as api.js also occur in browser libraries.
		if (file.includes("node_modules/") && !file.includes("/@hackkit/"))
			return false;
		return (
			/\/core\/(?:src|dist)\/(?:mikro|models|hackkit|plugins)/.test(
				file,
			) ||
			/\/(?:endpoints|api|http-server|handler)\.[cm]?[jt]s$/.test(file)
		);
	});
	assert.deepEqual(
		forbidden,
		[],
		"Server implementations entered the browser client bundle.",
	);
	console.log(
		JSON.stringify({
			template,
			browserBundleBytes: result.outputFiles[0].contents.length,
			modules: emitted.length,
			serverModules: forbidden.length,
		}),
	);
}
