import { serialize } from "@mikro-orm/core";
import { z } from "zod";
import type { EntityManager } from "@mikro-orm/core";
import { HackKitError, parseInput } from "./errors";
import { coreModels } from "./models";
import type {
	AuthId,
	NotificationDeliveryAttempt,
	NotificationIntent,
} from "./types";

export const CoreNotificationKind = {
	UserApproved: "core.user.approved",
	UserUnapproved: "core.user.unapproved",
	RsvpConfirmed: "core.rsvp.confirmed",
	RsvpWaitlisted: "core.rsvp.waitlisted",
	RsvpPromoted: "core.rsvp.promoted",
	AuthAccount: "core.auth.account",
} as const;

export type CoreNotificationKind =
	(typeof CoreNotificationKind)[keyof typeof CoreNotificationKind];
export type NotificationKind = CoreNotificationKind | (string & {});
export type NotificationIntentStatus = NotificationIntent["status"];
export type NotificationDeliveryAttemptStatus =
	NotificationDeliveryAttempt["status"];

const notificationKindSchema = z
	.string()
	.min(1)
	.regex(/^[a-z0-9_-]+\.[a-z0-9_.-]+$/);

const baseRecipientPayloadSchema = z.object({
	authId: z.string().min(1),
});

export const coreNotificationPayloadSchemas = {
	[CoreNotificationKind.UserApproved]: baseRecipientPayloadSchema.extend({
		approvedByAuthId: z.string().min(1).optional(),
	}),
	[CoreNotificationKind.UserUnapproved]: baseRecipientPayloadSchema.extend({
		unapprovedByAuthId: z.string().min(1).optional(),
	}),
	[CoreNotificationKind.RsvpConfirmed]: baseRecipientPayloadSchema,
	[CoreNotificationKind.RsvpWaitlisted]: baseRecipientPayloadSchema.extend({
		position: z.number().int().positive().optional(),
	}),
	[CoreNotificationKind.RsvpPromoted]: baseRecipientPayloadSchema,
	[CoreNotificationKind.AuthAccount]: baseRecipientPayloadSchema.extend({
		purpose: z.enum(["verification", "password-reset", "magic-link"]),
		url: z.string().url().optional(),
	}),
} satisfies Record<CoreNotificationKind, z.ZodType<Record<string, unknown>>>;

export type CoreNotificationPayloadMap = {
	[TKind in CoreNotificationKind]: z.infer<
		(typeof coreNotificationPayloadSchemas)[TKind]
	>;
};

export type NotificationPayload =
	CoreNotificationPayloadMap[CoreNotificationKind] | Record<string, unknown>;

export type QueueNotificationIntentInput<
	TKind extends NotificationKind = NotificationKind,
> = {
	kind: TKind;
	recipientAuthId?: AuthId;
	payload?: TKind extends CoreNotificationKind
		? CoreNotificationPayloadMap[TKind]
		: Record<string, unknown>;
	idempotencyKey?: string;
};

const queueNotificationIntentSchema = z.object({
	kind: notificationKindSchema,
	recipientAuthId: z.string().min(1).optional(),
	payload: z.record(z.string(), z.unknown()).default({}),
	idempotencyKey: z.string().min(1).optional(),
});

const listNotificationIntentsSchema = z
	.object({
		status: z
			.enum([
				"pending",
				"processing",
				"delivered",
				"failed",
				"skipped",
			] as const)
			.optional(),
		kind: notificationKindSchema.optional(),
		recipientAuthId: z.string().min(1).optional(),
		limit: z.number().int().positive().max(100).optional(),
	})
	.optional();

const recordDeliveryAttemptSchema = z.object({
	intentId: z.string().min(1),
	channel: z.string().min(1),
	provider: z.string().min(1).optional(),
	status: z.enum(["delivered", "failed", "skipped"] as const),
	recipient: z.string().min(1).optional(),
	externalId: z.string().min(1).optional(),
	error: z.string().min(1).optional(),
	metadata: z.record(z.string(), z.unknown()).default({}),
});

const deliveryOptionsSchema = z.object({
	intentId: z.string().min(1).optional(),
	limit: z.number().int().positive().default(25),
});

export type NotificationDeliveryResult = {
	status: NotificationDeliveryAttemptStatus;
	provider?: string;
	recipient?: string;
	externalId?: string;
	error?: string;
	metadata?: Record<string, unknown>;
};

export type NotificationChannel = {
	id: string;
	deliver(intent: NotificationIntent): Promise<NotificationDeliveryResult>;
};

export type DeliverPendingNotificationsInput = {
	channels: readonly NotificationChannel[];
	/** Restrict the atomic claim to a single pending intent. */
	intentId?: string;
	limit?: number;
};

export type DeliverPendingNotificationsResult = {
	intentsProcessed: number;
	attempts: NotificationDeliveryAttempt[];
};

export type NotificationsApiContext = {
	em: EntityManager;
	now: () => Date;
};

function optionalWhere<T extends Record<string, unknown>>(
	where: T,
): Partial<T> {
	return Object.fromEntries(
		Object.entries(where).filter(([, value]) => value !== undefined),
	) as Partial<T>;
}

function parsePayload(kind: string, payload: Record<string, unknown>) {
	const schema = coreNotificationPayloadSchemas[kind as CoreNotificationKind];
	return schema ? parseInput(schema, payload) : payload;
}

