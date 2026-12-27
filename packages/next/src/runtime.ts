import {
	initializeHackkit,
	HackKitError,
	type HackKit,
	type HackKitPlugin,
	type HackKitRuntime as CoreRuntime,
	type SettingKey,
	type SettingValue,
	type User,
} from "@hackkit/core";
import { resolveHackkitConfig, type HackkitConfig } from "@hackkit/config";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { nextCookies } from "better-auth/next-js";
import { cache } from "react";
import { createHackkitHandler } from "@hackkit/core/http";
import { createPageGuards, type PageGuards } from "./page-guards";

export type CreateHackkitRuntimeOptions<
	TPlugins extends readonly HackKitPlugin[] = readonly HackKitPlugin[],
> = {
	core: CoreRuntime<TPlugins>;
	afterCurrentUser?: (user: User, hackkit: HackKit) => Promise<void>;
};

export type CreateHackkitRuntimeFromConfigOptions<
	TPlugins extends readonly HackKitPlugin[] = readonly HackKitPlugin[],
> = {
	config: HackkitConfig<TPlugins>;
	afterCurrentUser?: CreateHackkitRuntimeOptions["afterCurrentUser"];
};

export type HackkitRuntime<
	TPlugins extends readonly HackKitPlugin[] = readonly HackKitPlugin[],
> = {
	readonly authId: string | null;
	hackkit: ReturnType<CoreRuntime<TPlugins>["createScope"]>["hackkit"];
	pageGuards: PageGuards;
	getAuthId(): Promise<string>;
	getCurrentUser(): Promise<User>;
	getSettingValue(key: SettingKey): Promise<SettingValue>;
};

export type HackkitRuntimeHost<
	TPlugins extends readonly HackKitPlugin[] = readonly HackKitPlugin[],
> = {
	readonly core: Promise<CoreRuntime<TPlugins>>;
	getSession(): Promise<CoreRuntime["auth"]["$Infer"]["Session"] | null>;
	handler(request: Request): Promise<Response>;
	getRuntime(): Promise<HackkitRuntime<TPlugins>>;
};

/** Bind domain operations to this request's session and fresh EntityManager. */
export async function createHackkitRuntime<
	const TPlugins extends readonly HackKitPlugin[],
>(
	options: CreateHackkitRuntimeOptions<TPlugins>,
): Promise<HackkitRuntime<TPlugins>> {
	const session = await options.core.auth.api.getSession({
		headers: await headers(),
	});
	return bindRuntime(options, session?.user.id ?? null);
}

function bindRuntime<const TPlugins extends readonly HackKitPlugin[]>(
	options: CreateHackkitRuntimeOptions<TPlugins>,
	authId: string | null,
): HackkitRuntime<TPlugins> {
	const { hackkit } = options.core.createScope(authId ?? undefined);

	async function getAuthId(): Promise<string> {
		if (!authId) redirect("/sign-in");
		return authId;
	}

	async function getCurrentUser(): Promise<User> {
		const user = await hackkit.users.getUser(await getAuthId());
		if (!user)
			throw new HackKitError("NOT_FOUND", "User profile not found.");
		await options.afterCurrentUser?.(user, hackkit);
		return user;
	}

	function getSettingValue(key: SettingKey) {
		return hackkit.settings.getValue(key);
	}
	const pageGuards = createPageGuards(hackkit, getAuthId, {
		getCurrentUser,
		getSettingValue,
	});
	return {
		authId,
		hackkit,
		pageGuards,
		getAuthId,
		getCurrentUser,
		getSettingValue,
	};
}

/** Initialize shared resources once; React caches only within a server render. */
export function createHackkitRuntimeFromConfig<
	const TPlugins extends readonly HackKitPlugin[] = [],
>(
	options: CreateHackkitRuntimeFromConfigOptions<TPlugins>,
): HackkitRuntimeHost<TPlugins> {
	const config = resolveHackkitConfig(options.config);

	const baseURL = config.auth.baseURL;
	if (typeof baseURL !== "string")
		throw new Error(
			"HackKit HTTP requires an explicit auth.baseURL origin.",
		);
	const trustedOrigins = config.auth.trustedOrigins;
	if (trustedOrigins && !Array.isArray(trustedOrigins))
		throw new Error("HackKit HTTP requires a static trustedOrigins list.");
	let core: Promise<CoreRuntime<TPlugins>> | undefined;
	function getCore() {
		return (core ??= initializeHackkit({
			...config,
			auth: {
				...config.auth,
				plugins: [...(config.auth.plugins ?? []), nextCookies()],
			},
		}).catch((error) => {
			core = undefined;
			throw error;
		}));
	}

	const getSession = cache(async () => {
		const requestHeaders = await headers();
		// The default session is cookie-based. Custom auth plugins may use other headers.
		if (
			!config.auth.plugins?.length &&
			!requestHeaders.get("cookie") &&
			!requestHeaders.has("authorization")
		)
			return null;
		const runtime = await getCore();
		return runtime.auth.api.getSession({ headers: requestHeaders });
	});
	const getRuntime = cache(async () => {
		const [runtime, session] = await Promise.all([getCore(), getSession()]);
		return bindRuntime(
			{ core: runtime, afterCurrentUser: options.afterCurrentUser },
			session?.user.id ?? null,
		);
	});
	let handler: ReturnType<typeof createHackkitHandler> | undefined;

	return {
		get core() {
			return getCore();
		},
		getSession,
		getRuntime,
		handler: async (request) => {
			const runtime = await getCore();
			handler ??= createHackkitHandler({
				runtime,
				trustedOrigins: [
					new URL(baseURL).origin,
					...(trustedOrigins ?? []),
				],
				logger: config.logger,
			});
			return handler(request);
		},
	};
}

let runtimeProvider: (() => Promise<HackkitRuntime>) | undefined;

/** Register a factory, never a request's runtime or EntityManager. */
export function setHackkitRuntime(
	provider: () => Promise<HackkitRuntime>,
): void {
	runtimeProvider = provider;
}

export async function getHackkitRuntime(): Promise<HackkitRuntime> {
	if (!runtimeProvider)
		throw new Error(
			"HackKit runtime is not initialized. Call setHackkitRuntime() from your app runtime module.",
		);
	return runtimeProvider();
}
