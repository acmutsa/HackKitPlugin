import Image from "next/image";
import Link from "next/link";
import localFont from "next/font/local";
import { getAuthSession } from "@/lib/auth";
import { publicSiteConfig } from "@/lib/public-site-config";
import { Arrow, CalendarIcon, PinIcon, Underline } from "./_site/icons";
import { Schedule } from "./_site/schedule";
import question from "./_assets/question.webp";
import site from "./_site/site.module.css";
import styles from "./_site/landing.module.css";

export const dynamic = "force-dynamic";

const display = localFont({
	src: "./_assets/barlow-semi-condensed.woff2",
	weight: "900",
	display: "swap",
});

const { event, landing, primaryAction, signedInAction } = publicSiteConfig;
const {
	about,
	schedule,
	illustration,
	tracks,
	faq,
	sponsors,
	involvement,
	crew,
} = landing;

export default async function HomePage() {
	const session = await getAuthSession();
	const action = session ? signedInAction : primaryAction;
	const words = event.name.trim().split(/\s+/);
	const longestWord = Math.max(...words.map((word) => word.length));
	// Leave room for longer event names in the same poster layout.
	const headline =
		longestWord > 7
			? { fontSize: `${168 / longestWord}cqi`, lineHeight: 0.96 }
			: undefined;
	const lastWord = words.pop();

	return (
		<main className={`${site.paper} ${styles.landing}`}>
			<section className={`${site.wrap} ${styles.hero}`}>
				<div className={styles.intro}>
					<h1 className={display.className} style={headline}>
						{words.length > 0 && words.join(" ") + " "}
						<span>
							{lastWord}
							<Underline />
						</span>
					</h1>
					<p className={styles.facts}>
						<span>
							<CalendarIcon />
							{event.dates}
						</span>
						<span>
							<PinIcon />
							{event.location}
						</span>
					</p>
					<p className={styles.summary}>{event.description}</p>
					<div className={styles.ctas}>
						<Link href={action.href} className={site.button}>
							{action.label}
							<Arrow />
						</Link>
						{schedule.length > 0 && (
							<a href="#schedule" className={site.link}>
								View schedule <Arrow down />
							</a>
						)}
					</div>
				</div>
				{illustration && (
					<Image
						src={illustration}
						alt=""
						priority
						unoptimized
						className={styles.toolbox}
					/>
				)}
			</section>

			{about && (
				<section
					id="about"
					className={styles.about}
					aria-labelledby="about-title"
				>
					<div className={`${site.wrap} ${styles.split}`}>
						<h2 id="about-title" className={site.title}>
							<span className={styles.spark} aria-hidden="true" />
							{about.title}
						</h2>
						<div>
							<p>{about.description}</p>
							<h3>Who can join?</h3>
							<p>{about.audience}</p>
							<a href={about.link.href} className={site.link}>
								{about.link.label}
								<Arrow />
							</a>
						</div>
					</div>
				</section>
			)}

			{schedule.length > 0 && (
				<Schedule
					days={schedule}
					venue={`${event.venue} · ${event.location}`}
					timezone={event.timezone}
				/>
			)}

			{tracks.length > 0 && (
				<section
					id="tracks"
					className={`${site.wrap} ${styles.tracks}`}
					aria-labelledby="tracks-title"
				>
					<h2 id="tracks-title" className={site.title}>
						Project tracks
					</h2>
					<ul>
						{tracks.map(({ title, description, image }) => (
							<li key={title}>
								{image && (
									<Image src={image} alt="" unoptimized />
								)}
								<div>
									<h3>{title}</h3>
									<p>{description}</p>
								</div>
							</li>
						))}
					</ul>
				</section>
			)}

			{faq.length > 0 && (
				<section
					id="faq"
					className={styles.faq}
					aria-labelledby="faq-title"
				>
					<div className={`${site.wrap} ${styles.split}`}>
						<div className={styles.faqIntro}>
							<h2 id="faq-title" className={site.title}>
								FAQs
							</h2>
							<Link href="/help" className={site.link}>
								Contact the team <Arrow />
							</Link>
							<Image src={question} alt="" unoptimized />
						</div>
						<div>
							{faq.map(({ question, answer }, index) => (
								<details key={question} open={index === 0}>
									<summary>{question}</summary>
									<p>{answer}</p>
								</details>
							))}
						</div>
					</div>
				</section>
			)}

			<Community />

			{event.closing && (
				<div className={styles.closing}>
					<div className={site.wrap}>
						<p className={site.title}>{event.closing}</p>
						<Link href={action.href} className={site.button}>
							{action.label}
							<Arrow />
						</Link>
					</div>
				</div>
			)}
		</main>
	);
}

function Community() {
	if (!sponsors.length && !involvement.length && !crew.length) return null;
	return (
		<div className={`${site.wrap} ${styles.community}`}>
			{sponsors.length > 0 && (
				<section
					id="sponsors"
					className={styles.sponsors}
					aria-labelledby="sponsors-title"
				>
					<h2 id="sponsors-title">Our sponsors</h2>
					<ul>
						{sponsors.map(({ name, logo }) => (
							<li key={name}>
								{logo ? (
									<Image src={logo} alt={name} unoptimized />
								) : (
									<span>{name}</span>
								)}
							</li>
						))}
					</ul>
				</section>
			)}
			{involvement.length > 0 && (
				<nav aria-label="Get involved" className={styles.join}>
					{involvement.map(({ id, title }) => (
						<a key={id} className={site.link} href={`/help#${id}`}>
							{title}
							<Arrow />
						</a>
					))}
				</nav>
			)}
			{crew.length > 0 && (
				<section
					id="crew"
					className={styles.crew}
					aria-labelledby="crew-title"
				>
					<h2 id="crew-title" className={site.title}>
						Meet the crew
					</h2>
					<ul>
						{crew.map(({ name, role, portrait }) => (
							<li key={name ?? role}>
								{portrait ? (
									<Image src={portrait} alt="" unoptimized />
								) : (
									<svg
										aria-hidden="true"
										viewBox="0 0 96 96"
										fill="currentColor"
									>
										<circle cx="48" cy="37" r="17" />
										<path d="M14 96a34 34 0 0 1 68 0Z" />
									</svg>
								)}
								<h3>{name ?? role}</h3>
								{name && <p>{role}</p>}
							</li>
						))}
					</ul>
				</section>
			)}
		</div>
	);
}
