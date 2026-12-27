"use client";

import type {
	AdminOverviewSummary,
	AdminUserRecord,
	AdminUserSummary,
	AdminUserPage,
	PermissionKey,
	Role,
} from "@hackkit/core/client";
import { LocalDateTime } from "./local-date-time";
import { BadgeText } from "../lib/admin-console";
import { useHackKitNavigation } from "../provider";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "./ui/card";
import { Input } from "./ui/input";
import { Button } from "./ui/button";
import { AdminUserActions, AdminRoleManager } from "./admin-console-controls";

export type AdminOverviewPanelProps = {
	overview: AdminOverviewSummary;
	showEventOperations?: boolean;
};

export function AdminOverviewPanel({
	overview,
	showEventOperations = true,
}: AdminOverviewPanelProps) {
	const { Link, routes } = useHackKitNavigation();
	const maxSignups = Math.max(
		1,
		...overview.recentSignups.map((day) => day.count),
	);
	const stats = [
		["Registrations", overview.totalUsers],
		["Hackers", overview.totalHackers],
		["Approved", overview.approvedUsers],
		["Pending Approval", overview.pendingApprovalUsers],
		["Suspended", overview.bannedUsers],
		...(showEventOperations
			? ([
					["Check-ins", overview.checkedInUsers],
					["RSVPs", overview.confirmedRsvps],
					["Waitlist", overview.waitlistedRsvps],
				] as const)
			: []),
	] as const;

	return (
		<div className="space-y-6">
			<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
				{stats.map(([label, value]) => (
					<Card key={label}>
						<CardHeader className="pb-2">
							<CardTitle className="text-sm font-medium">
								{label}
							</CardTitle>
						</CardHeader>
						<CardContent>
							<div className="text-3xl font-bold">{value}</div>
						</CardContent>
					</Card>
				))}
			</div>

			<div className="grid gap-4 lg:grid-cols-[1fr_24rem]">
				<Card>
					<CardHeader>
						<CardTitle>Recent Signups</CardTitle>
						<CardDescription>
							New accounts over the last seven days (UTC).
						</CardDescription>
					</CardHeader>
					<CardContent>
						<div className="space-y-3">
							{overview.recentSignups.map((item) => (
								<div
									key={item.date}
									className="grid grid-cols-[7rem_1fr_auto] items-center gap-3 text-sm"
								>
									<span className="font-mono text-muted-foreground">
										{item.date}
									</span>
									<div className="h-2 overflow-hidden rounded-full bg-muted">
										<div
											className="h-full rounded-full bg-primary"
											style={{
												width: `${(item.count / maxSignups) * 100}%`,
											}}
										/>
									</div>
									<span className="font-medium">
										{item.count}
									</span>
								</div>
							))}
						</div>
					</CardContent>
				</Card>

				<Card>
					<CardHeader>
						<CardTitle>Recent Users</CardTitle>
						<CardDescription>
							Newest account records.
						</CardDescription>
					</CardHeader>
					<CardContent className="space-y-3">
						{overview.recentUsers.map((record) => (
							<Link
								key={record.user.id}
								href={routes.admin.userDetail(record.user.id)}
								className="block break-words rounded-md border p-3 hover:bg-muted"
							>
								<div className="font-medium">
									{record.user.name}
								</div>
								<div className="text-sm text-muted-foreground">
									{record.user.email}
								</div>
							</Link>
						))}
					</CardContent>
				</Card>
			</div>
		</div>
	);
}

function userPageHref(page: number, query: string) {
	const params = new URLSearchParams({ page: String(page) });
	if (query) params.set("q", query);
	return `?${params}`;
}

export type AdminUsersTableProps = {
	users: AdminUserSummary[];
	pagination?: Omit<AdminUserPage, "users">;
	exportHref?: string;
	showEventOperations?: boolean;
};

