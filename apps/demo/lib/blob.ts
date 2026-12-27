import "server-only";
import { env } from "cloudflare:workers";
import { createDirectUploadTarget } from "@hackkit/core/files";
import { createFileHandlers, type FileStorage } from "@hackkit/next";
import { env as settings } from "../env";
import { getRuntime } from "./runtime";

const storage: FileStorage = {
	async getUploadTarget(input) {
		return createDirectUploadTarget(input, settings.appUrl);
	},
	async writeObject({ key, body, contentType }) {
		// R2 needs a known length. The handler enforces the limit as bytes arrive.
		const bytes = await new Response(body).arrayBuffer();
		const object = await env.DEMO_UPLOADS.put(key, bytes, {
			httpMetadata: { contentType },
			onlyIf: { etagDoesNotMatch: "*" },
		});
		return object !== null;
	},
	async readObject({ key }) {
		const object = await env.DEMO_UPLOADS.get(key);
		return object ? { body: object.body } : null;
	},
};

export const files = createFileHandlers({
	getRuntime,
	getStorage: () => storage,
});
