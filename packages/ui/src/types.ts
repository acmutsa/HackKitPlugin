import type { z } from "zod";
import type {
	registerHackerSchema,
	SettingKey,
	Event,
	EventTypes,
	ResolvedHackathonSetting,
	Rsvp,
	RsvpSummary,
	User,
} from "@hackkit/core/client";

export type {
	EventTypeOption,
	EventTypes,
	ResolvedHackathonSetting,
	Rsvp,
	RsvpSummary,
	SettingKey,
	UserDataOptions,
} from "@hackkit/core/client";

export type UserDataFormValues = {
	age: number;
	gender: string;
	race: string;
	ethnicity: string;
	shirtSize: string;
	dietaryRestrictions: string[];
	accommodationNote?: string;
	phoneNumber?: string;
	countryOfResidence?: string;
	hasAcceptedMLHCodeOfConduct: boolean;
	hasSharedDataWithMLH: boolean;
	isEmailable: boolean;
};

export type HackTagFormValues = {
	hackTag: string;
};

export type UserProfileFormValues = {
	name: string;
	hackTag: string;
	bio?: string;
	pronouns?: string;
	skills: string[];
	isProfileSearchable: boolean;
	discordDisplayHandle?: string;
	image?: string;
};

export type HackerRegistrationFormValues = Omit<
	z.input<typeof registerHackerSchema>,
	"userId" | "group"
>;

export type EventFormValues = {
	title: string;
	description: string;
	startTime: string;
	endTime: string;
	location: string;
	type: string;
	host: string;
	hidden: boolean;
};

export type ScheduleListProps = {
	events: Event[];
	eventTypes: EventTypes;
	getEventHref?: (event: Event) => string;
	className?: string;
};

export type EventPassProps = {
	user: User;
	qrPayload: string;
	onRefreshQr: () => void;
	className?: string;
};

export type EventAdminFormProps = {
	eventTypes: EventTypes;
	defaultValues?: Partial<EventFormValues>;
	eventId?: string;
	submitLabel?: string;
	successRedirectTo?: string;
	className?: string;
};

export type EventScannerProps = {
	event: Event;
	className?: string;
	onDone?: () => void;
};

export type CheckInScannerProps = {
	className?: string;
	onDone?: () => void;
};

export type HackathonSettingsFormProps = {
	settings: ResolvedHackathonSetting[];
	limitUsage?: Partial<Record<SettingKey, number>>;
	className?: string;
};

export type RsvpConfirmationProps = {
	rsvp: Rsvp | null;
	summary: RsvpSummary;
	className?: string;
};
