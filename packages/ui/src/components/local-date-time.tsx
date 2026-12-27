"use client";

import { useSyncExternalStore } from "react";

const display = new Intl.DateTimeFormat(undefined, {
	month: "short",
	day: "numeric",
	year: "numeric",
	hour: "numeric",
	minute: "2-digit",
	timeZoneName: "short",
});

function utc(value: Date) {
	return value.toISOString().slice(0, 16).replace("T", " ") + " UTC";
}

const subscribe = () => () => {};

/** Render a stable UTC fallback until the browser can supply the visitor's time zone. */
export function LocalDateTime({ value, end }: { value: Date; end?: Date }) {
	const local = useSyncExternalStore(
		subscribe,
		() => true,
		() => false,
	);
	if (end)
		return local
			? display.formatRange(value, end)
			: `${utc(value)} – ${utc(end)}`;
	return (
		<time dateTime={value.toISOString()}>
			{local ? display.format(value) : utc(value)}
		</time>
	);
}
