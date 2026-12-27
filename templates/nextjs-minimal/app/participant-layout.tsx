import type * as React from "react";
import { getPageGuards } from "@/lib/runtime";

export default async function ParticipantLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	const guards = await getPageGuards();
	await guards.requireParticipantAccess();
	return children;
}
