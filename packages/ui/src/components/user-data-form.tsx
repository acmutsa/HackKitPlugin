"use client";
import { showHackkitError } from "../http-error";

import * as React from "react";
import {
	createCompleteUserDataSchema,
	type User,
	type UserDataOptions,
} from "@hackkit/core/client";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, type UseFormReturn } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { useHackKitUI } from "../provider";
import type { UserDataFormValues } from "../types";
import { cn } from "../lib/cn";
import { usePersistedFormState } from "../lib/use-persisted-form-state";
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
import { FieldError, SelectField } from "./form-fields";
import { Textarea } from "./ui/textarea";

export type { UserDataFormValues };

export type UserDataFormProps = {
	currentUser: User;
	userDataOptions: UserDataOptions;
	defaultValues?: Partial<UserDataFormValues> | null;
	localStorageKey?: string;
	successRedirectTo?: string;
	className?: string;
};

type FieldProps = {
	form: UseFormReturn<UserDataFormValues>;
	userDataOptions: UserDataOptions;
};

const emptyDefaults: UserDataFormValues = {
	age: 0,
	gender: "",
	race: "",
	ethnicity: "",
	shirtSize: "",
	dietaryRestrictions: [],
	accommodationNote: "",
	phoneNumber: "",
	countryOfResidence: undefined,
	hasAcceptedMLHCodeOfConduct: false,
	hasSharedDataWithMLH: false,
	isEmailable: false,
};

function createUserDataFormSchema(options: UserDataOptions) {
	const schema = createCompleteUserDataSchema(options);
	return schema.omit({ authId: true }).extend({
		dietaryRestrictions: schema.shape.dietaryRestrictions.removeDefault(),
		countryOfResidence: z.preprocess(
			(value: string | undefined) => (value === "" ? undefined : value),
			schema.shape.countryOfResidence,
		),
	});
}

