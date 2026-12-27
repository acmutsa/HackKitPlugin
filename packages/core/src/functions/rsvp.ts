import { serialize, type InferEntity } from "@mikro-orm/core";
import { withOperationLock } from "../mikro/operation";
import type { HackkitRuntimeContext } from "../hackkit-context";
import { CoreNotificationKind } from "../notifications";
import { HackKitError, parseInput } from "../errors";
import { withDomainLog } from "../domain-log";
import { coreModels } from "../models";
import { CorePermission } from "../permissions";
import {
	adminCancelRsvpSchema,
	adminPromoteRsvpSchema,
	adminSetRsvpStatusSchema,
	confirmRsvpSchema,
} from "../schemas";
import { CoreSetting, type SettingValue } from "../settings";
import type { AuthId, Rsvp } from "../types";

export type RsvpSummary = {
	isOpen: boolean;
	limit: number;
	waitlistEnabled: boolean;
	confirmedCount: number;
	waitlistedCount: number;
	availableSpots: number | null;
};

export type RsvpApiContext = Pick<
	HackkitRuntimeContext,
	| "em"
	| "now"
	| "logger"
	| "getUserOrThrow"
	| "getSettingValue"
	| "requirePermission"
	| "notifications"
> & {
	getSettingValues?: (
		keys: readonly CoreSetting[],
	) => Promise<readonly SettingValue[]>;
};

type RsvpRow = InferEntity<typeof coreModels.rsvp>;
const waitlistOrder = {
	waitlistPosition: "asc",
	createdAt: "asc",
	authId: "asc",
} as const;

