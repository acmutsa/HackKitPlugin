import { exportUsersCsv } from "@hackkit/next";
import { getRuntime } from "@/lib/runtime";

export async function GET() {
	return exportUsersCsv(await getRuntime());
}