function summarizeIntentStatus(
	results: readonly NotificationDeliveryAttempt[],
): NotificationIntentStatus {
	if (results.some((result) => result.status === "delivered")) {
		return "delivered";
	}
	if (results.some((result) => result.status === "failed")) {
		return "failed";
	}
	return "skipped";
}

async function deliverChannel(
	channel: NotificationChannel,
	intent: NotificationIntent,
): Promise<z.output<typeof recordDeliveryAttemptSchema>> {
	const identity = { intentId: intent.id, channel: channel.id };
	const failure = { ...identity, status: "failed" as const, metadata: {} };
	try {
		const response = await channel.deliver(intent);
		const parsed = recordDeliveryAttemptSchema.safeParse({
			...response,
			...identity,
		});
		return (
			parsed.data ?? {
				...failure,
				error: "Invalid notification channel response.",
			}
		);
	} catch {
		// Provider exceptions can contain credentials or message bodies.
		return { ...failure, error: "Notification channel failed." };
	}
}

export function createNotificationsApi(context: NotificationsApiContext) {
	const { em, now } = context;

	async function getIntentOrThrow(
		intentId: string,
	): Promise<NotificationIntent> {
		const intent = await em.findOne(coreModels.notificationIntent, {
			id: intentId,
		});
		if (!intent) {
			throw new HackKitError(
				"NOT_FOUND",
				"Notification intent not found.",
			);
		}
		return serialize(intent);
	}

	async function saveAttempt(
		parsed: z.output<typeof recordDeliveryAttemptSchema>,
	): Promise<NotificationDeliveryAttempt> {
		const created = em.create(coreModels.notificationDeliveryAttempt, {
			...parsed,
			attemptedAt: now(),
		});
		await em.flush();
		return serialize(created);
	}

	return {
		async queueIntent(
			input: QueueNotificationIntentInput,
		): Promise<NotificationIntent> {
			const parsed = parseInput(queueNotificationIntentSchema, input);
			const payload = parsePayload(parsed.kind, parsed.payload);
			const timestamp = now();
			const values = {
				...parsed,
				payload,
				status: "pending" as const,
				createdAt: timestamp,
				updatedAt: timestamp,
			};
			if (parsed.idempotencyKey) {
				// A duplicate must preserve the first payload and its delivery state.
				const intent = await em.upsert(
					coreModels.notificationIntent,
					values,
					{
						onConflictFields: ["idempotencyKey"],
						onConflictAction: "ignore",
					},
				);
				return serialize(intent);
			}
			const created = em.create(coreModels.notificationIntent, values);
			await em.flush();
			return serialize(created);
		},

		async getIntent(intentId: string): Promise<NotificationIntent | null> {
			const record = await em.findOne(coreModels.notificationIntent, {
				id: intentId,
			});
			return record ? serialize(record) : null;
		},

		async listIntents(input?: unknown): Promise<NotificationIntent[]> {
			const parsed = parseInput(listNotificationIntentsSchema, input);
			return serialize(
				await em.find(
					coreModels.notificationIntent,
					optionalWhere({
						status: parsed?.status,
						kind: parsed?.kind,
						recipientAuthId: parsed?.recipientAuthId,
					}),
					{ orderBy: { createdAt: "desc" }, limit: parsed?.limit },
				),
			);
		},

		async listDeliveryAttempts(
			intentId: string,
		): Promise<NotificationDeliveryAttempt[]> {
			return serialize(
				await em.find(
					coreModels.notificationDeliveryAttempt,
					{ intentId },
					{ orderBy: { attemptedAt: "desc" } },
				),
			);
		},

		async recordDeliveryAttempt(input: unknown) {
			const parsed = parseInput(recordDeliveryAttemptSchema, input);
			await getIntentOrThrow(parsed.intentId);
			return saveAttempt(parsed);
		},

		async deliverPending(
			input: DeliverPendingNotificationsInput,
		): Promise<DeliverPendingNotificationsResult> {
			if (input.channels.length === 0) {
				return { intentsProcessed: 0, attempts: [] };
			}
			const { intentId, limit } = parseInput(
				deliveryOptionsSchema,
				input,
			);
			const names = new Set(input.channels.map((channel) => channel.id));
			if (names.has("") || names.size !== input.channels.length) {
				throw new HackKitError(
					"VALIDATION_ERROR",
					"Notification channels need distinct, non-empty IDs.",
				);
			}
			const intents = await em.find(
				coreModels.notificationIntent,
				{
					status: "pending",
					...(intentId ? { id: intentId } : {}),
				},
				{
					orderBy: { createdAt: "asc", id: "asc" },
					limit,
				},
			);
			const attempts: NotificationDeliveryAttempt[] = [];

			let intentsProcessed = 0;
			for (const intent of intents) {
				const claimed = await em.nativeUpdate(
					coreModels.notificationIntent,
					{ id: intent.id, status: "pending" },
					{ status: "processing", updatedAt: now() },
				);
				if (claimed === 0) continue;
				await em.refresh(intent);
				intentsProcessed++;

				const intentAttempts: NotificationDeliveryAttempt[] = [];

				for (const channel of input.channels) {
					const result = await deliverChannel(
						channel,
						serialize(intent),
					);
					const attempt = await saveAttempt(result);
					intentAttempts.push(attempt);
					attempts.push(attempt);
				}

				intent.status = summarizeIntentStatus(intentAttempts);
				intent.updatedAt = now();
				await em.flush();
			}

			return { intentsProcessed, attempts };
		},
	};
}

export type NotificationsApi = ReturnType<typeof createNotificationsApi>;
