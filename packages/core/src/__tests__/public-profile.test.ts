import {
	createTestHackkit,
	createTestUser,
	type TestHackkit,
} from "../testing";
import { describe, expect, it } from "vitest";
import { seedTestOwner } from "./seed-test-owner";

async function seedUser(hackkit: TestHackkit) {
	await createTestUser(hackkit, {
		authId: "hacker-auth",
		email: "hacker@example.com",
		name: "Hack Er",
	});
	await hackkit.userData.completeUserData({
		authId: "hacker-auth",
		age: 20,
		gender: "prefer_not_to_answer",
		race: "prefer_not_to_answer",
		ethnicity: "prefer_not_to_answer",
		shirtSize: "m",
		dietaryRestrictions: ["none"],
		hasAcceptedMLHCodeOfConduct: true,
		hasSharedDataWithMLH: true,
		isEmailable: true,
	});
	await hackkit.hackers.registerHacker({
		userId: "hacker-auth",
		university: "Test U",
		major: "Computer Science",
		levelOfStudy: "Senior",
		hackathonsAttended: 2,
		softwareExperience: "Advanced",
		githubUrl: "https://github.com/hacker",
	});
}

describe("public profiles", () => {
	it("returns a public role label, and hides invalid tags and suspended profiles", async () => {
		const kit = await createTestHackkit();
		await seedTestOwner(kit);
		await seedUser(kit);
		const actorAuthId = "owner-auth";
		const authId = "hacker-auth";
		await kit.users.claimHackTag({ authId, hackTag: "hacker" });
		const role = await kit.roles.createRole({
			actorAuthId,
			name: "Participant",
			position: 10,
			permissions: [],
		});
		await kit.roles.assignRoleToUser({
			actorAuthId,
			targetAuthId: authId,
			roleId: role.id,
		});
		const profile = await kit.users.getPublicProfileByHackTag("Hacker");
		expect(profile?.role).toEqual({ name: "Participant" });
		expect(await kit.users.getPublicProfileByHackTag("bad tag")).toBeNull();
		await kit.users.banUser({ actorAuthId, targetAuthId: authId });
		expect(await kit.users.getPublicProfileByHackTag("hacker")).toBeNull();
	});

	it("allows participants to clear a published link without dropping other fields", async () => {
		const kit = await createTestHackkit();
		await seedUser(kit);
		const hacker = await kit.hackers.getHacker("hacker-auth");
		expect(hacker?.githubUrl).toBe("https://github.com/hacker");
		const updated = await kit.hackers.registerHacker({
			userId: "hacker-auth",
			university: "Test U",
			major: "Computer Science",
			levelOfStudy: "Senior",
			hackathonsAttended: 2,
			softwareExperience: "Advanced",
			githubUrl: "",
		});
		expect(updated.githubUrl).toBeNull();
		expect(updated.registeredAt).toEqual(hacker?.registeredAt);
	});

	it("returns Core-owned profile fields by HackTag when searchable", async () => {
		const hackkit = await createTestHackkit();
		await seedUser(hackkit);

		await hackkit.users.updateProfile({
			authId: "hacker-auth",
			hackTag: "HackerOne",
			bio: "I like building useful things.",
			pronouns: "they/them",
			skills: ["TypeScript", "Design"],
			discordDisplayHandle: "hacker",
			image: "/api/files/view?key=profile-photos%2Favatar.png",
			isProfileSearchable: true,
		});

		const profile =
			await hackkit.users.getPublicProfileByHackTag("hackerone");

		expect(profile?.user.id).toBe("hacker-auth");
		expect(profile?.user.hackTag).toBe("hackerone");
		expect(profile?.user.skills).toEqual(["typescript", "design"]);
		expect(profile?.user.bio).toBe("I like building useful things.");
		expect(profile?.hacker?.major).toBe("Computer Science");
	});

	it("hides public profiles when searchability is disabled", async () => {
		const hackkit = await createTestHackkit();
		await seedUser(hackkit);
		await hackkit.users.updateProfile({
			authId: "hacker-auth",
			hackTag: "hackerone",
			isProfileSearchable: false,
		});

		await expect(
			hackkit.users.getPublicProfileByHackTag("hackerone"),
		).resolves.toBeNull();
	});
});
