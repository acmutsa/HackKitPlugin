import "server-only";
import { createFileHandlers } from "@hackkit/next";
import { getRuntime } from "./runtime";
import { createLocalBlobStorage } from "@hackkit/blob-local";
import { env } from "../env";
let storage: ReturnType<typeof createLocalBlobStorage> | undefined;
export function getBlobStorage() {
	return (storage ??= createLocalBlobStorage({
		baseDir: env.localBlobBaseDir,
		appBaseUrl: env.appUrl,
		filesRoutePrefix: "/api/files",
	}));
}

export const files = createFileHandlers({
	getRuntime,
	getStorage: getBlobStorage,
});
