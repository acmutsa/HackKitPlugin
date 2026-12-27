"use client";
import { showHackkitError } from "../http-error";

import * as React from "react";
import { registerHackerSchema, type User } from "@hackkit/core/client";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { useHackKitUI } from "../provider";
import type { HackerRegistrationFormValues } from "../types";
import { cn } from "../lib/cn";
import {
	usePersistedFormState,
	type FormDraftOptions,
} from "../lib/use-persisted-form-state";
import { Button } from "./ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "./ui/card";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { FieldError, SelectField } from "./form-fields";

const hackerRegistrationFormSchema = registerHackerSchema.omit({
	userId: true,
	group: true,
});

export type HackerRegistrationFormProps = FormDraftOptions & {
	currentUser: User;
	defaultValues?: Partial<HackerRegistrationFormValues>;
	successRedirectTo?: string;
	className?: string;
	schoolOptions?: readonly { value: string; label: string }[];
	majorOptions?: readonly { value: string; label: string }[];
	levelOfStudyOptions?: readonly { value: string; label: string }[];
	softwareExperienceOptions?: readonly { value: string; label: string }[];
	heardFromOptions?: readonly { value: string; label: string }[];
	uploadResume?: (file: File) => Promise<string>;
};

const DEFAULT_LEVEL_OF_STUDY = [
	{ value: "high_school", label: "High school" },
	{ value: "undergraduate", label: "Undergraduate" },
	{ value: "graduate", label: "Graduate" },
	{ value: "bootcamp", label: "Bootcamp" },
	{ value: "other", label: "Other" },
];

const DEFAULT_SOFTWARE_EXPERIENCE = [
	{ value: "beginner", label: "Beginner" },
	{ value: "intermediate", label: "Intermediate" },
	{ value: "advanced", label: "Advanced" },
];

