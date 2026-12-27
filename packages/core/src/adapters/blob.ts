export type BlobUploadTargetInput = {
	location: string;
	fileName: string;
	/** The web app supplies the validated metadata for signed PUT requests. */
	size?: number;
	contentType?: string;
};

export type BlobUploadTarget = {
	uploadUrl: string;
	storedFileReference: string;
};

export type BlobStorageAdapter = {
	getUploadTarget(input: BlobUploadTargetInput): Promise<BlobUploadTarget>;
};

export type BlobViewInput = {
	key: string;
};

export type BlobViewResult = {
	body: ReadableStream | Buffer | Uint8Array;
	contentType?: string;
};

export type BlobStorageAdapterWithView = BlobStorageAdapter & {
	readObject(input: BlobViewInput): Promise<BlobViewResult | null>;
};

export const maximumUploadBytes = 10 * 1024 * 1024;

export function isStoragePath(key: string) {
	return key
		.split("/")
		.every(
			(part) =>
				!!part &&
				part !== "." &&
				part !== ".." &&
				!/[\\:\0]/.test(part),
		);
}

export function createBlobKey({ location, fileName }: BlobUploadTargetInput) {
	if (!isStoragePath(location)) throw new Error("Invalid storage location.");
	const extension =
		fileName.match(/\.[a-z0-9]{1,12}$/i)?.[0].toLowerCase() ?? "";
	return `${location}/${crypto.randomUUID()}${extension}`;
}

export function storedFileReference(key: string, prefix = "/api/files") {
	return `${prefix}/view?key=${encodeURIComponent(key)}`;
}

export function createDirectUploadTarget(
	input: BlobUploadTargetInput,
	appBaseUrl: string,
	prefix = "/api/files",
): BlobUploadTarget {
	const key = createBlobKey(input);
	return {
		uploadUrl: `${appBaseUrl}${prefix}/upload?key=${encodeURIComponent(key)}`,
		storedFileReference: storedFileReference(key, prefix),
	};
}

const types = new Map([
	["png", "image/png"],
	["jpg", "image/jpeg"],
	["jpeg", "image/jpeg"],
	["gif", "image/gif"],
	["webp", "image/webp"],
	["pdf", "application/pdf"],
]);

export function fileType(location: string, fileName: string) {
	if (location !== "resumes" && location !== "profile-photos") return;
	const extension = fileName.match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase();
	if (!extension || (location === "resumes") !== (extension === "pdf"))
		return;
	return types.get(extension);
}

/** The built-in upload routes can also read two-part keys from earlier starters. */
export function parseUploadedFileKey(key: string | null) {
	if (!key) return;
	const match = key.match(
		/^(resumes|profile-photos)\/(?:([a-zA-Z0-9_-]+)\/)?([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.[a-z0-9]+)$/i,
	);
	if (!match) return;
	const [, location, owner, fileName] = match;
	const type = fileType(location, fileName);
	if (type) return { key, location, owner: owner || undefined, type };
}
