import { EventAdminForm } from "@hackkit/ui";
import { CorePermission } from "@hackkit/core";
import { getHackkit, getPageGuards } from "@/lib/runtime";

export const dynamic = "force-dynamic";

export default async function NewEventPage() {
	const pageGuards = await getPageGuards();
	await pageGuards.requirePermission(CorePermission.EventsCreate);
	const hackkit = await getHackkit();
	const start = new Date();
	start.setUTCSeconds(0, 0);

	return (
		<main className="min-h-screen px-6 py-10">
			<div className="mx-auto max-w-3xl space-y-6">
				<h1 className="text-3xl font-bold tracking-tight">New event</h1>
				<EventAdminForm
					eventTypes={hackkit.events.options}
					defaultValues={{
						startTime: start.toISOString(),
						endTime: new Date(
							start.getTime() + 60 * 60 * 1000,
						).toISOString(),
					}}
					submitLabel="Create event"
				/>
			</div>
		</main>
	);
}
