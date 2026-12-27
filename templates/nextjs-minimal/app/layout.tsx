import type * as React from "react";
import type { Metadata } from "next";
import localFont from "next/font/local";
import Link from "next/link";
import {
	getPublicThemeStyle,
	publicSiteConfig,
} from "@/lib/public-site-config";
import "./globals.css";
import { AppBar } from "./app-bar";
import { Providers } from "./providers";
import styles from "./_site/site.module.css";

const dmSans = localFont({
	src: "./_assets/dm-sans.woff2",
	weight: "100 1000",
	display: "swap",
});

const { event, footer } = publicSiteConfig;
export const metadata: Metadata = {
	title: { default: event.name, template: `%s · ${event.name}` },
	description: `${event.name} · ${event.dates} · ${event.location}`,
};

export default function RootLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	return (
		<html lang="en">
			<body style={getPublicThemeStyle()} className={dmSans.className}>
				<Providers>
					<AppBar />
					{children}
					{(footer.notice || footer.links.length > 0) && (
						<footer className={styles.footer}>
							<div
								className={`${styles.wrap} ${styles.resources}`}
							>
								{footer.notice && <p>{footer.notice}</p>}
								{footer.links.length > 0 && (
									<nav aria-label="Resources">
										{footer.links.map((link) => (
											<Link
												key={link.href}
												href={link.href}
											>
												{link.label}
											</Link>
										))}
									</nav>
								)}
							</div>
						</footer>
					)}
				</Providers>
			</body>
		</html>
	);
}
