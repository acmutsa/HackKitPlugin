import { raw, serialize } from "@mikro-orm/core";
import type { HackkitRuntimeContext } from "../hackkit-context";
import { coreModels } from "../models";
import { CorePermission } from "../permissions";
import type {
	AdminOverview,
	AdminOverviewSummary,
	AdminUserExportRow,
	AdminUserRecord,
	AdminUserPage,
	User,
	AuthId,
	Role,
} from "../types";

export type AdminApiContext = Pick<
	HackkitRuntimeContext,
	"em" | "requirePermission" | "now"
>;

function toDateKey(date: Date): string {
	return date.toISOString().slice(0, 10);
}

function toIsoString(date?: Date | null): string {
	return date ? date.toISOString() : "";
}

function indexBy<T, K extends keyof T>(rows: T[], key: K) {
	return new Map(rows.map((row) => [row[key], row]));
}

function relationFilters(users: Pick<User, "id" | "roleId">[]) {
	const ids = users.map((user) => user.id);
	const roles = new Set(
		users.flatMap((user) => (user.roleId ? [user.roleId] : [])),
	);
	return { ids: { $in: ids }, roleIds: { $in: [...roles] } };
}

const batchSize = 500;

export function createAdminApi(context: AdminApiContext) {
	const { em, requirePermission, now } = context;

	async function listRolesForAdmin(actorAuthId: AuthId): Promise<Role[]> {
		await requirePermission(actorAuthId, CorePermission.RolesView);
		return serialize(
			await em.find(
				coreModels.role,
				{},
				{ orderBy: { position: "asc" } },
			),
		);
	}

	const newestFirst = { createdAt: "desc", id: "asc" } as const;

	// Fetch each relation once per batch. Keep the input order and stay below
	// SQLite's parameter limit even for exports of large events.
	async function hydrateUsers(
		users: User[],
		reader = em,
	): Promise<AdminUserRecord[]> {
		const records: AdminUserRecord[] = [];
		for (let start = 0; start < users.length; start += batchSize) {
			const batch = users.slice(start, start + batchSize);
			const { ids, roleIds } = relationFilters(batch);
			const [data, hackers, rsvps, roles, bans] = await Promise.all([
				reader.find(coreModels.userData, { authId: ids }),
				reader.find(coreModels.hacker, { userId: ids }),
				reader.find(coreModels.rsvp, { authId: ids }),
				reader.find(coreModels.role, { id: roleIds }),
				reader.find(coreModels.userBan, { authId: ids }),
			]);
			const dataByUser = indexBy(serialize(data), "authId");
			const hackerByUser = indexBy(serialize(hackers), "userId");
			const rsvpByUser = indexBy(serialize(rsvps), "authId");
			const roleById = indexBy(serialize(roles), "id");
			const banByUser = indexBy(serialize(bans), "authId");
			for (const user of batch) {
				records.push({
					user,
					userData: dataByUser.get(user.id) ?? null,
					hacker: hackerByUser.get(user.id) ?? null,
					rsvp: rsvpByUser.get(user.id) ?? null,
					role: user.roleId
						? (roleById.get(user.roleId) ?? null)
						: null,
					ban: banByUser.get(user.id) ?? null,
				});
			}
		}
		return records;
	}

	async function listUsers(input: {
		actorAuthId: AuthId;
	}): Promise<AdminUserRecord[]> {
		await requirePermission(input.actorAuthId, CorePermission.UsersView);
		const users = await em.find(
			coreModels.user,
			{},
			{ orderBy: newestFirst },
		);
		return hydrateUsers(serialize(users));
	}

	/** Limit the data sent to the browser to the fields shown in the table. */
	async function listUsersPage(input: {
		actorAuthId: AuthId;
		page?: number;
		query?: string;
	}): Promise<AdminUserPage> {
		await requirePermission(input.actorAuthId, CorePermission.UsersView);
		const pageSize = 50;
		const query = input.query?.trim().slice(0, 255) ?? "";
		// Treat underscores in HackTags and percent signs in email as literal text.
		const pattern = `%${query.toLowerCase().replace(/[!%_]/g, "!$&")}%`;
		const where = () => {
			if (!query) return {};
			const properties = em.getMetadata(coreModels.user).properties;
			const fields = ["name", "email", "hackTag"] as const;
			return {
				$or: fields.map((field) => ({
					[raw("lower(??) like ? escape '!'", [
						properties[field].fieldNames[0],
						pattern,
					])]: [],
				})),
			};
		};
		const total = await em.count(coreModels.user, where());
		const pages = Math.max(1, Math.ceil(total / pageSize));
		if (total === 0) return { page: 1, pages, total, query, users: [] };
		const requested = input.page ?? 1;
		const page = Number.isSafeInteger(requested)
			? Math.max(1, Math.min(requested, pages))
			: 1;
		const users = await em.find(coreModels.user, where(), {
			orderBy: newestFirst,
			limit: pageSize,
			offset: (page - 1) * pageSize,
			fields: [
				"id",
				"name",
				"email",
				"hackTag",
				"isApproved",
				"createdAt",
				"checkedInAt",
				"roleId",
			],
			disableIdentityMap: true,
		});
		const { ids, roleIds } = relationFilters(users);
		const [hackers, rsvps, roles, bans] = await Promise.all([
			em.find(
				coreModels.hacker,
				{ userId: ids },
				{ fields: ["userId"], disableIdentityMap: true },
			),
			em.find(
				coreModels.rsvp,
				{ authId: ids },
				{
					fields: ["authId", "status", "waitlistPosition"],
					disableIdentityMap: true,
				},
			),
			em.find(
				coreModels.role,
				{ id: roleIds },
				{ fields: ["id", "name"], disableIdentityMap: true },
			),
			em.find(
				coreModels.userBan,
				{ authId: ids },
				{ fields: ["authId"], disableIdentityMap: true },
			),
		]);
		const hackerByUser = indexBy(serialize(hackers), "userId");
		const rsvpByUser = indexBy(serialize(rsvps), "authId");
		const roleById = indexBy(serialize(roles), "id");
		const banByUser = indexBy(serialize(bans), "authId");
		return {
			page,
			pages,
			total,
			query,
			users: serialize(users).map((user) => ({
				user,
				hacker: hackerByUser.get(user.id) ?? null,
				rsvp: rsvpByUser.get(user.id) ?? null,
				role: user.roleId ? (roleById.get(user.roleId) ?? null) : null,
				ban: banByUser.get(user.id) ?? null,
			})),
		};
	}

	async function findUser(
		actorAuthId: AuthId,
		where: { id: string } | { hackTag: string },
	) {
		await requirePermission(actorAuthId, CorePermission.UsersView);
		const user = await em.findOne(coreModels.user, where);
		if (!user) return null;
		const [record] = await hydrateUsers([serialize(user)]);
		return record;
	}

	async function getUser(input: {
		actorAuthId: AuthId;
		targetAuthId: AuthId;
	}): Promise<AdminUserRecord | null> {
		return findUser(input.actorAuthId, { id: input.targetAuthId });
	}

	async function getUserByHackTag(input: {
		actorAuthId: AuthId;
		hackTag: string;
	}): Promise<AdminUserRecord | null> {
		return findUser(input.actorAuthId, {
			hackTag: input.hackTag.toLowerCase(),
		});
	}

	async function getRecentUsers(summary: boolean) {
		const options = { orderBy: newestFirst, limit: 10 };
		if (summary) {
			const rows = await em.find(
				coreModels.user,
				{},
				{
					...options,
					fields: ["id", "name", "email"],
					disableIdentityMap: true,
				},
			);
			return rows.map(({ id, name, email }) => ({
				user: { id, name, email },
			}));
		}
		return hydrateUsers(
			serialize(await em.find(coreModels.user, {}, options)),
		);
	}

	function getOverview(input: {
		actorAuthId: AuthId;
		recentUsers: "summary";
	}): Promise<AdminOverviewSummary>;
	function getOverview(input: {
		actorAuthId: AuthId;
		recentUsers?: "full";
	}): Promise<AdminOverview>;
	async function getOverview(input: {
		actorAuthId: AuthId;
		recentUsers?: "full" | "summary";
	}): Promise<AdminOverviewSummary> {
		await requirePermission(input.actorAuthId, CorePermission.Admin);
		const start = new Date(now());
		start.setUTCHours(0, 0, 0, 0);
		start.setUTCDate(start.getUTCDate() - 6);
		const recentSignups = Array.from({ length: 7 }, (_, index) => {
			const date = new Date(start);
			date.setUTCDate(start.getUTCDate() + index);
			return { date: toDateKey(date), count: 0 };
		});
		const [
			totalUsers,
			totalHackers,
			approvedUsers,
			unapprovedBans,
			bannedUsers,
			checkedInUsers,
			rsvps,
			signups,
			recentUsers,
		] = await Promise.all([
			em.count(coreModels.user),
			em.count(coreModels.hacker),
			em.count(coreModels.user, { isApproved: true }),
			// Count only bans that overlap with the unapproved population.
			em.count<{ authId: string | Pick<User, "isApproved"> }>(
				coreModels.userBan.meta.class,
				{ authId: { isApproved: false } },
			),
			em.count(coreModels.userBan),
			em.count(coreModels.user, { checkedInAt: { $ne: null } }),
			em.countBy(coreModels.rsvp, "status"),
			em.find(
				coreModels.user,
				{ createdAt: { $gte: start } },
				{ fields: ["createdAt"], disableIdentityMap: true },
			),
			getRecentUsers(input.recentUsers === "summary"),
		]);
		const recentCounts = new Map(
			recentSignups.map((item) => [item.date, item]),
		);
		for (const user of signups) {
			const bucket = recentCounts.get(toDateKey(user.createdAt));
			if (bucket) bucket.count++;
		}
		return {
			totalUsers,
			totalHackers,
			approvedUsers,
			pendingApprovalUsers: totalUsers - approvedUsers - unapprovedBans,
			bannedUsers,
			checkedInUsers,
			confirmedRsvps: rsvps.confirmed ?? 0,
			waitlistedRsvps: rsvps.waitlisted ?? 0,
			recentSignups,
			recentUsers,
		};
	}

	/** Read one page at a time so CSV downloads do not retain the full identity map. */
	async function* exportUserBatches(input: {
		actorAuthId: AuthId;
	}): AsyncGenerator<AdminUserExportRow[]> {
		await requirePermission(input.actorAuthId, CorePermission.UsersView);
		const reader = em.fork({ keepTransactionContext: true });
		let cursor: Pick<User, "createdAt" | "id"> | undefined;
		while (true) {
			const users = await reader.find(
				coreModels.user,
				cursor
					? {
							$or: [
								{ createdAt: { $lt: cursor.createdAt } },
								{
									createdAt: cursor.createdAt,
									id: { $gt: cursor.id },
								},
							],
						}
					: {},
				{ orderBy: newestFirst, limit: batchSize },
			);
			const last = users.at(-1);
			if (!last) return;
			cursor = { createdAt: last.createdAt, id: last.id };
			const records = await hydrateUsers(serialize(users), reader);
			reader.clear();
			yield records.map(toExportRow);
			if (users.length < batchSize) return;
		}
	}

	async function exportUsers(input: {
		actorAuthId: AuthId;
	}): Promise<AdminUserExportRow[]> {
		const rows: AdminUserExportRow[] = [];
		for await (const batch of exportUserBatches(input)) rows.push(...batch);
		return rows;
	}

	return {
		getOverview,
		getUser,
		getUserByHackTag,
		listRoles: listRolesForAdmin,
		listUsers,
		listUsersPage,
		exportUsers,
		exportUserBatches,
	};
}

