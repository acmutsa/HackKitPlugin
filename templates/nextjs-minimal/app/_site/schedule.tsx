"use client";

import { useState, type KeyboardEvent } from "react";
import Image from "next/image";
import type { ScheduleDay } from "@/lib/public-site-config";
import calendar from "../_assets/calendar.webp";
import { Underline } from "./icons";
import styles from "./landing.module.css";
import site from "./site.module.css";

// Dates are calendar days at the venue, regardless of the visitor's time zone.
const dateLabel = new Intl.DateTimeFormat("en-US", {
	weekday: "short",
	month: "long",
	day: "numeric",
	timeZone: "UTC",
});

export function Schedule({
	days,
	venue,
	timezone,
}: {
	days: ScheduleDay[];
	venue: string;
	timezone: string;
}) {
	const [active, setActive] = useState(0);
	const current = days[active];

	function switchDay(event: KeyboardEvent<HTMLButtonElement>) {
		let index;
		switch (event.key) {
			case "ArrowRight":
				index = (active + 1) % days.length;
				break;
			case "ArrowLeft":
				index = (active + days.length - 1) % days.length;
				break;
			case "Home":
				index = 0;
				break;
			case "End":
				index = days.length - 1;
				break;
			default:
				return;
		}
		event.preventDefault();
		setActive(index);
		document.getElementById(`day-${days[index].date}`)?.focus();
	}

	return (
		<section
			id="schedule"
			className={`${site.wrap} ${styles.schedule}`}
			aria-labelledby="schedule-title"
		>
			<div className={styles.scheduleIntro}>
				<h2 id="schedule-title" className={site.title}>
					Schedule
				</h2>
				<p>
					{venue}
					<br />
					All times in {timezone}
				</p>
				<div className={styles.calendar} aria-hidden="true">
					<Image src={calendar} alt="" unoptimized />
					<span>{new Date(current.date).getUTCDate()}</span>
				</div>
			</div>
			<div>
				<div
					role="tablist"
					aria-label="Schedule day"
					className={styles.days}
				>
					{days.map(({ date }, index) => (
						<button
							key={date}
							id={`day-${date}`}
							type="button"
							role="tab"
							aria-selected={active === index}
							aria-controls={`events-${date}`}
							tabIndex={active === index ? 0 : -1}
							onKeyDown={switchDay}
							onClick={() => setActive(index)}
						>
							<time dateTime={date}>
								{dateLabel.format(new Date(date))}
							</time>
							<Underline />
						</button>
					))}
				</div>
				{days.map(({ date, events }, index) => (
					<div
						key={date}
						id={`events-${date}`}
						role="tabpanel"
						tabIndex={0}
						aria-labelledby={`day-${date}`}
						hidden={index !== active}
					>
						<ul>
							{events.map(({ time, title, room }) => (
								<li key={time + title} className={styles.slot}>
									<span>{time}</span>
									<strong>{title}</strong>
									<span>{room}</span>
								</li>
							))}
						</ul>
					</div>
				))}
			</div>
		</section>
	);
}
