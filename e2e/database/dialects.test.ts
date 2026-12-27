import { prepareMigrationDirectory } from "../support/migrations.mjs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SqliteDriver } from "@mikro-orm/sqlite";
import { LibSqlDriver } from "@mikro-orm/libsql";
import { MySqlDriver } from "@mikro-orm/mysql";
import { PostgreSqlDriver } from "@mikro-orm/postgresql";
import {
	HackKitUser,
	AuthSession,
	AuthAccount,
	createHackKitAuth,
	CoreSetting,
	coreModels,
	initializeHackkit,
	type HackKitDatabaseOptions,
} from "@hackkit/core";
import { teamsModels } from "@hackkit/plugin-teams";
import { discordModels } from "@hackkit/plugin-discord";
import appConfig from "../../templates/nextjs-full/hackkit.config";
import {
	createDatabaseRunner,
	verifyMigrationUpgrade,
} from "./migration-workflow";
import { verifyProfileConcurrency } from "./profile-concurrency";

const externalTargets = [
	{
		name: "PostgreSQL",
		dialect: "postgresql",
		driver: PostgreSqlDriver,
		url: process.env.HACKKIT_TEST_POSTGRESQL_URL,
	},
	{
		name: "MySQL",
		dialect: "mysql",
		driver: MySqlDriver,
		url: process.env.HACKKIT_TEST_MYSQL_URL,
	},
	{
		name: "network libSQL",
		dialect: "sqlite",
		driver: LibSqlDriver,
		url: process.env.HACKKIT_TEST_LIBSQL_URL,
	},
];
if (
	process.env.HACKKIT_REQUIRE_DATABASE_MATRIX === "1" &&
	externalTargets.some((target) => !target.url)
) {
	throw new Error(
		"The required database matrix needs PostgreSQL, MySQL, and network libSQL test URLs.",
	);
}

// These URLs must address empty, disposable test databases. This test never drops a database.
const targets = [
	{ name: "SQLite", dialect: "sqlite", driver: SqliteDriver, url: "local" },
	{
		name: "local libSQL",
		dialect: "sqlite",
		driver: LibSqlDriver,
		url: "local",
	},
	...externalTargets,
];

