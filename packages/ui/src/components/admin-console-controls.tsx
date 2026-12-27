"use client";
import type { ApiResult } from "@hackkit/core/client";
import { showHackkitError } from "../http-error";

import * as React from "react";
import type {
	AdminUserRecord,
	PermissionKey,
	Role,
} from "@hackkit/core/client";
import { CorePermission } from "@hackkit/core/client";
import { toast } from "sonner";
import { useHackKitUI } from "../provider";
import { Button } from "./ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "./ui/card";
import { Checkbox } from "./ui/checkbox";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "./ui/select";
import { Textarea } from "./ui/textarea";

function useAdminAction() {
	const { navigation } = useHackKitUI();
	const [busy, setBusy] = React.useState(false);

	async function run<T>(
		task: () => Promise<ApiResult<T>>,
		successMessage: string,
	) {
		if (busy) return false;
		setBusy(true);
		try {
			const result = await task();
			if (result.error) {
				showHackkitError(result.error);
				return false;
			}
			toast.success(successMessage);
			navigation.refresh();
			return true;
		} finally {
			setBusy(false);
		}
	}
	return { busy, run };
}

const permissionValues = Object.values(CorePermission);

export function AdminUserActions({
	record,
	roles,
	showEventOperations = true,
}: {
	record: AdminUserRecord;
	roles: Role[];
	showEventOperations?: boolean;
}) {
	const { client } = useHackKitUI();
	const { busy, run } = useAdminAction();
	const eligibleForRsvp = Boolean(record.hacker && record.user.isApproved);
	const [roleId, setRoleId] = React.useState(record.user.roleId ?? "");
	const [banReason, setBanReason] = React.useState(record.ban?.reason ?? "");

	return (
		<Card className="h-fit">
			<CardHeader>
				<CardTitle>Admin Actions</CardTitle>
				<CardDescription>
					Approval, suspension, and role controls.
				</CardDescription>
			</CardHeader>
			<CardContent className="space-y-6">
				<div className="space-y-2">
					<Label>Approval</Label>
					<Button
						type="button"
						variant={record.user.isApproved ? "outline" : "default"}
						disabled={busy}
						onClick={() =>
							run(
								() =>
									client("@post/users/approve", {
										body: {
											targetAuthId: record.user.id,
											approved: !record.user.isApproved,
										},
									}),
								record.user.isApproved
									? "Approval removed."
									: "User approved.",
							)
						}
					>
						{record.user.isApproved
							? "Unapprove User"
							: "Approve User"}
					</Button>
				</div>

				<div className="space-y-2">
					<Label htmlFor="admin-role">Role</Label>
					<div className="flex gap-2">
						<Select
							disabled={busy}
							value={roleId}
							onValueChange={setRoleId}
						>
							<SelectTrigger id="admin-role">
								<SelectValue placeholder="Select role" />
							</SelectTrigger>
							<SelectContent>
								{roles.map((role) => (
									<SelectItem key={role.id} value={role.id}>
										{role.name}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
						<Button
							type="button"
							disabled={
								!roleId || busy || roleId === record.user.roleId
							}
							onClick={() =>
								run(
									() =>
										client("@post/roles/assign", {
											body: {
												targetAuthId: record.user.id,
												roleId,
											},
										}),
									"Role assigned.",
								)
							}
						>
							Assign
						</Button>
					</div>
				</div>

				<div className="space-y-2">
					<Label htmlFor="ban-reason">Suspension</Label>
					{record.ban ? (
						<div className="space-y-3">
							<p className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm">
								{record.ban.reason || "This user is suspended."}
							</p>
							<Button
								type="button"
								variant="outline"
								disabled={busy}
								onClick={() =>
									run(
										() =>
											client("@post/users/unban", {
												body: {
													targetAuthId:
														record.user.id,
												},
											}),
										"User reinstated.",
									)
								}
							>
								Reinstate User
							</Button>
						</div>
					) : (
						<div className="space-y-3">
							<Textarea
								id="ban-reason"
								disabled={busy}
								value={banReason}
								onChange={(event) =>
									setBanReason(event.currentTarget.value)
								}
								placeholder="Reason visible to admins"
							/>
							<Button
								type="button"
								variant="outline"
								disabled={busy}
								onClick={() =>
									run(
										() =>
											client("@post/users/ban", {
												body: {
													targetAuthId:
														record.user.id,
													reason:
														banReason.trim() ||
														undefined,
												},
											}),
										"User suspended.",
									)
								}
							>
								Suspend User
							</Button>
						</div>
					)}
				</div>

				{showEventOperations ? (
					<div className="space-y-2">
						<Label>RSVP</Label>
						<p className="text-sm text-muted-foreground">
							Current status: {formatRsvpStatus(record.rsvp)}
						</p>
						<div className="flex flex-wrap gap-2">
							<Button
								type="button"
								variant="outline"
								disabled={
									busy ||
									!eligibleForRsvp ||
									record.rsvp?.status === "confirmed"
								}
								onClick={() =>
									run(
										() =>
											client("@post/rsvp/set-status", {
												body: {
													targetAuthId:
														record.user.id,
													status: "confirmed",
												},
											}),
										"RSVP marked confirmed.",
									)
								}
							>
								Confirm
							</Button>
							<Button
								type="button"
								variant="outline"
								disabled={
									busy ||
									!eligibleForRsvp ||
									record.rsvp?.status === "waitlisted"
								}
								onClick={() =>
									run(
										() =>
											client("@post/rsvp/set-status", {
												body: {
													targetAuthId:
														record.user.id,
													status: "waitlisted",
												},
											}),
										"RSVP moved to waitlist.",
									)
								}
							>
								Waitlist
							</Button>
							<Button
								type="button"
								variant="outline"
								disabled={
									busy ||
									!eligibleForRsvp ||
									record.rsvp?.status !== "waitlisted"
								}
								onClick={() =>
									run(
										() =>
											client("@post/rsvp/promote", {
												body: {
													targetAuthId:
														record.user.id,
												},
											}),
										"Waitlisted RSVP promoted.",
									)
								}
							>
								Promote
							</Button>
							<Button
								type="button"
								variant="outline"
								disabled={
									busy ||
									record.rsvp?.status === "cancelled" ||
									!record.rsvp
								}
								onClick={() =>
									run(
										() =>
											client("@post/rsvp/cancel", {
												body: {
													targetAuthId:
														record.user.id,
												},
											}),
										"RSVP cancelled.",
									)
								}
							>
								Cancel
							</Button>
						</div>
					</div>
				) : null}
			</CardContent>
		</Card>
	);
}

function formatRsvpStatus(record: AdminUserRecord["rsvp"]): string {
	if (!record) return "No RSVP";
	if (record.status === "waitlisted" && record.waitlistPosition) {
		return `Waitlisted #${record.waitlistPosition}`;
	}
	return record.status[0].toUpperCase() + record.status.slice(1);
}

export function AdminRoleManager({
	roles,
	permissions = permissionValues,
}: {
	roles: Role[];
	permissions?: readonly PermissionKey[];
}) {
	const action = useAdminAction();
	const nextPosition = roles.reduce(
		(next, role) => Math.max(next, role.position + 1),
		1,
	);
	return (
		<div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
			<div className="space-y-4">
				{roles.map((role) => (
					<RoleForm
						key={role.id}
						role={role}
						permissions={permissions}
						action={action}
					/>
				))}
			</div>
			<RoleForm
				permissions={permissions}
				action={action}
				initialPosition={nextPosition}
			/>
		</div>
	);
}

function RoleForm({
	role,
	permissions,
	action: { busy, run },
	initialPosition = 1,
}: {
	role?: Role;
	permissions: readonly PermissionKey[];
	action: ReturnType<typeof useAdminAction>;
	initialPosition?: number;
}) {
	const { client } = useHackKitUI();
	const id = React.useId();
	const [name, setName] = React.useState(role?.name ?? "");
	const [position, setPosition] = React.useState(
		String(role?.position ?? initialPosition),
	);
	const [color, setColor] = React.useState(role?.color ?? "");
	const [selected, setSelected] = React.useState<PermissionKey[]>(
		role?.permissions ?? [],
	);

	async function save(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const fields = {
			name: name.trim(),
			position: Number(position),
			permissions: selected,
		};
		if (role) {
			await run(
				() =>
					client("@post/roles/update", {
						body: {
							...fields,
							roleId: role.id,
							color: color.trim() || null,
						},
					}),
				"Role updated.",
			);
			return;
		}
		const created = await run(
			() =>
				client("@post/roles/create", {
					body: { ...fields, color: color.trim() || undefined },
				}),
			"Role created.",
		);
		if (!created) return;
		setName("");
		setPosition(String(Math.max(initialPosition, fields.position + 1)));
		setColor("");
		setSelected([]);
	}

	function remove(role: Role) {
		if (!window.confirm(`Delete ${role.name}?`)) return;
		return run(
			() => client("@post/roles/delete", { body: { roleId: role.id } }),
			"Role deleted.",
		);
	}

	return (
		<Card className="h-fit min-w-0">
			<CardHeader className="flex-row items-start justify-between gap-4 space-y-0">
				<div className="min-w-0">
					<CardTitle className="break-words">
						{role?.name ?? "Create Role"}
					</CardTitle>
					<CardDescription>
						{role
							? `Position ${role.position} · ${role.permissions.length} permissions`
							: "Add a role with explicit permissions."}
					</CardDescription>
				</div>
				{role && (
					<Button
						type="button"
						variant="outline"
						disabled={busy}
						onClick={() => remove(role)}
					>
						Delete
					</Button>
				)}
			</CardHeader>
			<CardContent>
				<form
					aria-label={role ? `Edit ${role.name}` : "Create Role"}
					onSubmit={save}
				>
					<fieldset disabled={busy} className="min-w-0 space-y-4">
						<div className="space-y-2">
							<Label htmlFor={id + "-name"}>Name</Label>
							<Input
								id={id + "-name"}
								value={name}
								onChange={(event) =>
									setName(event.currentTarget.value)
								}
								maxLength={50}
								required
							/>
						</div>
						<div className="grid grid-cols-2 gap-3">
							<div className="space-y-2">
								<Label htmlFor={id + "-position"}>
									Position
								</Label>
								<Input
									id={id + "-position"}
									type="number"
									min={0}
									value={position}
									onChange={(event) =>
										setPosition(event.currentTarget.value)
									}
									required
								/>
							</div>
							<div className="space-y-2">
								<Label htmlFor={id + "-color"}>Color</Label>
								<Input
									id={id + "-color"}
									value={color}
									onChange={(event) =>
										setColor(event.currentTarget.value)
									}
									placeholder="#2563eb"
								/>
							</div>
						</div>
						<fieldset className="min-w-0 space-y-2">
							<legend className="text-sm font-medium">
								Permissions
							</legend>
							<div className="max-h-80 space-y-2 overflow-auto rounded-md border p-3">
								{permissions.map((permission) => (
									<label
										key={permission}
										className="flex items-center gap-2 text-sm"
									>
										<Checkbox
											checked={selected.includes(
												permission,
											)}
											onCheckedChange={(checked) =>
												setSelected((previous) =>
													checked === true
														? [
																...previous,
																permission,
															]
														: previous.filter(
																(key) =>
																	key !==
																	permission,
															),
												)
											}
										/>
										<span className="break-all font-mono">
											{permission}
										</span>
									</label>
								))}
							</div>
						</fieldset>
						<Button type="submit" disabled={busy || !name.trim()}>
							{role ? "Update Role" : "Create Role"}
						</Button>
					</fieldset>
				</form>
			</CardContent>
		</Card>
	);
}
