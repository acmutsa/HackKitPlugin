import { constants } from "node:fs";
import { link, lstat, mkdir, open, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import {
	createDirectUploadTarget,
	isStoragePath,
	type BlobStorageAdapterWithView,
} from "@hackkit/core/files";

export type LocalBlobStorageOptions = {
	baseDir: string;
	filesRoutePrefix?: string;
	appBaseUrl?: string;
};

export type LocalBlobStorage = BlobStorageAdapterWithView & {
	resolveAbsolutePath(key: string): string;
	ensureDirectoryForKey(key: string): Promise<string>;
	writeObject(input: {
		key: string;
		body: ReadableStream<Uint8Array>;
	}): Promise<boolean>;
};

export function createLocalBlobStorage(
	options: LocalBlobStorageOptions,
): LocalBlobStorage {
	const baseDir = resolve(options.baseDir);

	function resolveAbsolutePath(key: string) {
		if (!isStoragePath(key)) throw new Error("Invalid storage key.");
		return join(baseDir, key);
	}

	// Walk the directory tree without following links outside the configured root.
	async function filePath(key: string, create: boolean) {
		const path = resolveAbsolutePath(key);
		let directory = baseDir;
		if (create) await mkdir(directory, { recursive: true });
		for (const part of key.split("/").slice(0, -1)) {
			directory = join(directory, part);
			if (create) await mkdir(directory, { recursive: true });
			if (!(await lstat(directory)).isDirectory()) {
				throw new Error("Invalid storage directory.");
			}
		}
		return path;
	}

	return {
		resolveAbsolutePath,
		ensureDirectoryForKey: (key) => filePath(key, true),

		async getUploadTarget(input) {
			return createDirectUploadTarget(
				input,
				options.appBaseUrl ?? "",
				options.filesRoutePrefix,
			);
		},

		async readObject({ key }) {
			try {
				const path = await filePath(key, false);
				const file = await open(
					path,
					constants.O_RDONLY | constants.O_NOFOLLOW,
				);
				return { body: Readable.toWeb(file.createReadStream()) };
			} catch (error) {
				if (
					error instanceof Error &&
					"code" in error &&
					error.code === "ENOENT"
				)
					return null;
				throw error;
			}
		},

		async writeObject({ key, body }) {
			const path = await filePath(key, true);
			// Publish only a complete upload. Linking fails if the key is already taken.
			const temporary = `${path}.${crypto.randomUUID()}.upload`;
			const file = await open(temporary, "wx", 0o600);
			try {
				await pipeline(body, file.createWriteStream());
				await link(temporary, path);
				return true;
			} catch (error) {
				if (
					error instanceof Error &&
					"code" in error &&
					error.code === "EEXIST"
				)
					return false;
				throw error;
			} finally {
				await rm(temporary, { force: true });
			}
		},
	};
}
