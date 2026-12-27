import { describe, expect, it } from "vitest";
import { registerHackerSchema, storedFileReferenceSchema } from "../schemas";

const base = {
	userId: "hacker-auth",
	university: "Test U",
	major: "CS",
	levelOfStudy: "undergraduate",
	hackathonsAttended: 0,
	softwareExperience: "intermediate",
};

describe("registerHackerSchema resumeUrl", () => {
	it("accepts app-relative stored file references", () => {
		const result = registerHackerSchema.safeParse({
			...base,
			resumeUrl: "/api/files/view?key=resumes%2Fabc.pdf",
		});
		expect(result.success).toBe(true);
	});
	it("accepts web addresses and keeps relative references on this site", () => {
		expect(
			storedFileReferenceSchema.safeParse("https://example.org/r.pdf")
				.success,
		).toBe(true);
		expect(
			storedFileReferenceSchema.safeParse("//example.org/r.pdf").success,
		).toBe(false);
		expect(
			registerHackerSchema.safeParse({
				...base,
				personalWebsiteUrl: "mailto:hello@example.org",
			}).success,
		).toBe(false);
	});
});