export function HackerRegistrationForm({
	currentUser,
	defaultValues,
	successRedirectTo,
	className,
	schoolOptions,
	majorOptions,
	levelOfStudyOptions = DEFAULT_LEVEL_OF_STUDY,
	softwareExperienceOptions = DEFAULT_SOFTWARE_EXPERIENCE,
	heardFromOptions,
	uploadResume,
	...draft
}: HackerRegistrationFormProps) {
	const { client, navigation } = useHackKitUI();
	const redirectTo = successRedirectTo ?? navigation.routes.dashboard;
	const [resumeFile, setResumeFile] = React.useState<File | null>(null);
	const form = useForm<HackerRegistrationFormValues>({
		resolver: zodResolver(hackerRegistrationFormSchema),
		defaultValues: {
			university: "",
			major: "",
			schoolId: "",
			levelOfStudy: "",
			hackathonsAttended: 0,
			softwareExperience: "",
			heardFrom: "",
			githubUrl: "",
			linkedInUrl: "",
			personalWebsiteUrl: "",
			resumeUrl: undefined,
			...defaultValues,
		},
	});
	const clearPersistedState = usePersistedFormState(form, draft);

	async function onSubmit(values: HackerRegistrationFormValues) {
		let resumeUrl = values.resumeUrl;
		if (resumeFile && uploadResume) {
			try {
				resumeUrl = await uploadResume(resumeFile);
			} catch (error) {
				toast.error(
					error instanceof Error
						? error.message
						: "Could not upload resume.",
				);
				return;
			}
		}

		let result;
		try {
			result = await client("@post/hackers/register", {
				body: {
					...values,
					resumeUrl: resumeUrl || undefined,
				},
			});
		} catch {
			toast.error(
				"Could not complete registration. Your details are still available; please retry.",
			);
			return;
		}
		if (result.error) {
			showHackkitError(result.error);
			return;
		}

		clearPersistedState();
		toast.success("Hacker registration complete.");
		navigation.push(redirectTo);
		navigation.refresh();
	}

	return (
		<Card className={cn("w-full max-w-3xl", className)}>
			<CardHeader>
				<CardTitle>Hacker Registration</CardTitle>
				<CardDescription>
					Competitor details for {currentUser.name}
					{currentUser.hackTag ? ` (@${currentUser.hackTag})` : ""}.
				</CardDescription>
			</CardHeader>
			<CardContent>
				<form
					className="space-y-6"
					onSubmit={form.handleSubmit(onSubmit)}
				>
					<div className="grid gap-4 md:grid-cols-2">
						{schoolOptions ? (
							<SelectField
								control={form.control}
								name="university"
								label="University"
								placeholder="Select school"
								options={schoolOptions}
							/>
						) : (
							<div className="space-y-2">
								<Label htmlFor="university">University</Label>
								<Input
									id="university"
									{...form.register("university")}
								/>
								<FieldError
									message={
										form.formState.errors.university
											?.message
									}
								/>
							</div>
						)}
						{majorOptions ? (
							<SelectField
								control={form.control}
								name="major"
								label="Major"
								placeholder="Select major"
								options={majorOptions}
							/>
						) : (
							<div className="space-y-2">
								<Label htmlFor="major">Major</Label>
								<Input id="major" {...form.register("major")} />
								<FieldError
									message={
										form.formState.errors.major?.message
									}
								/>
							</div>
						)}
						<div className="space-y-2">
							<Label htmlFor="schoolId">School ID</Label>
							<Input
								id="schoolId"
								{...form.register("schoolId")}
							/>
							<FieldError
								message={
									form.formState.errors.schoolId?.message
								}
							/>
						</div>
						<SelectField
							control={form.control}
							name="levelOfStudy"
							label="Level of study"
							placeholder="Select level"
							options={levelOfStudyOptions}
						/>
						<div className="space-y-2">
							<Label htmlFor="hackathonsAttended">
								Hackathons attended
							</Label>
							<Input
								id="hackathonsAttended"
								type="number"
								min={0}
								{...form.register("hackathonsAttended", {
									valueAsNumber: true,
								})}
							/>
							<FieldError
								message={
									form.formState.errors.hackathonsAttended
										?.message
								}
							/>
						</div>
						<SelectField
							control={form.control}
							name="softwareExperience"
							label="Software experience"
							placeholder="Select experience"
							options={softwareExperienceOptions}
						/>
					</div>

					<div className="grid gap-4 md:grid-cols-2">
						{heardFromOptions ? (
							<SelectField
								control={form.control}
								name="heardFrom"
								label="How did you hear about us?"
								placeholder="Select source"
								options={heardFromOptions}
							/>
						) : (
							<div className="space-y-2">
								<Label htmlFor="heardFrom">
									How did you hear about us?
								</Label>
								<Input
									id="heardFrom"
									{...form.register("heardFrom")}
								/>
							</div>
						)}
						<div className="space-y-2">
							<Label htmlFor="githubUrl">GitHub URL</Label>
							<Input
								id="githubUrl"
								{...form.register("githubUrl")}
							/>
							<FieldError
								message={
									form.formState.errors.githubUrl?.message
								}
							/>
						</div>
						<div className="space-y-2">
							<Label htmlFor="linkedInUrl">LinkedIn URL</Label>
							<Input
								id="linkedInUrl"
								{...form.register("linkedInUrl")}
							/>
							<FieldError
								message={
									form.formState.errors.linkedInUrl?.message
								}
							/>
						</div>
						<div className="space-y-2">
							<Label htmlFor="personalWebsiteUrl">
								Website URL
							</Label>
							<Input
								id="personalWebsiteUrl"
								{...form.register("personalWebsiteUrl")}
							/>
							<FieldError
								message={
									form.formState.errors.personalWebsiteUrl
										?.message
								}
							/>
						</div>
					</div>

					{uploadResume ? (
						<div className="space-y-2">
							<Label htmlFor="resume">
								Resume (optional, PDF)
							</Label>
							<Input
								id="resume"
								type="file"
								accept="application/pdf,.pdf"
								onChange={(event) => {
									const file =
										event.target.files?.[0] ?? null;
									setResumeFile(file);
								}}
							/>
							<p className="text-sm text-muted-foreground">
								You can skip resume upload and submit without
								one.
							</p>
						</div>
					) : null}

					<Button
						type="submit"
						disabled={form.formState.isSubmitting}
					>
						{form.formState.isSubmitting
							? "Submitting..."
							: "Complete registration"}
					</Button>
				</form>
			</CardContent>
		</Card>
	);
}
