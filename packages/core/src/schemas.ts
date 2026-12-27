import { z } from "zod";
import {
	createCompleteUserDataSchema,
	defaultUserDataOptions,
} from "./user-data-options";

export const permissionKeySchema = z.templateLiteral([
	z.string().regex(/^[a-z0-9_-]+$/),
	".",
	z.string().regex(/^[a-zA-Z0-9_.-]+$/),
]);
export const authIdSchema = z.string().min(1);
export const roleIdSchema = z.string().min(1);
export const hackTagSchema = z
	.string()
	.min(1)
	.max(50)
	.regex(/^[a-zA-Z0-9_-]+$/)
	.transform((value) => value.toLowerCase());

export const webUrlSchema = z.url({
	protocol: /^https?$/,
	error: "Enter an HTTP or HTTPS address.",
});

/** Existing absolute web URLs and same-site file references (ADR 0011). */
export const storedFileReferenceSchema = z.union([
	webUrlSchema,
	z.string().regex(/^\/(?!\/)[^\s\\]+$/),
]);

// An empty input clears a field. Omitting it preserves the stored value.
const profileLink = webUrlSchema.or(z.literal("")).optional();

export const updateUserProfileSchema = z.object({
	authId: authIdSchema,
	name: z.string().trim().min(1).max(200).optional(),
	image: storedFileReferenceSchema.or(z.literal("")).optional(),
	hackTag: hackTagSchema.optional(),
	bio: z.string().max(500).optional(),
	pronouns: z.string().max(40).optional(),
	skills: z.array(z.string().min(1).max(40)).max(20).optional(),
	isProfileSearchable: z.boolean().optional(),
	discordDisplayHandle: z.string().max(40).optional(),
});

export const claimHackTagSchema = z.object({
	authId: authIdSchema,
	hackTag: hackTagSchema,
});

export const completeUserDataSchema = createCompleteUserDataSchema(
	defaultUserDataOptions,
);
export type CompleteUserDataInput = z.input<typeof completeUserDataSchema>;

export const registerHackerSchema = z.object({
	userId: authIdSchema,
	university: z.string().min(1),
	major: z.string().min(1),
	schoolId: z.string().optional(),
	levelOfStudy: z.string().min(1),
	hackathonsAttended: z.number().int().nonnegative(),
	softwareExperience: z.string().min(1),
	heardFrom: z.string().optional(),
	githubUrl: profileLink,
	linkedInUrl: profileLink,
	personalWebsiteUrl: profileLink,
	resumeUrl: storedFileReferenceSchema.optional(),
	group: z.string().optional(),
});

export const actorSchema = z.object({ actorAuthId: authIdSchema });

export const createRoleSchema = actorSchema.extend({
	id: roleIdSchema.optional(),
	name: z.string().trim().min(1).max(50),
	position: z.number().int().nonnegative(),
	permissions: z.array(permissionKeySchema),
	color: z.string().optional(),
});

export const updateRoleSchema = actorSchema.extend({
	roleId: roleIdSchema,
	name: z.string().trim().min(1).max(50).optional(),
	position: z.number().int().nonnegative().optional(),
	permissions: z.array(permissionKeySchema).optional(),
	color: z.string().nullish(),
});

export const deleteRoleSchema = actorSchema.extend({ roleId: roleIdSchema });
export const assignRoleSchema = actorSchema.extend({
	targetAuthId: authIdSchema,
	roleId: roleIdSchema,
});
export const approveUserSchema = actorSchema.extend({
	targetAuthId: authIdSchema,
	approved: z.boolean(),
});
export const banUserSchema = actorSchema.extend({
	targetAuthId: authIdSchema,
	reason: z.string().optional(),
});
export const unbanUserSchema = actorSchema.extend({
	targetAuthId: authIdSchema,
});

export const checkInUserSchema = actorSchema.extend({
	targetAuthId: authIdSchema,
});

export const clearCheckInUserSchema = actorSchema.extend({
	targetAuthId: authIdSchema,
});

export const confirmRsvpSchema = z.object({
	authId: authIdSchema,
});

export const adminCancelRsvpSchema = actorSchema.extend({
	targetAuthId: authIdSchema,
});

export const adminSetRsvpStatusSchema = actorSchema.extend({
	targetAuthId: authIdSchema,
	status: z.enum(["confirmed", "waitlisted", "cancelled"]),
});

export const adminPromoteRsvpSchema = actorSchema.extend({
	targetAuthId: authIdSchema.optional(),
});

export const deleteEventSchema = actorSchema.extend({
	eventId: z.string().min(1),
});

export const getEventSchema = z.object({
	eventId: z.string().min(1),
	actorAuthId: authIdSchema.optional(),
});

export const listEventScansSchema = actorSchema.extend({
	eventId: z.string().min(1),
	targetAuthId: authIdSchema.optional(),
});

export const recordEventScanSchema = actorSchema.extend({
	eventId: z.string().min(1),
	targetAuthId: authIdSchema,
});

export function createEventSchemaFactory(eventTypeValues: z.ZodType<string>) {
	return actorSchema
		.extend({
			title: z.string().min(1).max(255),
			description: z.string().min(1),
			startTime: z.coerce.date(),
			endTime: z.coerce.date(),
			location: z.string().min(1).max(255).default("TBD"),
			type: eventTypeValues,
			host: z.string().max(255).optional(),
			hidden: z.boolean().default(false),
		})
		.refine(({ startTime, endTime }) => startTime < endTime, {
			message: "Start time must be before end time.",
			path: ["startTime"],
		});
}

export function updateEventSchemaFactory(eventTypeValues: z.ZodType<string>) {
	return actorSchema
		.extend({
			eventId: z.string().min(1),
			title: z.string().min(1).max(255).optional(),
			description: z.string().min(1).optional(),
			startTime: z.coerce.date().optional(),
			endTime: z.coerce.date().optional(),
			location: z.string().min(1).max(255).optional(),
			type: eventTypeValues.optional(),
			host: z.string().max(255).nullable().optional(),
			hidden: z.boolean().optional(),
		})
		.refine(
			({ startTime, endTime }) => {
				if (!startTime || !endTime) return true;
				return startTime < endTime;
			},
			{
				message: "Start time must be before end time.",
				path: ["startTime"],
			},
		);
}
