import { redirect } from "next/navigation";
import { getAuthSession } from "@/lib/auth";
import { AuthPage } from "../sign-in/auth-page";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign up" };

export default async function SignUpPage() {
	const session = await getAuthSession();
	if (session) redirect("/onboarding/hacktag");

	return <AuthPage mode="sign-up" />;
}
