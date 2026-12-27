import { LocalDateTime } from "./local-date-time";
import { cn } from "../lib/cn";
import type { ScheduleListProps } from "../types";

export function ScheduleList({
	events,
	eventTypes,
	getEventHref,
	className,
}: ScheduleListProps) {
	if (events.length === 0) {
		return (
			<p className={cn("text-sm text-muted-foreground", className)}>
				No events scheduled yet.
			</p>
		);
	}

	const types = new Map(eventTypes.map((option) => [option.value, option]));
	return (
		<ul className={cn("space-y-4", className)}>
			{events.map((event) => (
				<li
					key={event.id}
					className="rounded-lg border bg-card p-4 shadow-sm"
				>
					<div className="flex flex-wrap items-start justify-between gap-3">
						<div className="space-y-1">
							<h2 className="text-lg font-semibold">
								{event.title}
							</h2>
							<p className="text-sm text-muted-foreground">
								<LocalDateTime
									value={event.startTime}
									end={event.endTime}
								/>
							</p>
							<p className="text-sm">{event.location}</p>
						</div>
						<span
							className="rounded-full px-3 py-1 text-xs font-medium text-white"
							style={{
								backgroundColor:
									types.get(event.type)?.color ?? "#795548",
							}}
						>
							{types.get(event.type)?.label ?? event.type}
						</span>
					</div>
					{event.host ? (
						<p className="mt-2 text-sm text-muted-foreground">
							Host: {event.host}
						</p>
					) : null}
					<p className="mt-3 text-sm">{event.description}</p>
					{getEventHref ? (
						<a
							href={getEventHref(event)}
							className="mt-4 inline-flex text-sm font-medium text-primary hover:underline"
						>
							View details
						</a>
					) : null}
				</li>
			))}
		</ul>
	);
}
