import { AdminUsersTable } from "@hackkit/ui";
import { getRuntime } from "@/lib/runtime";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage({
	searchParams,
}: {
	searchParams: Promise<{ page?: string; q?: string }>;
}) {
	const { page, q } = await searchParams;
	const runtime = await getRuntime();
	const actorAuthId = await runtime.getAuthId();
	const { users, ...pagination } = await runtime.hackkit.admin.listUsersPage({
		actorAuthId,
		page: Number(page),
		query: typeof q === "string" ? q : undefined,
	});

	return (
		<main className="space-y-6">
			<div>
				<h1 className="text-3xl font-bold tracking-tight">Users</h1>
				<p className="text-muted-foreground">
					Review registrations, approvals, roles, and suspensions.
				</p>
			</div>
			<AdminUsersTable
				users={users}
				pagination={pagination}
				exportHref="/api/admin/export"
				showEventOperations={false}
			/>
		</main>
	);
}
