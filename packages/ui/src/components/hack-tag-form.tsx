"use client";
import { showHackkitError } from "../http-error";

import { claimHackTagSchema, type User } from "@hackkit/core/client";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { useHackKitUI } from "../provider";
import { cn } from "../lib/cn";
import {
	usePersistedFormState,
	type FormDraftOptions,
} from "../lib/use-persisted-form-state";
import { FieldError } from "./form-fields";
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

const hackTagFormSchema = claimHackTagSchema.omit({ authId: true });

export type HackTagFormValues = z.infer<typeof hackTagFormSchema>;

export type HackTagFormProps = FormDraftOptions & {
	currentUser: User;
	defaultValues?: Partial<HackTagFormValues>;
	successRedirectTo?: string;
	className?: string;
};

export function HackTagForm({
	currentUser,
	defaultValues,
	successRedirectTo,
	className,
	...draft
}: HackTagFormProps) {
	const { client, navigation } = useHackKitUI();
	const redirectTo =
		successRedirectTo ?? navigation.routes.onboarding.userData;
	const form = useForm<HackTagFormValues>({
		resolver: zodResolver(hackTagFormSchema),
		defaultValues: {
			hackTag: defaultValues?.hackTag ?? currentUser.hackTag ?? "",
		},
	});
	const clearPersistedState = usePersistedFormState(form, draft);

	async function onSubmit(values: HackTagFormValues) {
		const result = await client("@post/users/claim-hack-tag", {
			body: values,
		});
		if (result.error) {
			showHackkitError(result.error);
			return;
		}

		clearPersistedState();
		toast.success("HackTag claimed.");
		navigation.push(redirectTo);
		navigation.refresh();
	}

	return (
		<Card className={cn("w-full max-w-xl", className)}>
			<CardHeader>
				<CardTitle>Claim your HackTag</CardTitle>
				<CardDescription>
					Choose a public handle for {currentUser.name}.
				</CardDescription>
			</CardHeader>
			<CardContent>
				<form
					className="space-y-4"
					onSubmit={form.handleSubmit(onSubmit)}
				>
					<div className="space-y-2">
						<Label htmlFor="hackTag">HackTag</Label>
						<Input
							id="hackTag"
							placeholder="your-handle"
							autoComplete="off"
							{...form.register("hackTag")}
						/>
						<FieldError
							message={form.formState.errors.hackTag?.message}
						/>
					</div>
					<Button
						type="submit"
						disabled={form.formState.isSubmitting}
					>
						{form.formState.isSubmitting
							? "Saving..."
							: "Claim HackTag"}
					</Button>
				</form>
			</CardContent>
		</Card>
	);
}
