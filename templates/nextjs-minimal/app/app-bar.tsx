import Link from "next/link";
import Image from "next/image";
import { CorePermission } from "@hackkit/core";
import { getAuthSession } from "@/lib/auth";
import { getCurrentUser, getRuntime } from "@/lib/runtime";
import { publicSiteConfig } from "@/lib/public-site-config";
import { ProfileMenu } from "./profile-menu";
import { Arrow } from "./_site/icons";
import { EventNavigation } from "./_site/navigation";
import styles from "./_site/site.module.css";

async function getIsAdmin(authId: string) {
	const runtime = await getRuntime();
	return runtime.hackkit.accessControl.hasPermission(
		authId,
		CorePermission.Admin,
	);
}

export async function AppBar() {
	const session = await getAuthSession();
	const currentUser = session ? await getCurrentUser() : null;
	const isAdmin = currentUser ? await getIsAdmin(currentUser.id) : false;
	const { brand, landing, primaryAction, signedInAction } = publicSiteConfig;
	const links = [
		{ label: "About", href: "/#about", show: landing.about },
		{
			label: "Schedule",
			href: "/#schedule",
			show: landing.schedule.length,
		},
		{ label: "Tracks", href: "/#tracks", show: landing.tracks.length },
		{ label: "FAQ", href: "/#faq", show: landing.faq.length },
		{
			label: "Sponsors",
			href: "/#sponsors",
			show: landing.sponsors.length,
		},
	]
		.filter((item) => item.show)
		.map(({ label, href }) => ({ label, href }));

	return (
		<header className={styles.header}>
			<div className={`${styles.wrap} ${styles.bar}`}>
				<Link href="/" className={styles.brand}>
					<Image
						src="/icon.svg"
						width={52}
						height={52}
						alt=""
						unoptimized
					/>
					{brand.shortName}
				</Link>
				<EventNavigation
					links={links}
					dashboardHref={session ? signedInAction.href : undefined}
				/>
				<div className={styles.actions}>
					{session ? (
						<>
							<Link
								href={signedInAction.href}
								className={styles.dashboard}
							>
								Dashboard <Arrow />
							</Link>
							<ProfileMenu
								name={session.user.name}
								email={session.user.email}
								image={currentUser?.image ?? session.user.image}
								isAdmin={isAdmin}
							/>
						</>
					) : (
						<>
							<Link href="/sign-in" className={styles.signIn}>
								Sign in
							</Link>
							<Link
								href={primaryAction.href}
								className={styles.button}
							>
								Register <Arrow />
							</Link>
						</>
					)}
				</div>
			</div>
		</header>
	);
}
