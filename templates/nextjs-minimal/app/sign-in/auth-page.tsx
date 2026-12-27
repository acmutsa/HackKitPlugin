import Image from "next/image";
import { publicSiteConfig } from "@/lib/public-site-config";
import badge from "../_assets/badge.webp";
import site from "../_site/site.module.css";
import styles from "../_site/entry.module.css";
import { AuthForm } from "./auth-form";

export function AuthPage({ mode }: { mode: "sign-in" | "sign-up" }) {
	const { event } = publicSiteConfig;
	const isSignUp = mode === "sign-up";
	return (
		<main className={site.paper}>
			<div className={`${site.wrap} ${styles.columns}`}>
				<div className={styles.intro}>
					<h1 className={site.title}>
						{isSignUp ? "Sign up" : "Sign in"}
					</h1>
					<p>
						{isSignUp
							? `Create an account, then complete your registration for ${event.name}.`
							: `Access your ${event.name} dashboard and registration.`}
					</p>
					<Image src={badge} alt="" unoptimized />
				</div>
				<AuthForm mode={mode} />
			</div>
		</main>
	);
}
