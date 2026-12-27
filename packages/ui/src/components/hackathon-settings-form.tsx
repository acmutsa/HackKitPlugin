"use client";
import { showHackkitError } from "../http-error";

import * as React from "react";
import { toast } from "sonner";
import { cn } from "../lib/cn";
import { useHackKitUI } from "../provider";
import type { HackathonSettingsFormProps } from "../types";
import type {
	ResolvedHackathonSetting as DomainSetting,
	Wire,
	SettingKey,
} from "@hackkit/core/client";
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

type ResolvedHackathonSetting = DomainSetting | Wire<DomainSetting>;

type FormValue = boolean | string;
type FormState = Record<string, FormValue>;

function toFormState(settings: readonly ResolvedHackathonSetting[]): FormState {
	return Object.fromEntries(
		settings.map((setting) => [
			setting.key,
			setting.type === "number"
				? String(setting.value)
				: Boolean(setting.value),
		]),
	) as FormState;
}

function groupSettings(settings: readonly ResolvedHackathonSetting[]) {
	const groups = new Map<string, ResolvedHackathonSetting[]>();
	for (const setting of settings) {
		const category = setting.category ?? "General";
		const group = groups.get(category);
		if (group) group.push(setting);
		else groups.set(category, [setting]);
	}
	return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
}

function parseNumberSetting(
	setting: ResolvedHackathonSetting,
	value: FormValue,
) {
	if (
		setting.type !== "number" ||
		typeof value !== "string" ||
		value.trim() === ""
	) {
		return null;
	}
	const parsed = Number(value);
	if (!Number.isFinite(parsed)) return null;
	if (setting.integer && !Number.isInteger(parsed)) return null;
	if (setting.min !== undefined && parsed < setting.min) return null;
	if (setting.max !== undefined && parsed > setting.max) return null;
	return parsed;
}

function toSettingPayloadValue(
	setting: ResolvedHackathonSetting,
	value: FormValue,
) {
	return setting.type === "number"
		? parseNumberSetting(setting, value)
		: value;
}

function LimitUsage({ used, value }: { used?: number; value: FormValue }) {
	if (used === undefined) return null;
	const limit = Number(value);
	const above = Number.isInteger(limit) && limit > 0 && used > limit;
	return (
		<p
			role="status"
			className={cn(
				"text-sm",
				above
					? "font-medium text-destructive"
					: "text-muted-foreground",
			)}
		>
			{above
				? `This limit is below the current count of ${used}. Existing entries will be kept.`
				: `Current count: ${used}`}
		</p>
	);
}

