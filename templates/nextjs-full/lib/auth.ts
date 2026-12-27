import "server-only";
import { getCoreRuntime } from "./runtime";

export async function getAuth() {
	return (await getCoreRuntime()).auth;
}

export { getAuthSession } from "./runtime";
