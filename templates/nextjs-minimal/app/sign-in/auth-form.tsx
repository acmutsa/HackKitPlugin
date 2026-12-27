"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import site from "../_site/site.module.css";
import styles from "../_site/entry.module.css";

type AuthMode = "sign-in" | "sign-up";

export function AuthForm({ mode }: { mode: AuthMode }) {
	const router = useRouter();
	const [error, setError] = useState<string | null>(null);
	const [isPending, setIsPending] = useState(false);
	const isSignUp = mode === "sign-up";

	async function onSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (isPending) return;
		setError(null);
		setIsPending(true);

		const form = new FormData(event.currentTarget);
		const email = String(form.get("email") ?? "");
		const password = String(form.get("password") ?? "");
		const name = String(form.get("name") ?? email);

		try {
			const result = isSignUp
				? await authClient.signUp.email({ email, password, name })
				: await authClient.signIn.email({ email, password });

			if (result.error) {
				setError(result.error.message ?? "Authentication failed.");
				return;
			}

			router.push(isSignUp ? "/register" : "/");
			router.refresh();
		} catch {
			setError("Unable to connect. Check your connection and try again.");
		} finally {
			setIsPending(false);
		}
	}

	return (
		<form onSubmit={onSubmit} aria-busy={isPending} className={styles.form}>
			{isSignUp ? (
				<label>
					Name
					<input name="name" required autoComplete="name" />
				</label>
			) : null}
			<label>
				Email
				<input
					name="email"
					type="email"
					required
					autoComplete="email"
				/>
			</label>
			<label>
				Password
				<input
					name="password"
					type="password"
					required
					minLength={8}
					autoComplete={
						isSignUp ? "new-password" : "current-password"
					}
					aria-describedby={isSignUp ? "password-hint" : undefined}
				/>
			</label>
			{isSignUp && (
				<p id="password-hint" className={styles.hint}>
					Use at least 8 characters.
				</p>
			)}
			{error && (
				<p role="alert" className="text-base text-red-800">
					{error}
				</p>
			)}
			<button type="submit" disabled={isPending} className={site.button}>
				{isPending
					? "Working..."
					: isSignUp
						? "Create account"
						: "Sign in"}
			</button>
			<Link
				href={isSignUp ? "/sign-in" : "/sign-up"}
				className={site.link}
			>
				{isSignUp
					? "Have an account? Sign in"
					: "Need an account? Sign up"}
			</Link>
		</form>
	);
}