for (const target of targets) {
	describe.skipIf(!target.url)(target.name, () => {
		it(
			"applies app migrations and preserves auth, domain types, rollback, and capacity under concurrency",
			async () => {
				const directory = await mkdtemp(
					join(tmpdir(), "hackkit-dialect-"),
				);
				const database: HackKitDatabaseOptions = {
					driver: target.driver,
					...(target.url === "local"
						? { dbName: join(directory, "test.db") }
						: target.driver === LibSqlDriver
							? { dbName: target.url! }
							: { clientUrl: target.url! }),
					migrations: {
						path: await prepareMigrationDirectory(directory),
						emit: "ts" as const,
						snapshotName: ".snapshot",
						snapshotOnMigrate: false,
						...(target.driver === MySqlDriver
							? { transactional: false, allOrNothing: false }
							: {}),
					},
				};
				const config = {
					...appConfig,
					database,
					auth: {
						baseURL: "http://localhost:3000",
						secret: "matrix-secret-with-at-least-32-characters",
						emailAndPassword: { enabled: true },
						user: { deleteUser: { enabled: true } },
					},
					logger: { disabled: true },
				};
				try {
					const runDatabaseCommand = createDatabaseRunner(directory);
					await runDatabaseCommand(config, {
						command: "generate",
						name: "initial",
					});
					await runDatabaseCommand(config, { command: "migrate" });
					await runDatabaseCommand(config, { command: "seed" });
					const core = await initializeHackkit(config);
					try {
						await verifyProfileConcurrency(
							core,
							target.driver === PostgreSqlDriver ||
								target.driver === MySqlDriver,
						);
						expect(await core.orm.schema.getUpdateSchemaSQL()).toBe(
							"",
						);
						const cookies = new Map<string, string>();
						const signup = async (name: string) => {
							const result = await core.auth.api.signUpEmail({
								body: {
									name,
									...{
										roleId: "core.owner",
										isApproved: true,
									},
									email: `${name.toLowerCase()}@example.com`,
									password: "a sufficiently long password",
								},
								returnHeaders: true,
							});
							const cookie = result.headers.get("set-cookie");
							const session = await core.auth.api.getSession({
								headers: new Headers({ cookie: cookie ?? "" }),
							});
							expect(session?.user.id).toBe(
								result.response.user.id,
							);
							cookies.set(result.response.user.id, cookie ?? "");
							expect(
								await core
									.createScope()
									.hackkit.users.getUser(
										result.response.user.id,
									),
							).toMatchObject({
								name,
								email: result.response.user.email,
								roleId: null,
								isApproved: false,
								skills: [],
							});
							return result.response.user.id;
						};
						const rejectingAuth = createHackKitAuth(core.orm, {
							...config.auth,
							databaseHooks: {
								account: {
									create: {
										before: async () => {
											throw new Error(
												"reject matrix account",
											);
										},
									},
								},
							},
						});
						await expect(
							rejectingAuth.api.signUpEmail({
								body: {
									name: "Rejected",
									email: "rejected@example.com",
									password: "a sufficiently long password",
								},
							}),
						).rejects.toThrow("reject matrix account");
						expect(
							await core.createScope().em.count(HackKitUser),
						).toBe(0);
						expect(
							await core.createScope().em.count(AuthAccount),
						).toBe(0);
						const ownerId = await signup("Owner");
						const ownerScope = core.createScope(ownerId);
						const owner = await ownerScope.em.findOneOrFail(
							coreModels.user,
							{ id: ownerId },
						);
						owner.roleId = "core.owner";
						await ownerScope.em.flush();
						await expect(
							ownerScope.hackkit.users.banUser({
								actorAuthId: ownerId,
								targetAuthId: ownerId,
							}),
						).rejects.toMatchObject({ code: "INVALID_OPERATION" });
						await ownerScope.hackkit.settings.setMany({
							actorAuthId: ownerId,
							values: [
								{
									key: CoreSetting.MaximumRegistrations,
									value: 1,
								},
								{
									key: CoreSetting.HackathonCapacity,
									value: 1,
								},
							],
						});
						const ids = [];
						for (const name of ["One", "Two"]) {
							const authId = await signup(name);
							ids.push(authId);
							const scope = core.createScope(authId);
							await scope.hackkit.users.claimHackTag({
								authId,
								hackTag: name.toLowerCase(),
							});
							await scope.hackkit.userData.completeUserData({
								authId,
								age: 21,
								gender: "prefer_not_to_answer",
								race: "prefer_not_to_answer",
								ethnicity: "prefer_not_to_answer",
								shirtSize: "m",
								dietaryRestrictions: ["none"],
								hasAcceptedMLHCodeOfConduct: true,
								hasSharedDataWithMLH: true,
								isEmailable: false,
							});
						}
						const results = await Promise.allSettled(
							ids.map((authId) =>
								core
									.createScope(authId)
									.hackkit.hackers.registerHacker({
										userId: authId,
										university: "UTSA",
										major: "Computer Science",
										levelOfStudy: "undergraduate",
										hackathonsAttended: 0,
										softwareExperience: "beginner",
									}),
							),
						);
						expect(
							results.filter(
								(result) => result.status === "fulfilled",
							),
						).toHaveLength(1);
						expect(
							results.find(
								(result) => result.status === "rejected",
							),
						).toMatchObject({
							reason: { code: "INVALID_OPERATION" },
						});
						const hacker = await core
							.createScope()
							.em.findOneOrFail(coreModels.hacker, {
								userId: { $in: ids },
							});
						const admin = ownerScope.hackkit.admin;
						expect(
							await admin.getOverview({ actorAuthId: ownerId }),
						).toMatchObject({
							totalHackers: 1,
							approvedUsers: 1,
							bannedUsers: 0,
						});
						const owners = await admin.listUsersPage({
							actorAuthId: ownerId,
							query: "OWNER@",
						});
						expect(owners.total).toBe(1);
						expect(owners.users[0]).toMatchObject({
							user: { id: ownerId },
							role: { id: "core.owner" },
						});
						const participant = core.createScope(hacker.userId);
						const queueWelcome = (source: string) =>
							core
								.createScope()
								.hackkit.notifications.queueIntent({
									kind: "example.welcome",
									recipientAuthId: hacker.userId,
									idempotencyKey: `welcome:${hacker.userId}`,
									payload: { source },
								});
						const [welcome, duplicate] = await Promise.all([
							queueWelcome("registration"),
							queueWelcome("retry"),
						]);
						expect(duplicate).toEqual(welcome);
						expect(welcome.recipientAuthId).toBe(hacker.userId);
						const profile = await participant.hackkit.users.getUser(
							hacker.userId,
						);
						expect(profile).toMatchObject({
							roleId: "core.participant",
							isApproved: true,
							checkedInAt: null,
						});
						const headers = new Headers({
							cookie: cookies.get(hacker.userId)!,
						});
						await participant.hackkit.users.updateProfile({
							authId: hacker.userId,
							name: "Edited Name",
							image: "/api/files/view/photo.png",
						});
						expect(
							(await core.auth.api.getSession({ headers }))?.user,
						).toMatchObject({
							name: "Edited Name",
							image: "/api/files/view/photo.png",
						});
						await core.auth.api.updateUser({
							headers,
							body: {
								name: "Auth Edit",
								image: "https://example.com/photo.png",
								...{ roleId: "core.owner", isApproved: false },
							},
						});
						expect(
							await core
								.createScope()
								.hackkit.users.getUser(hacker.userId),
						).toMatchObject({
							name: "Auth Edit",
							image: "https://example.com/photo.png",
							roleId: "core.participant",
							isApproved: true,
						});
						expect(profile?.createdAt).toBeInstanceOf(Date);
						expect(Object.getPrototypeOf(profile)).toBe(
							Object.prototype,
						);
						const data =
							await participant.hackkit.userData.getUserData(
								hacker.userId,
							);
						expect(data).toMatchObject({
							dietaryRestrictions: ["none"],
							isEmailable: false,
							phoneNumber: null,
						});
						await expect(
							core.createScope().em.transactional(async (em) => {
								const record = await em.findOneOrFail(
									coreModels.user,
									{ id: hacker.userId },
								);
								record.bio = "must roll back";
								await em.flush();
								throw new Error("abort matrix transaction");
							}),
						).rejects.toThrow("abort matrix transaction");
						expect(
							(
								await core
									.createScope()
									.hackkit.users.getUser(hacker.userId)
							)?.bio,
						).toBeNull();
						const team =
							await participant.hackkit.plugins.teams.createTeam({
								actorAuthId: hacker.userId,
								name: "Typed team",
								tag: "typed",
							});
						expect(team.members[0]?.user.id).toBe(hacker.userId);
						expect(Object.getPrototypeOf(team)).toBe(
							Object.prototype,
						);
						await expect(
							core.createScope().hackkit.users.claimHackTag({
								authId: ownerId,
								hackTag: profile!.hackTag!,
							}),
						).rejects.toMatchObject({ code: "CONFLICT" });
						// Every user relation must reference the canonical row and reject orphan IDs.
						await expect(
							core.createScope().em.transactional(async (em) => {
								await em.nativeUpdate(
									coreModels.userData,
									{ authId: hacker.userId },
									{ authId: "missing-user" },
								);
							}),
						).rejects.toThrow();
						// Exercise the ordered waitlist update with this driver's identifier quoting.
						const queue = core.createScope();
						for (const [index, authId] of ids.entries()) {
							queue.em.create(coreModels.rsvp, {
								authId,
								status: "waitlisted",
								waitlistPosition: index + 1,
							});
						}
						await queue.em.flush();
						await queue.hackkit.rsvp.cancel({
							actorAuthId: ownerId,
							targetAuthId: ids[0],
						});
						expect(
							await core
								.createScope()
								.hackkit.rsvp.getRsvp(ids[1]),
						).toMatchObject({
							status: "waitlisted",
							waitlistPosition: 1,
						});

						const cleanup = core.createScope().em;
						cleanup.create(discordModels.member, {
							authId: hacker.userId,
							discordUserId: "discord-hacker",
							guildId: "guild",
							username: "hacker",
						});
						cleanup.create(discordModels.verification, {
							code: "matrix-code",
							authId: hacker.userId,
							discordUserId: "discord-hacker",
							guildId: "guild",
							username: "hacker",
							expiresAt: new Date(Date.now() + 60000),
						});
						await cleanup.flush();
						await cleanup.nativeDelete(HackKitUser, {
							id: ids.find((id) => id !== hacker.userId)!,
						});
						expect(
							await core
								.createScope()
								.em.count(coreModels.userData, {}),
						).toBe(1);
						await core.auth.api.deleteUser({
							headers,
							body: { password: "a sufficiently long password" },
						});
						const deleted = core.createScope().em;
						expect(
							await deleted.count(HackKitUser, {
								id: hacker.userId,
							}),
						).toBe(0);
						expect(
							await deleted.count(AuthSession, {
								userId: hacker.userId,
							}),
						).toBe(0);
						expect(
							await deleted.count(AuthAccount, {
								userId: hacker.userId,
							}),
						).toBe(0);
						expect(await deleted.count(coreModels.userData)).toBe(
							0,
						);
						expect(await deleted.count(coreModels.hacker)).toBe(0);
						expect(await deleted.count(coreModels.rsvp)).toBe(0);
						expect(await deleted.count(teamsModels.team)).toBe(0);
						expect(await deleted.count(teamsModels.member)).toBe(0);
						expect(await deleted.count(discordModels.member)).toBe(
							0,
						);
						expect(
							await deleted.findOneOrFail(
								discordModels.verification,
								{ code: "matrix-code" },
							),
						).toMatchObject({ authId: null });
					} finally {
						await core.orm.close();
					}
					await verifyMigrationUpgrade(config, directory);
				} finally {
					await rm(directory, { recursive: true, force: true });
				}
			},
			target.driver === LibSqlDriver && target.url !== "local"
				? 60000
				: 30000,
		);
	});
}