function toExportRow({
	user,
	userData,
	hacker,
	rsvp,
	role,
	ban,
}: AdminUserRecord): AdminUserExportRow {
	return {
		id: user.id,
		email: user.email,
		name: user.name,
		hackTag: user.hackTag ?? "",
		role: role?.name ?? "",
		isApproved: user.isApproved,
		isBanned: Boolean(ban),
		rsvpStatus: rsvp?.status ?? "",
		rsvpWaitlistPosition: rsvp?.waitlistPosition ?? "",
		banReason: ban?.reason ?? "",
		checkedInAt: toIsoString(user.checkedInAt),
		createdAt: user.createdAt.toISOString(),
		age: userData?.age ?? "",
		gender: userData?.gender ?? "",
		race: userData?.race ?? "",
		ethnicity: userData?.ethnicity ?? "",
		shirtSize: userData?.shirtSize ?? "",
		dietaryRestrictions: userData?.dietaryRestrictions.join("; ") ?? "",
		accommodationNote: userData?.accommodationNote ?? "",
		phoneNumber: userData?.phoneNumber ?? "",
		countryOfResidence: userData?.countryOfResidence ?? "",
		hasAcceptedMLHCodeOfConduct:
			userData?.hasAcceptedMLHCodeOfConduct ?? "",
		hasSharedDataWithMLH: userData?.hasSharedDataWithMLH ?? "",
		isEmailable: userData?.isEmailable ?? "",
		university: hacker?.university ?? "",
		major: hacker?.major ?? "",
		schoolId: hacker?.schoolId ?? "",
		levelOfStudy: hacker?.levelOfStudy ?? "",
		hackathonsAttended: hacker?.hackathonsAttended ?? "",
		softwareExperience: hacker?.softwareExperience ?? "",
		heardFrom: hacker?.heardFrom ?? "",
		githubUrl: hacker?.githubUrl ?? "",
		linkedInUrl: hacker?.linkedInUrl ?? "",
		personalWebsiteUrl: hacker?.personalWebsiteUrl ?? "",
		resumeUrl: hacker?.resumeUrl ?? "",
		group: hacker?.group ?? "",
		registeredAt: toIsoString(hacker?.registeredAt),
	};
}
