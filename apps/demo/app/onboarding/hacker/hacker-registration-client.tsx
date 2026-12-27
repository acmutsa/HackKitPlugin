"use client";

import {
	HackerRegistrationForm,
	type HackerRegistrationFormProps,
	uploadResumeFile,
} from "@hackkit/ui";
import type { User } from "@hackkit/core";
import type { HackerRegistrationOptions } from "@hackkit/config";

export function HackerRegistrationClient({
	currentUser,
	defaultValues,
	registrationOptions,
	successRedirectTo = "/dashboard",
}: {
	currentUser: User;
	defaultValues?: HackerRegistrationFormProps["defaultValues"];
	registrationOptions?: HackerRegistrationOptions;
	successRedirectTo?: string;
}) {
	return (
		<HackerRegistrationForm
			currentUser={currentUser}
			defaultValues={defaultValues}
			sessionStorageKey={`web:onboarding:${currentUser.id}:hacker`}
			successRedirectTo={successRedirectTo}
			schoolOptions={registrationOptions?.schools}
			majorOptions={registrationOptions?.majors}
			levelOfStudyOptions={registrationOptions?.levelsOfStudy}
			softwareExperienceOptions={registrationOptions?.softwareExperience}
			heardFromOptions={registrationOptions?.heardFrom}
			uploadResume={uploadResumeFile}
		/>
	);
}
