import Image from "next/image";
import Link from "next/link";
import { publicSiteConfig } from "@/lib/public-site-config";
import question from "../_assets/question.webp";
import { Arrow } from "../_site/icons";
import site from "../_site/site.module.css";
import styles from "../_site/entry.module.css";

const { event, help, landing } = publicSiteConfig;
export const metadata = { title: help.title };

export default function HelpPage() {
	return (
		<main className={site.paper}>
			<div className={`${site.wrap} ${styles.columns}`}>
				<div className={styles.intro}>
					<h1 className={site.title}>{help.title}</h1>
					<p>{help.description}</p>
					{event.email.endsWith("@example.com") ? (
						<p className={styles.sample}>
							Sample address <strong>{event.email}</strong>
						</p>
					) : (
						<a className={site.link} href={`mailto:${event.email}`}>
							{event.email}
							<Arrow />
						</a>
					)}
					<Image src={question} alt="" unoptimized />
				</div>
				<div className={styles.topics}>
					<section>
						<h2>Registration</h2>
						<p>
							Use your dashboard to check your status or update
							your registration.
						</p>
						<div className={styles.shortcuts}>
							<Link className={site.link} href="/dashboard">
								Dashboard <Arrow />
							</Link>
							{landing.faq.length > 0 && (
								<Link className={site.link} href="/#faq">
									Event FAQs <Arrow />
								</Link>
							)}
						</div>
					</section>
					{landing.involvement.map(({ id, title, description }) => (
						<section key={id} id={id}>
							<h2>{title}</h2>
							<p>{description}</p>
							{!event.email.endsWith("@example.com") && (
								<a
									className={site.link}
									href={`mailto:${event.email}?subject=${encodeURIComponent(event.name + " · " + title)}`}
								>
									Email the team <Arrow />
								</a>
							)}
						</section>
					))}
				</div>
			</div>
		</main>
	);
}
