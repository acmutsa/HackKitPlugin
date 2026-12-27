"use client";

import * as React from "react";
import type { FieldValues, UseFormReturn } from "react-hook-form";

export type FormDraftOptions =
	| { sessionStorageKey?: string; localStorageKey?: never }
	| { localStorageKey?: string; sessionStorageKey?: never };

function jsonReplacer(_key: string, value: unknown) {
	if (typeof value === "number" && !Number.isFinite(value)) return undefined;
	return value;
}

/** Restore before subscribing so a fresh form never overwrites its saved draft. */
export function usePersistedFormState<TValues extends FieldValues>(
	{ getValues, reset, subscribe }: UseFormReturn<TValues>,
	{ localStorageKey, sessionStorageKey }: FormDraftOptions,
) {
	const key = sessionStorageKey ?? localStorageKey;
	const target = sessionStorageKey ? "sessionStorage" : "localStorage";

	React.useEffect(() => {
		if (!key) return;
		try {
			const stored = window[target].getItem(key);
			if (stored) {
				const values: unknown = JSON.parse(stored);
				if (
					values &&
					typeof values === "object" &&
					!Array.isArray(values)
				) {
					reset({ ...getValues(), ...values });
				}
			}
		} catch {
			// A stale draft or blocked storage must not prevent registration.
		}
		return subscribe({
			formState: { values: true },
			callback({ values }) {
				try {
					window[target].setItem(
						key,
						JSON.stringify(values, jsonReplacer),
					);
				} catch {
					// Storage is optional, including when the quota is exhausted.
				}
			},
		});
	}, [getValues, reset, subscribe, key, target]);

	return React.useCallback(() => {
		if (!key) return;
		try {
			window[target].removeItem(key);
		} catch {
			// Unavailable storage does not affect a successful submission.
		}
	}, [key, target]);
}
