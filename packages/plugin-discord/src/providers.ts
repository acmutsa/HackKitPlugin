import type { DiscordRoleSyncProvider } from "./api";

export type DiscordHttpRoleSyncProviderOptions = {
	baseUrl: string;
	internalAuthKey: string;
	endpoint?: string;
};

export function createDiscordHttpRoleSyncProvider(
	options: DiscordHttpRoleSyncProviderOptions,
): DiscordRoleSyncProvider {
	const url = new URL(
		options.endpoint ?? "/api/discord/sync",
		options.baseUrl.replace(/\/$/, ""),
	);
	return {
		async syncRoles(input) {
			const response = await fetch(url, {
				method: "POST",
				redirect: "error",
				signal: AbortSignal.timeout(15_000),
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${options.internalAuthKey}`,
				},
				body: JSON.stringify(input),
			});
			if (!response.ok) {
				throw new Error(
					`Discord role sync failed with ${response.status}.`,
				);
			}
			if (response.status === 204) return;
			const text = await response.text();
			if (!text) return;
			const body: unknown = JSON.parse(text);
			if (
				!body ||
				typeof body !== "object" ||
				("success" in body && body.success !== true)
			) {
				throw new Error("Discord role sync provider returned failure.");
			}
			return "externalId" in body &&
				(typeof body.externalId === "string" ||
					typeof body.externalId === "number")
				? { externalId: String(body.externalId) }
				: undefined;
		},
	};
}
