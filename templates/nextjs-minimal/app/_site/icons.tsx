export function Arrow({ down = false }: { down?: boolean }) {
	return (
		<svg
			aria-hidden="true"
			width="1em"
			height="1em"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2.6"
		>
			<path d={down ? "M12 2v19m-8-8 8 8 8-8" : "M4 20 20 4M5 4h15v15"} />
		</svg>
	);
}

export function CalendarIcon() {
	return (
		<svg
			aria-hidden="true"
			width="1.32em"
			height="1.32em"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2"
		>
			<rect x="2" y="5" width="20" height="17" rx="3" />
			<path d="M7 1v7m10-7v7M2 10h20M6 14h2m3 0h2m3 0h2M6 18h2m3 0h2m3 0h2" />
		</svg>
	);
}

export function PinIcon() {
	return (
		<svg
			aria-hidden="true"
			width="1.32em"
			height="1.32em"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2.2"
		>
			<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 0 1 16 0Z" />
			<circle cx="12" cy="10" r="2.2" fill="currentColor" />
		</svg>
	);
}

export function Underline() {
	return (
		<svg
			aria-hidden="true"
			width="100%"
			viewBox="0 0 460 38"
			fill="currentColor"
			preserveAspectRatio="none"
		>
			<path d="M4 26C75 7 172 1 265 2c15 0 17 10 4 13l-41 9C315 10 390 5 450 11c14 1 11 15-1 14-75-9-185 4-256 12-17 2-21-9-7-13l47-12C155 12 72 20 10 34 1 36-3 30 4 26Z" />
		</svg>
	);
}
