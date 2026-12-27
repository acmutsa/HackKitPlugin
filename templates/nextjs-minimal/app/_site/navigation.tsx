"use client";

import Link from "next/link";
import type { PublicShellLink } from "@hackkit/ui";
import { useMenu } from "./use-menu";
import styles from "./site.module.css";

export function EventNavigation({
	links,
	signedIn,
}: {
	links: PublicShellLink[];
	signedIn: boolean;
}) {
	const { open, setOpen, container, trigger } = useMenu();
	return (
		<div className={styles.menu} ref={container}>
			<button
				ref={trigger}
				type="button"
				aria-label={open ? "Close navigation" : "Open navigation"}
				aria-expanded={open}
				aria-controls="site-links"
				onClick={() => setOpen(!open)}
				className={styles.toggle}
			>
				<svg
					aria-hidden="true"
					width="26"
					height="26"
					viewBox="0 0 24 24"
					stroke="currentColor"
					strokeWidth="2.5"
				>
					<path
						d={
							open
								? "M4 4l16 16M20 4 4 20"
								: "M1 5h22M1 12h22M1 19h22"
						}
					/>
				</svg>
			</button>
			<nav
				className={styles.links}
				id="site-links"
				aria-label="Event"
				data-open={open}
			>
				{links.map(({ label, href }) => (
					<Link key={href} href={href} onClick={() => setOpen(false)}>
						{label}
					</Link>
				))}
				<Link
					className={links.length ? styles.mobileOnly : undefined}
					href="/help"
					onClick={() => setOpen(false)}
				>
					Help
				</Link>
				{signedIn && (
					<Link
						className={styles.compactOnly}
						href="/dashboard"
						onClick={() => setOpen(false)}
					>
						Dashboard
					</Link>
				)}
				<Link
					className={styles.mobileOnly}
					href={signedIn ? "/settings" : "/sign-in"}
					onClick={() => setOpen(false)}
				>
					{signedIn ? "Settings" : "Sign in"}
				</Link>
			</nav>
		</div>
	);
}
