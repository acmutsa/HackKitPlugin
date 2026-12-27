"use client";

import { useId } from "react";
import {
	useController,
	type Control,
	type FieldPathByValue,
	type FieldValues,
} from "react-hook-form";
import { Label } from "./ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "./ui/select";

export function FieldError({ id, message }: { id?: string; message?: string }) {
	if (!message) return null;
	return (
		<p
			id={id}
			role="alert"
			className="text-sm font-medium text-destructive"
		>
			{message}
		</p>
	);
}

export function SelectField<T extends FieldValues>({
	control,
	name,
	label,
	placeholder,
	options,
}: {
	control: Control<T>;
	name: FieldPathByValue<T, string | undefined>;
	label: string;
	placeholder: string;
	options: readonly { value: string; label: string }[];
}) {
	const id = useId();
	const { field, fieldState } = useController({ control, name });
	const errorId = fieldState.error?.message ? `${id}-error` : undefined;

	return (
		<div className="space-y-2">
			<Label htmlFor={id}>{label}</Label>
			<Select value={field.value ?? ""} onValueChange={field.onChange}>
				<SelectTrigger
					id={id}
					ref={field.ref}
					onBlur={field.onBlur}
					aria-invalid={fieldState.invalid}
					aria-describedby={errorId}
				>
					<SelectValue placeholder={placeholder} />
				</SelectTrigger>
				<SelectContent>
					{options.map((option) => (
						<SelectItem key={option.value} value={option.value}>
							{option.label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
			<FieldError id={errorId} message={fieldState.error?.message} />
		</div>
	);
}