export function createRsvpApi(context: RsvpApiContext) {
	const {
		em,
		now,
		logger,
		getUserOrThrow,
		getSettingValue,
		requirePermission,
	} = context;

	async function getSettings() {
		const keys = [
			CoreSetting.RsvpOpen,
			CoreSetting.RsvpLimit,
			CoreSetting.RsvpWaitlistEnabled,
		];
		const [isOpen, limit, waitlistEnabled] = context.getSettingValues
			? await context.getSettingValues(keys)
			: await Promise.all(keys.map((key) => getSettingValue(key)));
		return {
			isOpen: Boolean(isOpen),
			limit: Number(limit),
			waitlistEnabled: Boolean(waitlistEnabled),
		};
	}

	async function listAll(): Promise<Rsvp[]> {
		return serialize(
			await em.find(
				coreModels.rsvp,
				{},
				{ orderBy: { createdAt: "asc" } },
			),
		);
	}

	async function nextWaitlistPosition(): Promise<number> {
		const last = await em.findOne(
			coreModels.rsvp,
			{ status: "waitlisted", waitlistPosition: { $ne: null } },
			{
				orderBy: { waitlistPosition: "desc" },
				fields: ["waitlistPosition"],
			},
		);
		return (last?.waitlistPosition ?? 0) + 1;
	}

	async function assertApprovedHacker(authId: AuthId): Promise<void> {
		const user = await getUserOrThrow(authId);
		if (!user.isApproved) {
			throw new HackKitError(
				"INVALID_OPERATION",
				"Only approved hackers can RSVP.",
			);
		}
		const hacker = await em.findOne(coreModels.hacker, { userId: authId });
		if (!hacker) {
			throw new HackKitError(
				"INVALID_OPERATION",
				"Only registered hackers can RSVP.",
			);
		}
	}

	async function queueRsvpIntent(rsvp: Rsvp, promotedByAuthId?: AuthId) {
		if (rsvp.status === "confirmed") {
			const wasPromoted = Boolean(promotedByAuthId);
			await context.notifications.queueIntent({
				kind: wasPromoted
					? CoreNotificationKind.RsvpPromoted
					: CoreNotificationKind.RsvpConfirmed,
				recipientAuthId: rsvp.authId,
				payload: { authId: rsvp.authId },
				idempotencyKey: wasPromoted
					? `rsvp:promoted:${rsvp.authId}:${rsvp.promotedAt?.toISOString() ?? ""}`
					: `rsvp:confirmed:${rsvp.authId}`,
			});
		}
		if (rsvp.status === "waitlisted") {
			await context.notifications.queueIntent({
				kind: CoreNotificationKind.RsvpWaitlisted,
				recipientAuthId: rsvp.authId,
				payload: {
					authId: rsvp.authId,
					position: rsvp.waitlistPosition,
				},
				idempotencyKey: `rsvp:waitlisted:${rsvp.authId}`,
			});
		}
	}

	async function renumberWaitlist(): Promise<void> {
		const waitlist = await em.find(
			coreModels.rsvp,
			{ status: "waitlisted" },
			{ orderBy: waitlistOrder },
		);
		for (const [index, row] of waitlist.entries()) {
			const position = index + 1;
			if (row.waitlistPosition === position) continue;
			row.waitlistPosition = position;
			row.updatedAt = now();
		}
		await em.flush();
	}

	async function writeRsvp(
		authId: AuthId,
		existing: RsvpRow | null,
		patch: Partial<Rsvp> & Pick<Rsvp, "status">,
	): Promise<Rsvp> {
		const timestamp = now();
		const movedOffWaitlist =
			existing?.status === "waitlisted" && patch.status !== "waitlisted";
		const value = { ...patch, authId, updatedAt: timestamp };
		const row = existing
			? em.assign(existing, value)
			: em.create(coreModels.rsvp, { ...value, createdAt: timestamp });
		await em.flush();
		if (movedOffWaitlist) await renumberWaitlist();
		return serialize(row);
	}

	async function getSummary(): Promise<RsvpSummary> {
		const [{ isOpen, limit, waitlistEnabled }, rsvps] = await Promise.all([
			getSettings(),
			em.countBy(coreModels.rsvp, "status"),
		]);
		const confirmedCount = rsvps.confirmed ?? 0;
		const waitlistedCount = rsvps.waitlisted ?? 0;
		return {
			isOpen,
			limit,
			waitlistEnabled,
			confirmedCount,
			waitlistedCount,
			availableSpots:
				limit === 0 ? null : Math.max(0, limit - confirmedCount),
		};
	}

	return {
		getSummary,

		async getRsvp(authId: AuthId): Promise<Rsvp | null> {
			const record = await em.findOne(coreModels.rsvp, { authId });
			return record ? serialize(record) : null;
		},

		async listRsvps(input?: { actorAuthId?: AuthId }): Promise<Rsvp[]> {
			if (input?.actorAuthId) {
				await requirePermission(
					input.actorAuthId,
					CorePermission.UsersView,
				);
			}
			return listAll();
		},

		async confirm(input: unknown): Promise<Rsvp> {
			return withOperationLock(em, "rsvp", async () => {
				const parsed = parseInput(confirmRsvpSchema, input);
				return withDomainLog(
					logger,
					"rsvp.confirm",
					{ targetAuthId: parsed.authId },
					async () => {
						await assertApprovedHacker(parsed.authId);
						const settings = await getSettings();
						if (!settings.isOpen) {
							throw new HackKitError(
								"INVALID_OPERATION",
								"RSVPs are closed.",
							);
						}
						const existing = await em.findOne(coreModels.rsvp, {
							authId: parsed.authId,
						});
						if (existing && existing.status !== "cancelled")
							return serialize(existing);

						const timestamp = now();
						const hasCapacity =
							settings.limit === 0 ||
							(await em.count(coreModels.rsvp, {
								status: "confirmed",
							})) < settings.limit;

						let rsvp: Rsvp;
						if (hasCapacity) {
							rsvp = await writeRsvp(parsed.authId, existing, {
								status: "confirmed",
								waitlistPosition: null,
								confirmedAt: timestamp,
								waitlistedAt: null,
								cancelledAt: null,
								cancelledByAuthId: null,
							});
						} else if (settings.waitlistEnabled) {
							rsvp = await writeRsvp(parsed.authId, existing, {
								status: "waitlisted",
								waitlistPosition: await nextWaitlistPosition(),
								waitlistedAt: timestamp,
								confirmedAt: null,
								cancelledAt: null,
								cancelledByAuthId: null,
							});
						} else {
							throw new HackKitError(
								"INVALID_OPERATION",
								"RSVP capacity has been reached.",
							);
						}

						await queueRsvpIntent(rsvp);
						return rsvp;
					},
				);
			});
		},

		async cancel(input: unknown): Promise<Rsvp> {
			return withOperationLock(em, "rsvp", async () => {
				const parsed = parseInput(adminCancelRsvpSchema, input);
				return withDomainLog(
					logger,
					"rsvp.cancel",
					{
						actorAuthId: parsed.actorAuthId,
						targetAuthId: parsed.targetAuthId,
					},
					async () => {
						await requirePermission(
							parsed.actorAuthId,
							CorePermission.UsersApprove,
						);
						await getUserOrThrow(parsed.targetAuthId);
						const timestamp = now();
						const existing = await em.findOne(coreModels.rsvp, {
							authId: parsed.targetAuthId,
						});
						return writeRsvp(parsed.targetAuthId, existing, {
							status: "cancelled",
							waitlistPosition: null,
							cancelledAt: timestamp,
							cancelledByAuthId: parsed.actorAuthId,
						});
					},
				);
			});
		},

		async setStatus(input: unknown): Promise<Rsvp> {
			return withOperationLock(em, "rsvp", async () => {
				const parsed = parseInput(adminSetRsvpStatusSchema, input);
				return withDomainLog(
					logger,
					"rsvp.setStatus",
					{
						actorAuthId: parsed.actorAuthId,
						targetAuthId: parsed.targetAuthId,
					},
					async () => {
						await requirePermission(
							parsed.actorAuthId,
							CorePermission.UsersApprove,
						);
						await assertApprovedHacker(parsed.targetAuthId);
						const timestamp = now();
						const existing = await em.findOne(coreModels.rsvp, {
							authId: parsed.targetAuthId,
						});
						if (existing?.status === parsed.status)
							return serialize(existing);
						const patch: Partial<Rsvp> & Pick<Rsvp, "status"> =
							parsed.status === "confirmed"
								? {
										status: "confirmed",
										waitlistPosition: null,
										confirmedAt: timestamp,
										cancelledAt: null,
										cancelledByAuthId: null,
									}
								: parsed.status === "waitlisted"
									? {
											status: "waitlisted",
											waitlistPosition:
												await nextWaitlistPosition(),
											waitlistedAt: timestamp,
											cancelledAt: null,
											cancelledByAuthId: null,
										}
									: {
											status: "cancelled",
											waitlistPosition: null,
											cancelledAt: timestamp,
											cancelledByAuthId:
												parsed.actorAuthId,
										};
						const rsvp = await writeRsvp(
							parsed.targetAuthId,
							existing,
							patch,
						);
						await queueRsvpIntent(rsvp);
						return rsvp;
					},
				);
			});
		},

		async promote(input: unknown): Promise<Rsvp> {
			return withOperationLock(em, "rsvp", async () => {
				const parsed = parseInput(adminPromoteRsvpSchema, input);
				return withDomainLog(
					logger,
					"rsvp.promote",
					{
						actorAuthId: parsed.actorAuthId,
						targetAuthId: parsed.targetAuthId,
					},
					async () => {
						await requirePermission(
							parsed.actorAuthId,
							CorePermission.UsersApprove,
						);
						const summary = await getSummary();
						if (
							summary.limit !== 0 &&
							summary.confirmedCount >= summary.limit
						) {
							throw new HackKitError(
								"INVALID_OPERATION",
								"RSVP capacity has been reached.",
							);
						}
						const target = parsed.targetAuthId
							? await em.findOne(coreModels.rsvp, {
									authId: parsed.targetAuthId,
									status: "waitlisted",
								})
							: await em.findOne(
									coreModels.rsvp,
									{ status: "waitlisted" },
									{ orderBy: waitlistOrder },
								);
						if (!target) {
							throw new HackKitError(
								"NOT_FOUND",
								"Waitlisted RSVP not found.",
							);
						}
						await assertApprovedHacker(target.authId);
						const timestamp = now();
						const rsvp = await writeRsvp(target.authId, target, {
							status: "confirmed",
							waitlistPosition: null,
							confirmedAt: timestamp,
							promotedAt: timestamp,
							promotedByAuthId: parsed.actorAuthId,
						});
						await queueRsvpIntent(rsvp, parsed.actorAuthId);
						return rsvp;
					},
				);
			});
		},
	};
}

export type RsvpApi = ReturnType<typeof createRsvpApi>;
