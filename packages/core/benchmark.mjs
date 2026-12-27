import { SqliteDriver } from "@mikro-orm/sqlite";
import {
	CorePermission,
	CoreSetting,
	coreModels,
	initializeHackkit,
} from "./dist/index.js";

const size = Number(process.argv[2] ?? 250);
if (!Number.isSafeInteger(size) || size < 4) {
	throw new Error("Provide a whole number of users, at least 4.");
}

let statements = 0;
const runtime = await initializeHackkit({
	database: {
		driver: SqliteDriver,
		dbName: ":memory:",
		debug: ["query"],
		logger(message) {
			if (message.includes("query")) statements++;
		},
	},
	auth: {
		baseURL: "http://localhost:3000",
		secret: "ephemeral-benchmark-for-in-memory-sqlite",
	},
	logger: { disabled: true },
});

async function populate() {
	const { em } = runtime.createScope();
	em.create(coreModels.role, {
		id: "owner",
		name: "Owner",
		position: 0,
		permissions: [CorePermission.SuperAdmin],
	});
	em.create(coreModels.role, {
		id: "participant",
		name: "Participant",
		position: 1,
		permissions: [],
	});
	await em.flush();
	for (let index = 0; index < size; index++) {
		const id = `user-${index}`;
		em.create(coreModels.user, {
			id,
			name: `Test ${index}`,
			email: `${id}@example.com`,
			roleId: index ? "participant" : "owner",
			isApproved: index % 3 !== 0,
			createdAt: new Date(Date.now() - index * 3600000),
		});
	}
	await em.flush();
	for (let index = 1; index < size; index++) {
		const userId = `user-${index}`;
		em.create(coreModels.hacker, {
			userId,
			university: "Example",
			major: "CS",
			levelOfStudy: "Junior",
			hackathonsAttended: 1,
			softwareExperience: "Beginner",
		});
		em.create(coreModels.rsvp, {
			authId: userId,
			status: index % 2 ? "confirmed" : "waitlisted",
			waitlistPosition: index % 2 ? null : index / 2,
		});
	}
	await em.flush();
}

const results = [];
async function measure(operation, run, samples = 5) {
	// Warm repeatable operations. Cancellation changes the queue and runs once.
	if (samples > 1) await run(runtime.createScope().hackkit, 0);
	const times = [];
	for (let index = 1; index <= samples; index++) {
		const { hackkit } = runtime.createScope();
		statements = 0;
		const start = performance.now();
		await run(hackkit, index);
		times.push(performance.now() - start);
	}
	const median = times.sort((a, b) => a - b)[Math.floor(times.length / 2)];
	results.push({
		operation,
		statements,
		samples,
		medianMs: Number(median.toFixed(2)),
	});
}

try {
	await runtime.orm.schema.create();
	await populate();
	const actor = { actorAuthId: "user-0" };
	await measure("All user records", (kit) => kit.admin.listUsers(actor));
	await measure("First user page", (kit) => kit.admin.listUsersPage(actor));
	await measure("Full overview", (kit) => kit.admin.getOverview(actor));
	await measure("Dashboard", (kit) =>
		kit.admin.getOverview({ ...actor, recentUsers: "summary" }),
	);
	await measure("RSVP summary", (kit) => kit.rsvp.getSummary());
	await measure("Save three settings", (kit, iteration) =>
		kit.settings.setMany({
			...actor,
			values: [
				{ key: CoreSetting.RsvpOpen, value: true },
				{ key: CoreSetting.RequireApproval, value: true },
				{ key: CoreSetting.RsvpLimit, value: size + iteration },
			],
		}),
	);
	await measure(
		"Remove first waitlisted",
		(kit) => kit.rsvp.cancel({ ...actor, targetAuthId: "user-2" }),
		1,
	);
	console.log(
		`In-memory SQLite with ${size} users. Statement counts include transaction control.`,
	);
	console.table(results);
} finally {
	await runtime.orm.close();
}
