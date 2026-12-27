"use client";

import { z } from "zod";
import { fileType, maximumUploadBytes } from "@hackkit/core/files";

const target = z.object({
	uploadUrl: z.string(),
	storedFileReference: z.string(),
});
const uploadError = z.object({ error: z.string() });

async function requireSuccess(response: Response, fallback: string) {
	if (response.ok) return;
	const detail = uploadError.safeParse(
		await response.json().catch(() => null),
	);
	throw new Error(detail.data?.error ?? fallback);
}

async function upload(file: File, location: "resumes" | "profile-photos") {
	if (!file.size) throw new Error("Choose a non-empty file.");
	if (file.size > maximumUploadBytes)
		throw new Error("Files must be 10 MiB or smaller.");
	const contentType = fileType(location, file.name);
	if (!contentType || (file.type && file.type !== contentType)) {
		throw new Error(
			location === "resumes"
				? "Choose a PDF resume."
				: "Choose a PNG, JPEG, GIF or WebP image.",
		);
	}
	const registration = await fetch("/api/files/register", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			location,
			fileName: file.name,
			size: file.size,
		}),
	});
	await requireSuccess(
		registration,
		"Could not prepare the upload. Sign in and try again.",
	);
	const { uploadUrl, storedFileReference } = target.parse(
		await registration.json(),
	);
	const result = await fetch(uploadUrl, {
		method: "PUT",
		body: file,
		headers: { "Content-Type": contentType },
	});
	await requireSuccess(
		result,
		"Could not upload the file. Check your connection and try again.",
	);
	return storedFileReference;
}

export function uploadResumeFile(file: File) {
	return upload(file, "resumes");
}

export function uploadProfilePhotoFile(file: File) {
	return upload(file, "profile-photos");
}
