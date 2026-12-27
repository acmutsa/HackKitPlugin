import { NextResponse, type NextRequest } from "next/server";

const PROTECTED_ROUTE_PREFIXES = [
	"/admin",
	"/dashboard",
	"/invites",
	"/onboarding",
	"/pass",
	"/register",
	"/rsvp",
	"/settings",
	"/teams",
];

function hasAuthSessionCookie(request: NextRequest): boolean {
	return request.cookies
		.getAll()
		.some(
			(cookie) =>
				cookie.name === "better-auth.session_token" ||
				cookie.name === "__Secure-better-auth.session_token",
		);
}

function isProtectedRoute(pathname: string): boolean {
	return PROTECTED_ROUTE_PREFIXES.some(
		(prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
	);
}

export function proxy(request: NextRequest) {
	const { pathname } = request.nextUrl;

	if (pathname.startsWith("/@")) {
		const tag = pathname.slice(2).split("/")[0];
		if (tag) {
			return NextResponse.rewrite(new URL(`/user/${tag}`, request.url));
		}
	}

	// Only the server page can tell whether a session cookie is still valid.
	if (isProtectedRoute(pathname) && !hasAuthSessionCookie(request)) {
		const signInUrl = new URL("/sign-in", request.url);
		signInUrl.searchParams.set(
			"next",
			`${pathname}${request.nextUrl.search}`,
		);
		return NextResponse.redirect(signInUrl);
	}

	return NextResponse.next();
}

export const config = {
	matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
