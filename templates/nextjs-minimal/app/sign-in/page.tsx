import { redirect } from "next/navigation";
import { getAuthSession } from "@/lib/auth";
import { AuthPage } from "./auth-page";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in" };

export default async function SignInPage() {
	const session = await getAuthSession();
	if (session) redirect("/");

	return <AuthPage mode="sign-in" />;
}