export function AdminUsersTable({
	users,
	pagination,
	exportHref,
	showEventOperations = true,
}: AdminUsersTableProps) {
	const { Link, routes } = useHackKitNavigation();

	return (
		<div className="space-y-4">
			<div className="flex flex-wrap items-center justify-between gap-4">
				{pagination && (
					<form
						role="search"
						className="flex flex-wrap items-center gap-2"
					>
						<Input
							key={pagination.query}
							className="min-w-40 flex-1 sm:min-w-64"
							type="search"
							name="q"
							aria-label="Search users"
							placeholder="Name, email, or HackTag"
							maxLength={255}
							defaultValue={pagination.query}
						/>
						<Button type="submit">Search</Button>
						{pagination.query && (
							<Link href="?page=1" className="text-sm underline">
								Clear
							</Link>
						)}
					</form>
				)}
				<p className="text-sm text-muted-foreground">
					{pagination?.query ? "Matching users" : "Total users"}:{" "}
					{pagination?.total ?? users.length}
				</p>
				{exportHref ? (
					<Button asChild variant="outline">
						<a href={exportHref}>Export all users (CSV)</a>
					</Button>
				) : null}
			</div>
			<div className="overflow-x-auto rounded-lg border">
				<table className="w-full text-sm">
					<thead className="bg-muted text-left">
						<tr>
							<th className="px-4 py-3 font-medium">User</th>
							<th className="px-4 py-3 font-medium">Role</th>
							<th className="px-4 py-3 font-medium">Status</th>
							{showEventOperations ? (
								<th className="px-4 py-3 font-medium">RSVP</th>
							) : null}
							<th className="px-4 py-3 font-medium">
								Registered
							</th>
							{showEventOperations ? (
								<th className="px-4 py-3 font-medium">
									Check-in
								</th>
							) : null}
						</tr>
					</thead>
					<tbody>
						{users.length === 0 && (
							<tr>
								<td
									colSpan={showEventOperations ? 6 : 4}
									className="p-6 text-center text-sm text-muted-foreground"
								>
									{pagination?.query
										? "No users match your search."
										: "No users have registered yet."}
								</td>
							</tr>
						)}
						{users.map((record) => (
							<tr key={record.user.id} className="border-t">
								<td className="px-4 py-3">
									<Link
										href={routes.admin.userDetail(
											record.user.id,
										)}
										className="font-medium hover:underline"
									>
										{record.user.name}
									</Link>
									<div className="text-muted-foreground">
										{record.user.email}
									</div>
									{record.user.hackTag ? (
										<div className="font-mono text-xs text-muted-foreground">
											@{record.user.hackTag}
										</div>
									) : null}
								</td>
								<td className="px-4 py-3">
									{record.role?.name ?? "No role"}
								</td>
								<td className="px-4 py-3">
									<div className="flex flex-wrap gap-2">
										<BadgeText
											tone={
												record.user.isApproved
													? "success"
													: "muted"
											}
										>
											{record.user.isApproved
												? "Approved"
												: "Pending"}
										</BadgeText>
										{record.ban ? (
											<BadgeText tone="danger">
												Suspended
											</BadgeText>
										) : null}
										{record.hacker ? (
											<BadgeText tone="info">
												Hacker
											</BadgeText>
										) : null}
									</div>
								</td>
								{showEventOperations ? (
									<td className="px-4 py-3">
										{formatRsvpStatus(record.rsvp)}
									</td>
								) : null}
								<td className="px-4 py-3">
									{
										<LocalDateTime
											value={record.user.createdAt}
										/>
									}
								</td>
								{showEventOperations ? (
									<td className="px-4 py-3">
										{record.user.checkedInAt ? (
											<LocalDateTime
												value={record.user.checkedInAt}
											/>
										) : (
											"Not checked in"
										)}
									</td>
								) : null}
							</tr>
						))}
					</tbody>
				</table>
			</div>
			{pagination && pagination.pages > 1 && (
				<nav
					aria-label="User pages"
					className="flex items-center justify-center gap-4 text-sm"
				>
					{pagination.page > 1 && (
						<Link
							className="underline"
							href={userPageHref(
								pagination.page - 1,
								pagination.query,
							)}
						>
							Previous
						</Link>
					)}
					<span>
						Page {pagination.page} of {pagination.pages}
					</span>
					{pagination.page < pagination.pages && (
						<Link
							className="underline"
							href={userPageHref(
								pagination.page + 1,
								pagination.query,
							)}
						>
							Next
						</Link>
					)}
				</nav>
			)}
		</div>
	);
}

export type AdminUserDetailProps = {
	record: AdminUserRecord;
	roles: Role[];
	showEventOperations?: boolean;
};

