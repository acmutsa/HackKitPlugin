import { CorePermission } from "@hackkit/core";
import {
	fileType,
	maximumUploadBytes,
	parseUploadedFileKey,
	storedFileReference,
	type BlobStorageAdapterWithView,
} from "@hackkit/core/files";
import type { HackkitRuntime } from "./runtime";

export type FileStorage = BlobStorageAdapterWithView & {
	/** Return false if the key is already in use. Omit this for signed uploads. */
	writeObject?(input: {
		key: string;
		body: ReadableStream<Uint8Array>;
		contentType: string;
	}): Promise<boolean>;
	getPresignedViewUrl?(key: string, contentType: string): Promise<string>;
};

function parseKey(request: Request) {
	return parseUploadedFileKey(new URL(request.url).searchParams.get("key"));
}

class UploadTooLarge extends Error {}
class EmptyUpload extends Error {}

function limitBytes(body: ReadableStream<Uint8Array>) {
	let bytes = 0;
	return body.pipeThrough(
		new TransformStream<Uint8Array, Uint8Array>({
			transform(chunk, controller) {
				bytes += chunk.byteLength;
				if (bytes > maximumUploadBytes) throw new UploadTooLarge();
				controller.enqueue(chunk);
			},
			flush() {
				if (!bytes) throw new EmptyUpload();
			},
		}),
	);
}

const unauthorized = () =>
	Response.json({ error: "Unauthorized" }, { status: 401 });
const notFound = () => Response.json({ error: "Not found" }, { status: 404 });
const invalidSize = () =>
	Response.json({ error: "Choose a non-empty file." }, { status: 400 });
const tooLarge = () =>
	Response.json(
		{ error: "Files must be 10 MiB or smaller." },
		{ status: 413 },
	);

/** Share the same ownership and response rules across local, signed and Worker storage. */
export function createFileHandlers(options: {
	getStorage(): FileStorage;
	getRuntime(): Promise<Pick<HackkitRuntime, "authId" | "hackkit">>;
}) {
	async function actor(mutation?: Request) {
		if (mutation?.headers.get("sec-fetch-site") === "cross-site")
			return Response.json({ error: "Forbidden" }, { status: 403 });
		const { authId, hackkit } = await options.getRuntime();
		if (!authId) return unauthorized();
		if (await hackkit.users.getUserBan(authId))
			return Response.json({ error: "Forbidden" }, { status: 403 });
		return { authId, hackkit };
	}

	async function register(request: Request) {
		const user = await actor(request);
		if (user instanceof Response) return user;
		if (
			request.headers
				.get("content-type")
				?.split(";")[0]
				.trim()
				.toLowerCase() !== "application/json"
		)
			return Response.json({ error: "Expected JSON." }, { status: 415 });
		const input: unknown = await request.json().catch(() => null);
		if (
			!input ||
			typeof input !== "object" ||
			!("location" in input) ||
			(input.location !== "resumes" &&
				input.location !== "profile-photos") ||
			!("fileName" in input) ||
			typeof input.fileName !== "string" ||
			input.fileName.length > 255
		) {
			return Response.json(
				{ error: "Invalid file details." },
				{ status: 400 },
			);
		}
		const contentType = fileType(input.location, input.fileName);
		if (!contentType) {
			return Response.json(
				{
					error: "Choose a PDF resume or a PNG, JPEG, GIF or WebP profile photo.",
				},
				{ status: 400 },
			);
		}
		if (!/^[a-zA-Z0-9_-]+$/.test(user.authId))
			return Response.json(
				{ error: "Invalid account ID." },
				{ status: 400 },
			);
		const storage = options.getStorage();
		const size = "size" in input ? input.size : undefined;
		// A direct PUT is also checked as it streams. For S3 the size must be signed.
		if (
			size !== undefined &&
			(typeof size !== "number" ||
				!Number.isSafeInteger(size) ||
				size < 1)
		)
			return invalidSize();
		if (size === undefined && !storage.writeObject) return invalidSize();
		if (size !== undefined && size > maximumUploadBytes) return tooLarge();
		const target = await storage.getUploadTarget({
			location: `${input.location}/${user.authId}`,
			fileName: input.fileName,
			size,
			contentType,
		});
		return Response.json(target, {
			headers: { "Cache-Control": "private, no-store" },
		});
	}

	async function upload(request: Request) {
		const user = await actor(request);
		if (user instanceof Response) return user;
		const file = parseKey(request);
		if (!file || file.owner !== user.authId)
			return Response.json(
				{ error: "Unsupported upload key." },
				{ status: 403 },
			);
		const storage = options.getStorage();
		if (!storage.writeObject || !request.body)
			return Response.json(
				{ error: "Direct upload unavailable." },
				{ status: 400 },
			);
		if (Number(request.headers.get("content-length")) > maximumUploadBytes)
			return tooLarge();
		try {
			const written = await storage.writeObject({
				key: file.key,
				body: limitBytes(request.body),
				contentType: file.type,
			});
			return written
				? new Response(null, { status: 204 })
				: Response.json(
						{ error: "Upload already exists." },
						{ status: 409 },
					);
		} catch (error) {
			if (error instanceof UploadTooLarge) return tooLarge();
			if (error instanceof EmptyUpload) return invalidSize();
			throw error;
		}
	}

	async function view(request: Request) {
		const file = parseKey(request);
		if (!file) return notFound();
		const { key, location, owner, type } = file;
		if (location === "resumes") {
			const user = await actor();
			if (user instanceof Response) return user;
			const { authId, hackkit } = user;
			const owned = owner
				? owner === authId
				: (await hackkit.hackers.getHacker(authId))?.resumeUrl ===
					storedFileReference(key);
			if (
				!owned &&
				!(await hackkit.accessControl.hasPermission(
					authId,
					CorePermission.HackersView,
				))
			)
				return unauthorized();
		}
		const storage = options.getStorage();
		const headers = new Headers({
			"Cache-Control": "private, no-store",
			"Content-Security-Policy": "sandbox",
			"X-Content-Type-Options": "nosniff",
		});
		if (storage.getPresignedViewUrl) {
			headers.set(
				"Location",
				await storage.getPresignedViewUrl(key, type),
			);
			return new Response(null, { status: 307, headers });
		}
		const object = await storage.readObject({ key });
		if (!object) return notFound();
		headers.set("Content-Type", type);
		if (location === "resumes")
			headers.set("Content-Disposition", "attachment");
		return new Response(
			object.body instanceof Uint8Array
				? Uint8Array.from(object.body)
				: object.body,
			{ headers },
		);
	}

	return { register, upload, view };
}
