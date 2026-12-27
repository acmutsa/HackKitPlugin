import "server-only";
import { createFileHandlers } from "@hackkit/next";
import { getRuntime } from "./runtime";

import { createLocalBlobStorage } from "@hackkit/blob-local";
import { createS3BlobStorage } from "@hackkit/blob-s3";
import { appConfig, resolveAppBaseUrl } from "./app-config";
import { env } from "../env";

function createBlobStorageFromConfig() {
	const blob = appConfig.blob;
	if (blob?.adapter === "s3") {
		return createS3BlobStorage({
			bucket: blob.bucket,
			region: blob.region,
			endpoint: blob.endpoint,
			accessKeyId: blob.accessKeyId ?? env.s3AccessKeyId,
			secretAccessKey: blob.secretAccessKey ?? env.s3SecretAccessKey,
			filesRoutePrefix: blob.filesRoutePrefix,
		});
	}

	return createLocalBlobStorage({
		baseDir: blob?.adapter === "local" ? blob.baseDir : ".data/uploads",
		filesRoutePrefix:
			blob?.adapter === "local" ? blob.filesRoutePrefix : "/api/files",
		appBaseUrl: resolveAppBaseUrl(),
	});
}

let storage: ReturnType<typeof createBlobStorageFromConfig> | undefined;
function getBlobStorage() {
	return (storage ??= createBlobStorageFromConfig());
}

export const files = createFileHandlers({
	getRuntime,
	getStorage: getBlobStorage,
});
