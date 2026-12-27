import { expect, it } from "vitest";
import { createTestHackkit, createTestUser } from "@hackkit/core/testing";
import {
	createDirectUploadTarget,
	maximumUploadBytes,
} from "@hackkit/core/files";
import { createFileHandlers } from "../files";

it("limits the upload stream without relying on Content-Length", async () => {
	const hackkit = await createTestHackkit();
	const authId = "test-owner";
	await createTestUser(hackkit, {
		authId,
		name: "Owner",
		email: "owner@example.com",
	});
	let saved = false;
	const files = createFileHandlers({
		getRuntime: async () => ({ authId, hackkit }),
		getStorage: () => ({
			async getUploadTarget(input) {
				return createDirectUploadTarget(input, "http://localhost");
			},
			async writeObject({ body }) {
				await new Response(body).arrayBuffer();
				saved = true;
				return true;
			},
			async readObject() {
				return null;
			},
		}),
	});
	const response = await files.register(
		new Request("http://localhost/api/files/register", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				location: "resumes",
				fileName: "resume.pdf",
			}),
		}),
	);
	expect(response.status).toBe(200);
	const { uploadUrl } = await response.json();
	const empty = new Request(uploadUrl, {
		method: "PUT",
		body: new Uint8Array(),
	});
	expect((await files.upload(empty)).status).toBe(400);
	const request = new Request(uploadUrl, {
		method: "PUT",
		body: new Uint8Array(maximumUploadBytes + 1),
	});
	expect(request.headers.has("content-length")).toBe(false);
	expect((await files.upload(request)).status).toBe(413);
	expect(saved).toBe(false);
});