export function HackathonSettingsForm({
	settings,
	limitUsage,
	className,
}: HackathonSettingsFormProps) {
	const { client } = useHackKitUI();
	const [currentSettings, setCurrentSettings] =
		React.useState<ResolvedHackathonSetting[]>(settings);
	const [values, setValues] = React.useState<FormState>(() =>
		toFormState(settings),
	);
	const [isSaving, setIsSaving] = React.useState(false);
	const [resettingKey, setResettingKey] = React.useState<SettingKey | null>(
		null,
	);

	const defaults = React.useMemo(
		() => toFormState(currentSettings),
		[currentSettings],
	);
	const invalidNumberKeys = currentSettings
		.filter(
			(setting) =>
				setting.type === "number" &&
				parseNumberSetting(setting, values[setting.key]) === null,
		)
		.map((setting) => setting.key);
	const dirtyUpdates = currentSettings
		.map((setting) => ({
			key: setting.key,
			value: toSettingPayloadValue(setting, values[setting.key]),
			defaultValue: toSettingPayloadValue(setting, defaults[setting.key]),
		}))
		.filter(
			(
				update,
			): update is {
				key: SettingKey;
				value: boolean | number;
				defaultValue: boolean | number;
			} => update.value !== null && update.value !== update.defaultValue,
		);
	const busy = isSaving || resettingKey !== null;
	const hasDirty = dirtyUpdates.length > 0;
	const hasInvalidNumbers = invalidNumberKeys.length > 0;

	function updateSettingInState(updated: ResolvedHackathonSetting) {
		setCurrentSettings((existing) =>
			existing.map((setting) =>
				setting.key === updated.key ? updated : setting,
			),
		);
		setValues((existing) => ({
			...existing,
			[updated.key]:
				updated.type === "number"
					? String(updated.value)
					: Boolean(updated.value),
		}));
	}

	async function saveChanges() {
		if (busy || !hasDirty || hasInvalidNumbers) return;
		setIsSaving(true);
		const result = await client("@post/settings/set", {
			body: {
				values: dirtyUpdates.map((update) => ({
					key: update.key,
					value: update.value,
				})),
			},
		});
		setIsSaving(false);
		if (result.error) {
			showHackkitError(result.error);
			return;
		}
		const saved = new Map(
			result.data.map((setting) => [setting.key, setting]),
		);
		setCurrentSettings((existing) =>
			existing.map((setting) => saved.get(setting.key) ?? setting),
		);
		toast.success("Settings saved.");
	}

	async function resetSetting(setting: ResolvedHackathonSetting) {
		setResettingKey(setting.key);
		const result = await client("@post/settings/reset", {
			body: { key: setting.key },
		});
		setResettingKey(null);
		if (result.error) {
			showHackkitError(result.error);
			return;
		}
		updateSettingInState(result.data);
		toast.success(`${setting.label} reset to default.`);
	}

	return (
		<div className={cn("space-y-6", className)}>
			{groupSettings(currentSettings).map(
				([category, categorySettings]) => (
					<Card key={category}>
						<CardHeader>
							<CardTitle>{category}</CardTitle>
							<CardDescription>
								Manage {category.toLowerCase()} settings.
							</CardDescription>
						</CardHeader>
						<CardContent className="space-y-5">
							{categorySettings.map((setting) => (
								<div
									key={setting.key}
									className="grid gap-2 rounded-md border p-4 md:grid-cols-[1fr_auto] md:items-center"
								>
									<div className="space-y-1">
										<Label htmlFor={setting.key}>
											{setting.label}
										</Label>
										<p className="text-sm text-muted-foreground">
											{setting.description}
										</p>
										{setting.type === "number" &&
										setting.unit &&
										limitUsage?.[setting.key] ===
											undefined ? (
											<p className="text-xs text-muted-foreground">
												Unit: {setting.unit}
											</p>
										) : null}
										<LimitUsage
											used={limitUsage?.[setting.key]}
											value={values[setting.key]}
										/>
									</div>
									<div className="flex flex-wrap items-center gap-3">
										{setting.type === "boolean" ? (
											<Checkbox
												id={setting.key}
												checked={Boolean(
													values[setting.key],
												)}
												onCheckedChange={(checked) =>
													setValues((existing) => ({
														...existing,
														[setting.key]:
															checked === true,
													}))
												}
											/>
										) : (
											<Input
												id={setting.key}
												type="number"
												className="w-40"
												value={String(
													values[setting.key] ?? "",
												)}
												min={setting.min}
												max={setting.max}
												step={
													setting.integer
														? 1
														: undefined
												}
												onChange={(event) => {
													const value =
														event.currentTarget
															.value;
													setValues((existing) => ({
														...existing,
														[setting.key]: value,
													}));
												}}
											/>
										)}
										<Button
											type="button"
											variant="outline"
											disabled={busy || setting.isDefault}
											onClick={() =>
												resetSetting(setting)
											}
										>
											Reset
										</Button>
									</div>
								</div>
							))}
						</CardContent>
					</Card>
				),
			)}
			<div className="flex justify-end">
				<Button
					type="button"
					disabled={!hasDirty || hasInvalidNumbers || busy}
					onClick={saveChanges}
				>
					{isSaving ? "Saving..." : "Save Changes"}
				</Button>
			</div>
		</div>
	);
}
