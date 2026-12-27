import { raw, serialize, type InferEntity } from "@mikro-orm/core";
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

type RsvpChange =
	| { status: "confirmed"; promotedByAuthId?: AuthId }
	| { status: "waitlisted" }
	| { status: "cancelled"; cancelledByAuthId: AuthId };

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
		const hacker = await em.findOne(
			coreModels.hacker,
			{ userId: authId },
			{ fields: ["userId"] },
		);
		if (!hacker) {
			throw new HackKitError(
				"INVALID_OPERATION",
				"Only registered hackers can RSVP.",
			);
		}
	}

	async function queueRsvpIntent(rsvp: Rsvp) {
		const version = rsvp.updatedAt.toISOString();
		if (rsvp.status === "confirmed") {
			const wasPromoted = Boolean(rsvp.promotedByAuthId);
			await context.notifications.queueIntent({
				kind: wasPromoted
					? CoreNotificationKind.RsvpPromoted
					: CoreNotificationKind.RsvpConfirmed,
				recipientAuthId: rsvp.authId,
				payload: { authId: rsvp.authId },
				idempotencyKey: wasPromoted
					? `rsvp:promoted:${rsvp.authId}:${version}`
					: `rsvp:confirmed:${rsvp.authId}:${version}`,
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
				idempotencyKey: `rsvp:waitlisted:${rsvp.authId}:${version}`,
			});
		}
	}

	// The RSVP lock preserves a contiguous queue. Shift only the rows behind the vacancy.
	async function closeWaitlistGap(position: number, updatedAt: Date) {
		const column = em.getMetadata(coreModels.rsvp).properties
			.waitlistPosition.fieldNames[0];
		await em.nativeUpdate(
			coreModels.rsvp,
			{ status: "waitlisted", waitlistPosition: { $gt: position } },
			{ waitlistPosition: raw("?? - 1", [column]), updatedAt },
		);
	}

	async function writeRsvp(
		authId: AuthId,
		existing: RsvpRow | null,
		change: RsvpChange,
	): Promise<Rsvp> {
		if (existing?.status === change.status) return serialize(existing);
		if (change.status === "cancelled" && !existing)
			throw new HackKitError("NOT_FOUND", "RSVP not found.");

		const timestamp = now();
		const promotedBy =
			change.status === "confirmed" ? change.promotedByAuthId : undefined;
		const value = {
			authId,
			status: change.status,
			updatedAt: timestamp,
			waitlistPosition:
				change.status === "waitlisted"
					? await nextWaitlistPosition()
					: null,
			cancelledAt: change.status === "cancelled" ? timestamp : null,
			cancelledByAuthId:
				change.status === "cancelled" ? change.cancelledByAuthId : null,
			...(change.status !== "cancelled" && {
				confirmedAt: change.status === "confirmed" ? timestamp : null,
				waitlistedAt:
					change.status === "waitlisted"
						? timestamp
						: promotedBy
							? existing?.waitlistedAt
							: null,
				promotedAt: promotedBy ? timestamp : null,
				promotedByAuthId: promotedBy ?? null,
			}),
		};
		const previousPosition =
			existing?.status === "waitlisted"
				? existing.waitlistPosition
				: null;
		const row = existing
			? em.assign(existing, value)
			: em.create(coreModels.rsvp, { ...value, createdAt: timestamp });
		await em.flush();
		if (previousPosition != null)
			await closeWaitlistGap(previousPosition, timestamp);
		const rsvp = serialize(row);
		await queueRsvpIntent(rsvp);
		return rsvp;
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
			const parsed = parseInput(confirmRsvpSchema, input);
			return withOperationLock(em, "rsvp", async () => {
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

						const hasCapacity =
							settings.limit === 0 ||
							(await em.count(coreModels.rsvp, {
								status: "confirmed",
							})) < settings.limit;

						if (!hasCapacity && !settings.waitlistEnabled)
							throw new HackKitError(
								"INVALID_OPERATION",
								"RSVP capacity has been reached.",
							);
						return writeRsvp(parsed.authId, existing, {
							status: hasCapacity ? "confirmed" : "waitlisted",
						});
					},
				);
			});
		},

		async cancel(input: unknown): Promise<Rsvp> {
			const parsed = parseInput(adminCancelRsvpSchema, input);
			return withOperationLock(em, "rsvp", async () => {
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
						const existing = await em.findOne(coreModels.rsvp, {
							authId: parsed.targetAuthId,
						});
						return writeRsvp(parsed.targetAuthId, existing, {
							status: "cancelled",
							cancelledByAuthId: parsed.actorAuthId,
						});
					},
				);
			});
		},

		async setStatus(input: unknown): Promise<Rsvp> {
			const parsed = parseInput(adminSetRsvpStatusSchema, input);
			return withOperationLock(em, "rsvp", async () => {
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
						if (parsed.status !== "cancelled")
							await assertApprovedHacker(parsed.targetAuthId);
						const existing = await em.findOne(coreModels.rsvp, {
							authId: parsed.targetAuthId,
						});
						return writeRsvp(
							parsed.targetAuthId,
							existing,
							parsed.status === "cancelled"
								? {
										status: "cancelled",
										cancelledByAuthId: parsed.actorAuthId,
									}
								: { status: parsed.status },
						);
					},
				);
			});
		},

		async promote(input: unknown): Promise<Rsvp> {
			const parsed = parseInput(adminPromoteRsvpSchema, input);
			return withOperationLock(em, "rsvp", async () => {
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
						return writeRsvp(target.authId, target, {
							status: "confirmed",
							promotedByAuthId: parsed.actorAuthId,
						});
					},
				);
			});
		},
	};
}

export type RsvpApi = ReturnType<typeof createRsvpApi>;