export function AdminUserDetail({
	record,
	roles,
	showEventOperations = true,
}: AdminUserDetailProps) {
	return (
		<div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
			<div className="space-y-6">
				<Card>
					<CardHeader>
						<CardTitle>{record.user.name}</CardTitle>
						<CardDescription>{record.user.email}</CardDescription>
					</CardHeader>
					<CardContent className="grid gap-4 sm:grid-cols-2">
						<Detail label="User ID" value={record.user.id} />
						<Detail
							label="HackTag"
							value={
								record.user.hackTag
									? `@${record.user.hackTag}`
									: "Not claimed"
							}
						/>
						<Detail
							label="Role"
							value={record.role?.name ?? "No role"}
						/>
						<Detail
							label="Joined"
							value={
								<LocalDateTime value={record.user.createdAt} />
							}
						/>
						<Detail
							label="Approval"
							value={
								record.user.isApproved ? "Approved" : "Pending"
							}
						/>
						{showEventOperations ? (
							<>
								<Detail
									label="RSVP"
									value={formatRsvpStatus(record.rsvp)}
								/>
								<Detail
									label="Check-in"
									value={
										record.user.checkedInAt ? (
											<LocalDateTime
												value={record.user.checkedInAt}
											/>
										) : (
											"Not checked in"
										)
									}
								/>
							</>
						) : null}
					</CardContent>
				</Card>

				<Card>
					<CardHeader>
						<CardTitle>Hacker Registration</CardTitle>
						<CardDescription>
							Competition registration fields.
						</CardDescription>
					</CardHeader>
					<CardContent className="grid gap-4 sm:grid-cols-2">
						<Detail
							label="University"
							value={
								record.hacker?.university ?? "Not registered"
							}
						/>
						<Detail
							label="Major"
							value={record.hacker?.major ?? ""}
						/>
						<Detail
							label="Level of Study"
							value={record.hacker?.levelOfStudy ?? ""}
						/>
						<Detail
							label="Hackathons Attended"
							value={
								record.hacker
									? String(record.hacker.hackathonsAttended)
									: ""
							}
						/>
						<Detail
							label="Experience"
							value={record.hacker?.softwareExperience ?? ""}
						/>
						<Detail
							label="Group"
							value={record.hacker?.group ?? ""}
						/>
						<Detail
							label="Resume"
							value={record.hacker?.resumeUrl ?? ""}
						/>
					</CardContent>
				</Card>

				<Card>
					<CardHeader>
						<CardTitle>User Data</CardTitle>
						<CardDescription>
							Participant account and event data.
						</CardDescription>
					</CardHeader>
					<CardContent className="grid gap-4 sm:grid-cols-2">
						<Detail
							label="Age"
							value={
								record.userData
									? String(record.userData.age)
									: "Not completed"
							}
						/>
						<Detail
							label="Shirt Size"
							value={record.userData?.shirtSize ?? ""}
						/>
						<Detail
							label="Dietary Restrictions"
							value={
								record.userData?.dietaryRestrictions.join(
									", ",
								) ?? ""
							}
						/>
						<Detail
							label="Phone"
							value={record.userData?.phoneNumber ?? ""}
						/>
						<Detail
							label="Country"
							value={record.userData?.countryOfResidence ?? ""}
						/>
						<Detail
							label="Emailable"
							value={
								record.userData
									? String(record.userData.isEmailable)
									: ""
							}
						/>
					</CardContent>
				</Card>
			</div>

			<AdminUserActions
				record={record}
				roles={roles}
				showEventOperations={showEventOperations}
			/>
		</div>
	);
}

export type AdminRolesPanelProps = {
	roles: Role[];
	permissions: readonly PermissionKey[];
};

export function AdminRolesPanel(props: AdminRolesPanelProps) {
	return <AdminRoleManager {...props} />;
}

function Detail({ label, value }: { label: string; value?: React.ReactNode }) {
	return (
		<div className="space-y-1">
			<div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
				{label}
			</div>
			<div className="break-words text-sm">{value || "None"}</div>
		</div>
	);
}

function formatRsvpStatus(record: AdminUserSummary["rsvp"]): string {
	if (!record) return "No RSVP";
	if (record.status === "waitlisted" && record.waitlistPosition) {
		return `Waitlisted #${record.waitlistPosition}`;
	}
	return record.status[0].toUpperCase() + record.status.slice(1);
}
