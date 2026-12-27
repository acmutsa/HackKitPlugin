import type { CSSProperties } from "react";
import type { StaticImageData } from "next/image";
import type { PublicShellLink } from "@hackkit/ui";
import toolbox from "@/app/_assets/toolbox.webp";
import badge from "@/app/_assets/badge.webp";
import megaphone from "@/app/_assets/megaphone.webp";
import chip from "@/app/_assets/chip.webp";

export type ScheduleDay = {
	date: string;
	events: { time: string; title: string; room: string }[];
};

type LandingContent = {
	illustration: StaticImageData | null;
	about: {
		title: string;
		description: string;
		audience: string;
		link: PublicShellLink;
	} | null;
	schedule: ScheduleDay[];
	tracks: { title: string; description: string; image?: StaticImageData }[];
	faq: { question: string; answer: string }[];
	sponsors: { name: string; logo?: StaticImageData }[];
	involvement: { id: string; title: string; description: string }[];
	crew: { role: string; name?: string; portrait?: StaticImageData }[];
};

// Replace the sample event and placeholder copy before launch.
const event = {
	name: "HackKit Weekend",
	dates: "April 17–18, 2027",
	location: "Austin, TX",
	venue: "Riverside Hall",
	timezone: "Central Time",
	description: "Lorem ipsum dolor sit amet, consectetur adipiscing elit.",
	closing: "See you in Austin.",
	email: "organizers@example.com",
};
const repository = "https://github.com/acmutsa/HackKitPlugin";

// Set a list to [] to remove that section and its navigation link.
const landing: LandingContent = {
	illustration: toolbox,
	about: {
		title: "A hackathon for hackathons.",
		description:
			"Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.",
		audience:
			"Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.",
		link: { label: "Explore HackKit", href: repository },
	},
	schedule: [
		{
			date: "2027-04-17",
			events: [
				{
					time: "9:00 AM",
					title: "Check-in & breakfast",
					room: "Lobby",
				},
				{
					time: "10:00 AM",
					title: "Opening & team matching",
					room: "Main stage",
				},
				{
					time: "11:00 AM",
					title: "Hacking begins",
					room: "Main hall",
				},
				{
					time: "1:00 PM",
					title: "Your first HackKit plugin",
					room: "Studio A",
				},
				{
					time: "4:00 PM",
					title: "Mentor office hours",
					room: "Studio B",
				},
				{ time: "7:00 PM", title: "Dinner", room: "Main hall" },
				{
					time: "10:00 PM",
					title: "Late-night demo practice",
					room: "Studio A",
				},
			],
		},
		{
			date: "2027-04-18",
			events: [
				{ time: "12:00 AM", title: "Midnight snacks", room: "Lobby" },
				{ time: "8:00 AM", title: "Breakfast", room: "Main hall" },
				{
					time: "9:00 AM",
					title: "Submission clinic",
					room: "Studio B",
				},
				{
					time: "11:00 AM",
					title: "Hacking ends & projects due",
					room: "Main hall",
				},
				{
					time: "11:30 AM",
					title: "Project demos & judging",
					room: "Main hall",
				},
				{ time: "1:00 PM", title: "Lunch", room: "Lobby" },
				{
					time: "2:00 PM",
					title: "Awards & closing",
					room: "Main stage",
				},
			],
		},
	],
	tracks: [
		{
			title: "Participant experience",
			description:
				"Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt.",
			image: badge,
		},
		{
			title: "Event operations",
			description:
				"Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo.",
			image: megaphone,
		},
		{
			title: "Open source",
			description:
				"Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.",
			image: chip,
		},
	],
	faq: [
		{
			question: "Question 01",
			answer: "Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.",
		},
		{
			question: "Question 02",
			answer: "Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.",
		},
		{
			question: "Question 03",
			answer: "Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.",
		},
		{
			question: "Question 04",
			answer: "Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
		},
		{
			question: "Question 05",
			answer: "Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.",
		},
		{
			question: "Question 06",
			answer: "Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.",
		},
		{
			question: "Question 07",
			answer: "Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.",
		},
	],
	sponsors: [
		{ name: "Sponsor 01" },
		{ name: "Sponsor 02" },
		{ name: "Sponsor 03" },
	],
	involvement: [
		{
			id: "volunteer",
			title: "Volunteer",
			description:
				"Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.",
		},
		{
			id: "mentor",
			title: "Mentor",
			description:
				"Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.",
		},
		{
			id: "sponsor",
			title: "Sponsor",
			description:
				"Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.",
		},
	],
	crew: [
		{ role: "Director" },
		{ role: "Logistics" },
		{ role: "Workshops" },
		{ role: "Partnerships" },
	],
};

const footer: { links: PublicShellLink[]; notice: string } = {
	links: [
		{
			label: "Code of conduct",
			href: "https://mlh.io/code-of-conduct",
		},
		{ label: "Help", href: "/help" },
		{ label: "GitHub", href: repository },
	],
	notice: "Sample event · Built with HackKit",
};

export const publicSiteConfig = {
	brand: { shortName: "HackKit" },
	event,
	landing: {
		...landing,
		schedule: landing.schedule.filter((day) => day.events.length > 0),
	},
	theme: { primary: "228 86% 50%", ring: "228 86% 50%" },
	primaryAction: { label: "Register now", href: "/sign-up" },
	signedInAction: { label: "Open dashboard", href: "/dashboard" },
	help: {
		title: "Contact the team",
		description:
			"Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.",
	},
	dashboard: {
		primaryActions: [
			{ label: "Edit registration", href: "/settings/registration" },
			{ label: "Profile settings", href: "/settings" },
		],
		resourceLinks: [{ label: "Help", href: "/help" }],
	},
	footer,
};

export function getPublicThemeStyle(): CSSProperties {
	return {
		"--primary": publicSiteConfig.theme.primary,
		"--ring": publicSiteConfig.theme.ring,
	} as CSSProperties;
}
