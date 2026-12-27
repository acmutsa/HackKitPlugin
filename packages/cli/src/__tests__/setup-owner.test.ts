import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { coreModels, CorePermission, seedRoles } from "@hackkit/core";
import { SqliteDriver } from "@mikro-orm/sqlite";
import { expect, it } from "vitest";
import { withOrm } from "../orm";
import { setupOwner } from "../setup-owner";

it("grants the first owner by registered user ID and refuses a second grant", async () => {
	const root = await mkdtemp(join(tmpdir(), "hackkit-owner-"));
	const config = {
		database: { driver: SqliteDriver, dbName: join(root, "web.db") },
		auth: {},
	};
	try {
		await withOrm(config, async (orm) => {
			await orm.schema.create();
			const em = orm.em.fork();
			await seedRoles({
				em,
				roles: [
					{
						id: "core.owner",
						name: "Owner",
						permissions: [CorePermission.SuperAdmin],
						position: 0,
					},
				],
			});
			for (const id of ["first", "second", "incomplete", "banned"]) {
				em.create(coreModels.user, {
					id,
					name: id,
					email: id + "@example.com",
				});
				if (id !== "incomplete")
					em.create(coreModels.hacker, {
						userId: id,
						university: "College",
						major: "CS",
						levelOfStudy: "Senior",
						hackathonsAttended: 0,
						softwareExperience: "Beginner",
					});
			}
			em.create(coreModels.userBan, {
				authId: "banned",
				bannedByAuthId: "first",
			});
			await em.flush();
		});
		await expect(setupOwner(config, "first@example.com")).rejects.toThrow(
			"Account not found",
		);
		await expect(setupOwner(config, "incomplete")).rejects.toThrow(
			"registration",
		);
		await expect(setupOwner(config, "banned")).rejects.toThrow("banned");
		await expect(setupOwner(config, "first")).resolves.toContain(
			"First owner assigned",
		);
		await expect(setupOwner(config, "first")).resolves.toContain(
			"already an owner",
		);
		await expect(setupOwner(config, "second")).rejects.toThrow(
			"already exists",
		);
		await withOrm(config, async (orm) => {
			const owners = await orm.em
				.fork()
				.find(coreModels.user, { roleId: "core.owner" });
			expect(owners.map((user) => user.id)).toEqual(["first"]);
		});
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});