export function UserDataFields({ form, userDataOptions }: FieldProps) {
	const dietaryRestrictions = form.watch("dietaryRestrictions") ?? [];

	return (
		<div className="space-y-6">
			<div className="grid gap-4 md:grid-cols-2">
				<div className="space-y-2">
					<Label htmlFor="age">Age</Label>
					<Input
						id="age"
						type="number"
						min={0}
						{...form.register("age", { valueAsNumber: true })}
					/>
					<FieldError message={form.formState.errors.age?.message} />
				</div>

				<SelectField
					control={form.control}
					name="gender"
					label="Gender"
					placeholder="Select gender"
					options={userDataOptions.gender}
				/>

				<SelectField
					control={form.control}
					name="race"
					label="Race"
					placeholder="Select race"
					options={userDataOptions.race}
				/>

				<SelectField
					control={form.control}
					name="ethnicity"
					label="Ethnicity"
					placeholder="Select ethnicity"
					options={userDataOptions.ethnicity}
				/>

				<SelectField
					control={form.control}
					name="shirtSize"
					label="Shirt size"
					placeholder="Select shirt size"
					options={userDataOptions.shirtSize}
				/>

				<SelectField
					control={form.control}
					name="countryOfResidence"
					label="Country of residence"
					placeholder="Select country"
					options={userDataOptions.countryOfResidence}
				/>
			</div>

			<div className="space-y-3">
				<div>
					<Label>Dietary restrictions</Label>
					<p className="text-sm text-muted-foreground">
						Select all that apply. Use the accommodation note for
						details.
					</p>
				</div>
				<div className="grid gap-3 md:grid-cols-2">
					{userDataOptions.dietaryRestrictions.map((option) => {
						const checked = dietaryRestrictions.includes(
							option.value,
						);
						return (
							<label
								key={option.value}
								className="flex items-center gap-2 rounded-md border p-3 text-sm"
							>
								<Checkbox
									checked={checked}
									onCheckedChange={(next) => {
										const selected = next === true;
										form.setValue(
											"dietaryRestrictions",
											selected
												? [
														...dietaryRestrictions,
														option.value,
													]
												: dietaryRestrictions.filter(
														(value) =>
															value !==
															option.value,
													),
											{ shouldValidate: true },
										);
									}}
								/>
								{option.label}
							</label>
						);
					})}
				</div>
				<FieldError
					message={form.formState.errors.dietaryRestrictions?.message}
				/>
			</div>

			<div className="space-y-2">
				<Label htmlFor="accommodationNote">Accommodation note</Label>
				<Textarea
					id="accommodationNote"
					placeholder="Anything organizers should know about dietary, accessibility, or logistics needs."
					{...form.register("accommodationNote")}
				/>
				<FieldError
					message={form.formState.errors.accommodationNote?.message}
				/>
			</div>

			<div className="grid gap-4 md:grid-cols-2">
				<div className="space-y-2">
					<Label htmlFor="phoneNumber">Phone number</Label>
					<Input id="phoneNumber" {...form.register("phoneNumber")} />
					<FieldError
						message={form.formState.errors.phoneNumber?.message}
					/>
				</div>
			</div>

			<div className="space-y-3">
				<label className="flex items-start gap-3 rounded-md border p-3 text-sm">
					<Checkbox
						checked={form.watch("hasAcceptedMLHCodeOfConduct")}
						onCheckedChange={(value) =>
							form.setValue(
								"hasAcceptedMLHCodeOfConduct",
								value === true,
								{ shouldValidate: true },
							)
						}
					/>
					<span>
						I have read and agree to the MLH Code of Conduct.
					</span>
				</label>
				<FieldError
					message={
						form.formState.errors.hasAcceptedMLHCodeOfConduct
							?.message
					}
				/>

				<label className="flex items-start gap-3 rounded-md border p-3 text-sm">
					<Checkbox
						checked={form.watch("hasSharedDataWithMLH")}
						onCheckedChange={(value) =>
							form.setValue(
								"hasSharedDataWithMLH",
								value === true,
								{ shouldValidate: true },
							)
						}
					/>
					<span>
						I authorize sharing my registration information with MLH
						for event administration.
					</span>
				</label>
				<FieldError
					message={
						form.formState.errors.hasSharedDataWithMLH?.message
					}
				/>

				<label className="flex items-start gap-3 rounded-md border p-3 text-sm">
					<Checkbox
						checked={form.watch("isEmailable")}
						onCheckedChange={(value) =>
							form.setValue("isEmailable", value === true, {
								shouldValidate: true,
							})
						}
					/>
					<span>
						I agree to receive email updates about this hackathon.
					</span>
				</label>
				<FieldError
					message={form.formState.errors.isEmailable?.message}
				/>
			</div>
		</div>
	);
}

export function UserDataForm({
	currentUser,
	userDataOptions,
	defaultValues,
	localStorageKey,
	successRedirectTo,
	className,
}: UserDataFormProps) {
	const { client, navigation } = useHackKitUI();
	const redirectTo = successRedirectTo ?? navigation.routes.dashboard;
	const schema = React.useMemo(
		() => createUserDataFormSchema(userDataOptions),
		[userDataOptions],
	);
	const form = useForm<UserDataFormValues>({
		resolver: zodResolver(schema),
		defaultValues: { ...emptyDefaults, ...defaultValues },
	});
	const clearPersistedState = usePersistedFormState(form, localStorageKey);

	async function onSubmit(values: UserDataFormValues) {
		const result = await client("@post/user-data/complete", {
			body: values,
		});
		if (result.error) {
			showHackkitError(result.error);
			return;
		}

		clearPersistedState();
		toast.success("User data saved.");
		navigation.push(redirectTo);
		navigation.refresh();
	}

	return (
		<Card className={cn("w-full max-w-3xl", className)}>
			<CardHeader>
				<CardTitle>User Data</CardTitle>
				<CardDescription>
					Completing registration as {currentUser.name} (
					{currentUser.email}).
				</CardDescription>
			</CardHeader>
			<CardContent>
				<form
					className="space-y-6"
					onSubmit={form.handleSubmit(onSubmit)}
				>
					<UserDataFields
						form={form}
						userDataOptions={userDataOptions}
					/>
					<Button
						type="submit"
						disabled={form.formState.isSubmitting}
					>
						{form.formState.isSubmitting
							? "Saving..."
							: "Save user data"}
					</Button>
				</form>
			</CardContent>
		</Card>
	);
}
